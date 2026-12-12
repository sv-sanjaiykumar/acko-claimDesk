"""Fast-track automation: eligibility, auto-approval and ops authorization.

Flow (all inside the EXISTING claim state machine — no new statuses):

    triage: FAST_TRACK_CANDIDATE
        └─ auto_approval enabled AND estimate <= hard_limit
              → system authorizes fast-track (decision_source="system")
              → status FAST_TRACK_APPROVED → payout computed → APPROVED
        └─ otherwise
              → decision recorded as "recommended"; an ops employee
                confirms via POST /api/automation/claims/{id}/fast-track

Never auto-approves when any mandatory rule fails, when documents are
unverified, or when the estimate exceeds the configured hard limit.
"""

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from constants import automation_rules as rules
from constants.enums import ClaimStatus, EventVisibility
from models.automation import AutomationDecision
from models.claim import Claim
from models.claim_event import ClaimEvent
from models.user import User
from services import payout_service, sync_service, triage_service
from services.claim_service import _bump_version  # shared state-machine helper


class FastTrackNotAllowedError(Exception):
    """Fast-track requested for a claim that is not a candidate."""


def _record_decision(db: Session, claim: Claim, decision_type: str, source: str,
                     status: str, reason: str | None, authorized_by: int | None,
                     data: dict) -> AutomationDecision:
    row = AutomationDecision(
        claim_id=claim.id,
        decision_type=decision_type,
        decision_source=source,
        decision_status=status,
        reason=reason,
        ruleset_version=rules.RULESET_VERSION,
        authorized_by=authorized_by,
        decision_data=data,
    )
    db.add(row)
    return row


def _transition(db: Session, claim: Claim, new_status: ClaimStatus, note: str,
                event_type: str) -> None:
    """State-machine transition with audit event + outbox record (no commit)."""
    previous = claim.status
    claim.status = new_status
    claim.status_updated_at = datetime.now(timezone.utc)
    claim.events.append(ClaimEvent(
        event_type=event_type,
        previous_status=previous,
        new_status=new_status,
        description=note,
        visibility=EventVisibility.CUSTOMER,
    ))
    _bump_version(claim)
    sync_service.record_event(db, claim, "CLAIM_STATUS_CHANGED",
                              message=note, entity_id=new_status.value,
                              audience=sync_service.AUD_ALL)


def evaluate_eligibility(db: Session, claim: Claim) -> dict:
    """Mandatory-rule evaluation for fast-track. Read-only."""
    triage = triage_service.evaluate(db, claim, persist=False)
    failed_mandatory = [
        rid for rid in rules.FAST_TRACK["mandatory_rules"]
        if rid in triage["failed_checks"]
    ]
    estimate = int(claim.estimated_repair_inr or 0)
    hard_limit = rules.FAST_TRACK["auto_approval"]["hard_limit_inr"]
    eligible = (
        claim.claim_type.value in rules.FAST_TRACK["eligible_claim_types"]
        and not failed_mandatory
        and claim.status not in {
            ClaimStatus.APPROVED, ClaimStatus.REJECTED, ClaimStatus.SETTLED,
            ClaimStatus.REJECT_RECOMMENDED, ClaimStatus.AUTO_CLOSED,
            ClaimStatus.FAST_TRACK_APPROVED,
        }
        and estimate <= hard_limit
    )
    return {
        "eligible": eligible,
        "failed_mandatory": failed_mandatory,
        "triage_category": triage["triage_category"],
        "reasons": triage["reasons"],
        "checks": triage["checks"],
        "risk_indicators": triage["risk_indicators"],
        "ruleset_version": rules.RULESET_VERSION,
        "estimate_inr": estimate,
        "hard_limit_inr": hard_limit,
        "auto_approval_enabled": rules.FAST_TRACK["auto_approval"]["enabled"],
    }


def auto_decide(db: Session, claim: Claim) -> dict | None:
    """Run after filing / document completion / estimate updates: fast-track
    automatically when every mandatory rule passes and auto-approval is
    enabled.

    Commits its own transaction (it is the tail of the caller's flow).
    Returns the eligibility result when a decision was made, else None.
    """
    eligibility = evaluate_eligibility(db, claim)
    if not eligibility["eligible"]:
        return None

    # The payout must be computable from configured terms before any
    # auto-approval — a missing deductible / unknown part material is an
    # exception that requires an authorized review.
    payout = payout_service.calculate_breakdown(claim)[0]
    if payout is None:
        _record_decision(db, claim, "FAST_TRACK", "system", "blocked",
                         "Payout not computable from configured policy terms — "
                         "authorized review required", None,
                         {"triage_category": eligibility["triage_category"]})
        db.commit()
        return eligibility

    if rules.FAST_TRACK["auto_approval"]["enabled"]:
        authorize(db, claim, authorized_by=None, eligibility=eligibility,
                  commit=False)
        # Straightforward claim: the system also completes the approval with
        # a computed payout estimate (still entirely rule-driven).
        payout = payout_service.calculate_estimate(db, claim, persist=True)
        note = ("Fast-tracked and approved by automation rules "
                f"v{rules.RULESET_VERSION}; estimated payout "
                f"₹{payout['estimated_payout']:,}")
        _transition(db, claim, ClaimStatus.APPROVED, note, "auto_approved")
        _record_decision(db, claim, "AUTO_APPROVAL", "system", "executed", note,
                         None, {"payout": payout["estimated_payout"],
                                "triage_category": eligibility["triage_category"]})
        db.commit()
        db.refresh(claim)
        sync_service.publish_claim_events(db, claim.id)
        eligibility["auto_approved"] = True
        return eligibility

    # Ops-confirmation mode: record the recommendation and route to review.
    _record_decision(db, claim, "FAST_TRACK", "system", "recommended",
                     "Fast-track candidate awaiting ops confirmation", None,
                     {"triage_category": eligibility["triage_category"]})
    db.commit()
    return eligibility


def authorize(db: Session, claim: Claim, authorized_by: int | None,
              eligibility: dict | None = None, commit: bool = True) -> dict:
    """Authorize the fast-track workflow (system when authorized_by is None).

    Moves the claim to FAST_TRACK_APPROVED via the existing state machine,
    records the decision with full evidence, and computes the payout estimate.
    """
    if eligibility is None:
        eligibility = evaluate_eligibility(db, claim)
    if not eligibility["eligible"]:
        raise FastTrackNotAllowedError(
            "Fast-track is not allowed for this claim: "
            + (", ".join(eligibility["failed_mandatory"]) or "claim type not eligible")
        )

    note = ("Fast-track authorized by automation rules "
            f"v{rules.RULESET_VERSION}"
            + (f" by ops user #{authorized_by}" if authorized_by else " (automatic)"))
    _transition(db, claim, ClaimStatus.FAST_TRACK_APPROVED, note, "fast_tracked")
    _record_decision(db, claim, "FAST_TRACK",
                     "system" if authorized_by is None else "ops",
                     "executed", note, authorized_by,
                     {"passed_rules": [c["rule_id"] for c in eligibility["checks"]
                                       if c["passed"]],
                      "failed_rules": eligibility["failed_mandatory"],
                      "risk_indicators": eligibility["risk_indicators"],
                      "triage_category": eligibility["triage_category"],
                      "estimate_inr": eligibility["estimate_inr"]})

    payout = payout_service.calculate_estimate(db, claim, persist=True)
    sync_service.record_event(
        db, claim, "PAYOUT_ESTIMATED",
        message=f"Estimated payout ₹{payout['estimated_payout']:,}",
        audience=sync_service.AUD_ALL)

    if commit:
        db.commit()
        db.refresh(claim)
        sync_service.publish_claim_events(db, claim.id)
    return {"eligibility": eligibility, "payout": payout, "note": note}


def confirm_by_ops(db: Session, claim: Claim, ops_user: User) -> dict:
    """Ops employee confirms a fast-track recommendation (ops source)."""
    eligibility = evaluate_eligibility(db, claim)
    if not eligibility["eligible"]:
        raise FastTrackNotAllowedError(
            "Fast-track is not allowed for this claim: "
            + (", ".join(eligibility["failed_mandatory"]) or "claim type not eligible")
        )
    result = authorize(db, claim, authorized_by=ops_user.id,
                       eligibility=eligibility, commit=True)
    # An authorized human confirmed — complete the approval with the payout.
    payout = result["payout"]
    _transition(db, claim, ClaimStatus.APPROVED,
                f"Approved by ops user #{ops_user.id} after fast-track; "
                f"estimated payout ₹{payout['estimated_payout']:,}",
                "auto_approved")
    _record_decision(db, claim, "AUTO_APPROVAL", "ops", "executed",
                     "Ops confirmed fast-track approval", ops_user.id,
                     {"payout": payout["estimated_payout"]})
    db.commit()
    db.refresh(claim)
    sync_service.publish_claim_events(db, claim.id)
    return result
