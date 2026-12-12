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


class UnknownReferenceError(Exception):
    """Raised when a policy or garage reference does not exist."""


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


def create_claim(db: Session, payload: ClaimCreate) -> Claim:
    """File a new claim: validate references, compute document requirements, persist."""
    policy = PolicyRepository(db).get_by_policy_no(payload.policy_no)
    if policy is None:
        raise UnknownReferenceError(f"Policy {payload.policy_no} not found")
    garage = GarageRepository(db).get_by_code(payload.garage_id)
    if garage is None:
        raise UnknownReferenceError(f"Garage {payload.garage_id} not found")

    claim_repo = ClaimRepository(db)
    submitted = {d.upper() for d in payload.documents_submitted}
    missing = missing_documents_for(payload.claim_type, payload.documents_submitted)

    claim = Claim(
        public_id=claim_repo.next_public_id(),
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


def update_claim_status(db: Session, claim: Claim, new_status: ClaimStatus,
                        note: str | None = None) -> Claim:
    """Ops action: move the claim to a new status. Appends an audit event and
    refreshes status_updated_at (which the Level 2 SLA job will rely on)."""
    if new_status == claim.status:
        return claim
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
    db.commit()
    db.refresh(claim)
    return claim


def add_note(db: Session, claim: Claim, note: str, visibility: EventVisibility) -> Claim:
    """Append an ops note to the claim's audit trail."""
    claim.events.append(ClaimEvent(
        event_type="note_added",
        description=note,
        visibility=visibility,
    ))
    db.commit()
    db.refresh(claim)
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

    label = document.doc_type.value.replace("_", " ")
    if verification_status == DocumentVerificationStatus.VERIFIED:
        description = f"Document verified: {label}"
    elif verification_status == DocumentVerificationStatus.REJECTED:
        description = f"Document rejected: {label}" + (f" — {remarks}" if remarks else "")
    else:
        description = f"Document status updated: {label}"

    document.claim.events.append(ClaimEvent(
        event_type="document_verification",
        description=description,
        visibility=EventVisibility.CUSTOMER,
    ))
    db.commit()
    db.refresh(document)
    return document


def update_claim(db: Session, claim: Claim, payload: "ClaimUpdate") -> Claim:
    """Apply customer edits to a claim (description, garage, declarations).

    Only provided fields change; the status is untouched. An audit event is
    appended so both apps can see what was edited and when.
    """
    from repositories.policy_garage_repository import GarageRepository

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
    db.commit()
    db.refresh(claim)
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
    claim.events.append(ClaimEvent(
        event_type="document_uploaded",
        description=f"Document uploaded: {doc_type.value.replace('_', ' ')}",
        visibility=EventVisibility.CUSTOMER,
    ))
    db.commit()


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
    db.commit()
