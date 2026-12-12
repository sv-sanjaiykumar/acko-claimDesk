"""Claim service — filing workflow (Level 1 scope).

Business rules here are deliberately simple: on filing, required documents are
computed from the playbook (B1) and the claim lands in DOCS_PENDING when
documents are missing, otherwise MANUAL_REVIEW. Depreciation, triage rules
R1–R8 and payout calculation belong to Level 2 and are NOT done here.
"""

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from constants.enums import (
    ClaimStatus,
    ClaimType,
    DocumentType,
    DocumentVerificationStatus,
    EventVisibility,
)
from constants.playbook import missing_documents_for, required_documents_for
from models.claim import Claim
from models.claim_document import ClaimDocument
from models.claim_document_requirement import ClaimDocumentRequirement
from models.claim_event import ClaimEvent
from models.estimate_line import EstimateLine
from repositories.claim_repository import ClaimRepository
from repositories.policy_garage_repository import PolicyRepository, GarageRepository
from schemas.claim_schema import ClaimCreate, ClaimUpdate
from services import sync_service


class UnknownReferenceError(Exception):
    """Raised when a policy or garage reference does not exist."""


class VersionConflictError(Exception):
    """Raised when a mutation arrives against a stale claim version (409)."""


def _publish(db: Session, claim: Claim) -> None:
    """Deliver committed outbox events to WebSocket subscribers.

    Called after db.commit(); a failed delivery never invalidates the
    committed change — rows stay pending and are replayed on reconnect.
    """
    try:
        sync_service.publish_claim_events(db, claim.id)
    except Exception:
        pass  # DB change stands; events are retried on next publish/connect


def _check_version(claim: Claim, expected_version: int | None) -> None:
    """Optimistic concurrency: reject writes based on stale data (409)."""
    if expected_version is not None and expected_version != claim.version:
        raise VersionConflictError(
            f"Claim was modified by someone else (expected v{expected_version}, "
            f"current v{claim.version}). Reload and retry."
        )


def _bump_version(claim: Claim) -> None:
    claim.version = (claim.version or 1) + 1


class RegistrationMismatchError(Exception):
    """Raised when the policy exists but the registration number does not match."""


def lookup_policy(db: Session, policy_no: str, reg_no: str):
    """Validate policy number + registration for the filing form's first step."""
    policy = PolicyRepository(db).find_by_number_and_registration(policy_no, reg_no)
    if policy is None:
        exists = PolicyRepository(db).get_by_policy_no(policy_no)
        if exists is not None:
            raise RegistrationMismatchError(
                f"Vehicle registration {reg_no} does not match policy {policy_no}"
            )
        raise UnknownReferenceError(f"Policy {policy_no} not found")
    return policy


def create_claim(db: Session, payload: ClaimCreate,
                 customer_id: int | None = None) -> Claim:
    """File a new claim: validate references, compute document requirements, persist.

    The garage is required for repairable claims but not for theft — a stolen
    car is not repaired, so the customer chooses no garage.
    """
    policy = PolicyRepository(db).get_by_policy_no(payload.policy_no)
    if policy is None:
        raise UnknownReferenceError(f"Policy {payload.policy_no} not found")

    if payload.garage_id is None and payload.claim_type != ClaimType.THEFT:
        raise UnknownReferenceError(
            "A garage is required for this claim type (theft claims excepted)"
        )
    garage = None
    if payload.garage_id is not None:
        garage = GarageRepository(db).get_by_code(payload.garage_id)
        if garage is None:
            raise UnknownReferenceError(f"Garage {payload.garage_id} not found")

    claim_repo = ClaimRepository(db)
    submitted = {d.upper() for d in payload.documents_submitted}
    missing = missing_documents_for(payload.claim_type, payload.documents_submitted)

    claim = Claim(
        public_id=claim_repo.next_public_id(),
        customer_id=customer_id,
        policy_no=payload.policy_no,
        garage_code=payload.garage_id,
        claim_type=payload.claim_type,
        status=ClaimStatus.DOCS_PENDING if missing else ClaimStatus.MANUAL_REVIEW,
        incident_date=payload.incident_date,
        reported_at=payload.reported_at or datetime.now(timezone.utc),
        description=payload.description,
        driver_had_valid_licence=payload.declarations.driver_had_valid_licence,
        alcohol_involved=payload.declarations.alcohol_involved,
        commercial_use=payload.declarations.commercial_use,
        cause=payload.declarations.cause,
        estimated_repair_inr=sum(line.amount_inr for line in payload.estimate),
    )
    claim_repo.add(claim)
    db.flush()

    # Document requirements (B1) — mark the ones already submitted.
    for doc in required_documents_for(payload.claim_type):
        was_submitted = doc.value.upper() in submitted
        claim.document_requirements.append(ClaimDocumentRequirement(
            doc_type=doc, is_required=True,
            status="submitted" if was_submitted else "missing",
        ))
        if was_submitted:
            claim.documents.append(ClaimDocument(
                doc_type=doc, verification_status=DocumentVerificationStatus.UPLOADED,
                uploaded_at=claim.reported_at,
            ))

    # Estimate lines: kit shape is {item, part_type, amount_inr}.
    for line in payload.estimate:
        claim.estimate_lines.append(EstimateLine(
            item=line.item, part_type=line.part_type,
            quantity=1, unit_price_inr=line.amount_inr, line_total_inr=line.amount_inr,
        ))

    claim.events.append(ClaimEvent(
        event_type="claim_created",
        new_status=claim.status,
        description="Claim filed" + (f"; missing documents: {', '.join(d.value for d in missing)}"
                                     if missing else ""),
        visibility=EventVisibility.CUSTOMER,
    ))
    db.commit()
    db.refresh(claim)
    return claim


def add_estimate_lines(db: Session, claim: Claim, lines: list["EstimateLineCreate"]) -> Claim:
    """Customer action: add repair estimate details AFTER filing.

    Appends estimate lines, recomputes the claim's total repair estimate from
    all lines, and records a customer-visible audit event. The payable amount
    stays NULL — that is the Level 2 payout engine's job.
    """
    if not lines:
        raise ValueError("At least one estimate line is required")

    for line in lines:
        claim.estimate_lines.append(EstimateLine(
            item=line.item, part_type=line.part_type,
            quantity=1, unit_price_inr=line.amount_inr, line_total_inr=line.amount_inr,
        ))

    added_total = sum(line.amount_inr for line in lines)
    claim.estimated_repair_inr = sum(
        int(l.line_total_inr) for l in claim.estimate_lines
    )

    claim.events.append(ClaimEvent(
        event_type="estimate_updated",
        description=(f"Repair estimate updated: added {len(lines)} item(s) "
                     f"totalling ₹{added_total:,}; estimate now ₹{claim.estimated_repair_inr:,}"),
        visibility=EventVisibility.CUSTOMER,
    ))
    _bump_version(claim)
    sync_service.record_event(db, claim, "CLAIM_UPDATED",
                              message=f"Repair estimate updated (₹{added_total:,} added)",
                              audience=sync_service.AUD_ALL)
    db.commit()
    db.refresh(claim)
    _publish(db, claim)
    return claim


def update_claim_status(db: Session, claim: Claim, new_status: ClaimStatus,
                        note: str | None = None,
                        expected_version: int | None = None) -> Claim:
    """Ops action: move the claim to a new status. Appends an audit event and
    refreshes status_updated_at (which the Level 2 SLA job will rely on)."""
    if new_status == claim.status:
        return claim
    _check_version(claim, expected_version)
    previous = claim.status
    claim.status = new_status
    claim.status_updated_at = datetime.now(timezone.utc)
    claim.events.append(ClaimEvent(
        event_type="status_changed",
        previous_status=previous,
        new_status=new_status,
        description=note,
        visibility=EventVisibility.CUSTOMER,
    ))
    _bump_version(claim)
    sync_service.record_event(db, claim, "CLAIM_STATUS_CHANGED",
                              message=note or f"Status changed to {new_status.value}",
                              entity_id=new_status.value,
                              audience=sync_service.AUD_ALL)
    db.commit()
    db.refresh(claim)
    _publish(db, claim)
    return claim


def add_note(db: Session, claim: Claim, note: str, visibility: EventVisibility) -> Claim:
    """Append an ops note to the claim's audit trail."""
    claim.events.append(ClaimEvent(
        event_type="note_added",
        description=note,
        visibility=visibility,
    ))
    sync_service.record_event(db, claim, "CLAIM_ACTIVITY_CREATED",
                              message=note,
                              audience=sync_service.AUD_OPS if visibility == EventVisibility.INTERNAL
                                        else sync_service.AUD_ALL)
    db.commit()
    db.refresh(claim)
    _publish(db, claim)
    return claim


def set_document_verification(db: Session, document_id: int,
                              verification_status: DocumentVerificationStatus,
                              remarks: str | None = None):
    """Ops action: verify or reject a submitted document.

    Appends a customer-visible event so the customer learns the outcome.
    """
    from models.claim_document import ClaimDocument

    document = db.get(ClaimDocument, document_id)
    if document is None:
        raise UnknownReferenceError(f"Document {document_id} not found")

    document.verification_status = verification_status
    document.verified_at = datetime.now(timezone.utc)
    document.verification_remarks = remarks

    claim = document.claim
    label = doc_type_label = document.doc_type.value.replace("_", " ")
    if verification_status == DocumentVerificationStatus.VERIFIED:
        description = f"Document verified: {label}"
        ws_event = "DOCUMENT_VERIFIED"
    elif verification_status == DocumentVerificationStatus.REJECTED:
        description = f"Document rejected: {label}" + (f" — {remarks}" if remarks else "")
        ws_event = "DOCUMENT_REJECTED"
        # Reopening: the customer must resubmit, so flip the requirement back
        # to missing (the old document record stays in history).
        for req in claim.document_requirements:
            if req.doc_type == document.doc_type:
                req.status = "missing"
    else:
        description = f"Document status updated: {label}"
        ws_event = "DOCUMENT_VERIFIED"

    claim.events.append(ClaimEvent(
        event_type="document_verification",
        description=description,
        visibility=EventVisibility.CUSTOMER,
    ))
    _bump_version(claim)
    sync_service.record_event(db, claim, ws_event,
                              message=description,
                              entity_id=str(document.id),
                              audience=sync_service.AUD_ALL)
    db.commit()
    db.refresh(document)
    _publish(db, claim)
    return document


def update_claim(db: Session, claim: Claim, payload: "ClaimUpdate") -> Claim:
    """Apply customer edits to a claim (description, garage, declarations).

    Only provided fields change; the status is untouched. An audit event is
    appended so both apps can see what was edited and when. Pass
    payload.expected_version to reject stale writes with a 409.
    """
    from repositories.policy_garage_repository import GarageRepository

    _check_version(claim, payload.expected_version)
    changes: list[str] = []

    if payload.garage_id is not None and payload.garage_id != claim.garage_code:
        garage = GarageRepository(db).get_by_code(payload.garage_id)
        if garage is None:
            raise UnknownReferenceError(f"Garage {payload.garage_id} not found")
        old = claim.garage_code
        claim.garage_code = payload.garage_id
        changes.append(f"garage: {old} → {payload.garage_id}")

    if payload.description is not None and payload.description != claim.description:
        claim.description = payload.description
        changes.append("description updated")

    if payload.declarations is not None:
        decl = payload.declarations
        updates = {
            "driver_had_valid_licence": decl.driver_had_valid_licence,
            "alcohol_involved": decl.alcohol_involved,
            "commercial_use": decl.commercial_use,
        }
        for field, value in updates.items():
            if value != getattr(claim, field):
                setattr(claim, field, value)
                changes.append(field.replace("_", " "))
        if decl.cause is not None and decl.cause != claim.cause:
            claim.cause = decl.cause
            changes.append("cause of damage")

    if changes:
        claim.events.append(ClaimEvent(
            event_type="claim_updated",
            description="Claim edited: " + ", ".join(changes),
            visibility=EventVisibility.CUSTOMER,
        ))
        _bump_version(claim)
        sync_service.record_event(db, claim, "CLAIM_UPDATED",
                                  message="Claim edited: " + ", ".join(changes),
                                  audience=sync_service.AUD_ALL)
    db.commit()
    db.refresh(claim)
    _publish(db, claim)
    return claim


def add_document(db: Session, claim: Claim, doc_type: DocumentType, file_name: str,
                 file_path: str) -> None:
    """Register a document the customer submitted AFTER filing.

    Marks the matching requirement as submitted and appends a customer-visible
    event. The claim's status is intentionally left for ops to advance.
    """
    claim.documents.append(ClaimDocument(
        doc_type=doc_type,
        file_name=file_name,
        file_path=file_path,
        verification_status=DocumentVerificationStatus.UPLOADED,
        uploaded_at=datetime.now(timezone.utc),
    ))
    for req in claim.document_requirements:
        if req.doc_type == doc_type and req.status == "missing":
            req.status = "submitted"
    label = doc_type.value.replace("_", " ")
    claim.events.append(ClaimEvent(
        event_type="document_uploaded",
        description=f"Document uploaded: {label}",
        visibility=EventVisibility.CUSTOMER,
    ))
    _bump_version(claim)
    sync_service.record_event(db, claim, "DOCUMENT_UPLOADED",
                              message=f"Document uploaded: {label}",
                              audience=sync_service.AUD_ALL)
    db.commit()
    _publish(db, claim)


def add_photo(db: Session, claim: Claim, file_name: str, file_path: str,
              mime_type: str | None, file_size: int | None) -> None:
    """Register an uploaded damage photo and satisfy the PHOTOS requirement."""
    from models.claim_photo import ClaimPhoto

    claim.photos.append(ClaimPhoto(
        file_name=file_name, file_path=file_path,
        mime_type=mime_type, file_size=file_size,
    ))
    # PHOTOS requirement is satisfied by any photo upload.
    for req in claim.document_requirements:
        if req.doc_type == DocumentType.PHOTOS and req.status == "missing":
            req.status = "submitted"
    claim.documents.append(ClaimDocument(
        doc_type=DocumentType.PHOTOS,
        verification_status=DocumentVerificationStatus.UPLOADED,
        file_name=file_name, file_path=file_path,
        uploaded_at=datetime.now(timezone.utc),
    ))
    claim.events.append(ClaimEvent(
        event_type="photo_uploaded",
        description=f"Photo uploaded: {file_name}",
        visibility=EventVisibility.CUSTOMER,
    ))
    _bump_version(claim)
    sync_service.record_event(db, claim, "DOCUMENT_UPLOADED",
                              message=f"Photo uploaded: {file_name}",
                              audience=sync_service.AUD_ALL)
    db.commit()
    _publish(db, claim)


def request_document(db: Session, claim: Claim, doc_type: DocumentType,
                     reason: str) -> ClaimDocumentRequirement:
    """Ops action: ask the customer for an additional document.

    Creates/opens a requirement (visible in the customer's "we still need"
    list), records the request reason in the audit trail, and emits an event.
    """
    requirement = None
    for req in claim.document_requirements:
        if req.doc_type == doc_type:
            requirement = req
            break

    if requirement is None:
        requirement = ClaimDocumentRequirement(
            doc_type=doc_type, is_required=True, status="missing")
        claim.document_requirements.append(requirement)
    elif requirement.status == "submitted":
        requirement.status = "missing"

    label = doc_type.value.replace("_", " ")
    claim.events.append(ClaimEvent(
        event_type="document_requested",
        description=f"Additional document requested: {label} — {reason}",
        visibility=EventVisibility.CUSTOMER,
    ))
    _bump_version(claim)
    sync_service.record_event(db, claim, "DOCUMENT_REQUESTED",
                              message=f"Ops requested: {label} — {reason}",
                              audience=sync_service.AUD_ALL)
    db.commit()
    db.refresh(claim)
    _publish(db, claim)
    return requirement
