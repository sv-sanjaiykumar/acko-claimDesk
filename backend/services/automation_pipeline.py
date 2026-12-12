"""Automation pipeline — the single integration point with Level 1 flows.

Level 1 services (claim_service, documents router) call into this module at
well-defined moments; the pipeline runs triage, notifications, SLA clocks and
fast-track decisions WITHOUT the Level 1 code importing automation internals
(avoids circular imports and keeps Level 1 behavior intact).

Every function commits its own transaction (it is the tail of the caller's
flow) and publishes outbox events only after the commit.
"""

from sqlalchemy.orm import Session

from constants.enums import ClaimStatus, DocumentVerificationStatus
from models.claim import Claim
from services import (
    automation_notification_service as notif_svc,
    fast_track_service,
    sla_service,
    sync_service,
    triage_service,
)


def _commit_and_publish(db: Session, claim: Claim) -> None:
    db.commit()
    db.refresh(claim)
    sync_service.publish_claim_events(db, claim.id)


def on_claim_filed(db: Session, claim: Claim) -> dict:
    """Right after a claim is filed: first triage, notifications, SLA clock."""
    notif_svc.notify_claim_event(db, claim, "claim_created")
    sla_service.start_stage(db, claim)
    result = triage_service.evaluate(db, claim, persist=True)
    notif_svc.notify_risk_indicator(db, claim, result["risk_indicators"])
    _commit_and_publish(db, claim)
    # Attempt auto fast-track (a fresh filing has unverified documents, so
    # this normally routes to review — the real auto-approval happens when
    # ops finishes verifying the documents).
    fast_track = fast_track_service.auto_decide(db, claim)
    return {"triage": result, "fast_track": fast_track}


def _all_required_docs_verified(claim: Claim) -> bool:
    required = {r.doc_type for r in claim.document_requirements if r.is_required}
    docs = {}
    for doc in claim.documents:
        docs[doc.doc_type] = doc
    if not required or any(doc_type not in docs for doc_type in required):
        return False
    return all(
        docs[doc_type].verification_status == DocumentVerificationStatus.VERIFIED
        for doc_type in required
    )


def on_document_verified(db: Session, claim: Claim) -> dict | None:
    """After an ops document verification: re-triage; auto fast-track when the
    claim becomes straightforward (all docs verified, rules pass)."""
    notif_svc.notify_claim_event(db, claim, "document_verification")
    if claim.status not in {ClaimStatus.DOCS_PENDING, ClaimStatus.MANUAL_REVIEW}:
        _commit_and_publish(db, claim)
        return None

    result = triage_service.evaluate(db, claim, persist=True)
    notif_svc.notify_risk_indicator(db, claim, result["risk_indicators"])
    if result["triage_category"] == triage_service.DOCUMENTS_PENDING:
        claim.status = ClaimStatus.DOCS_PENDING
    elif _all_required_docs_verified(claim):
        # Fully verified + rules pass -> the system may auto-approve.
        claim.status = ClaimStatus.MANUAL_REVIEW
    _commit_and_publish(db, claim)

    fast_track = fast_track_service.auto_decide(db, claim)
    return {"triage": result, "fast_track": fast_track}


def on_status_changed(db: Session, claim: Claim) -> None:
    """After any status transition: keep SLA clocks aligned + notify."""
    notif_svc.notify_claim_event(db, claim, "status_changed")
    sla_service.sync_stage_after_transition(db, claim)
    _commit_and_publish(db, claim)


def on_estimate_updated(db: Session, claim: Claim) -> dict:
    """After the repair estimate changes: refresh triage and re-run the
    fast-track decision — a claim that becomes straightforward now (estimate
    within limits, docs already verified) is auto-approved immediately."""
    result = triage_service.evaluate(db, claim, persist=True)
    notif_svc.notify_risk_indicator(db, claim, result["risk_indicators"])
    _commit_and_publish(db, claim)
    fast_track = fast_track_service.auto_decide(db, claim)
    return {"triage": result, "fast_track": fast_track}
