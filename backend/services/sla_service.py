"""SLA tracking and monitoring (Level 2).

Every workflow stage of a claim gets one SlaTracking row when the claim
enters the stage, completed when it leaves. The monitor job (jobs/sla_monitor)
marks warnings/breaches, notifies ops, and escalates — it NEVER changes a
claim's status: an expired SLA speeds work up, it does not decide claims.

All writes are idempotent via automation_run_state keys.
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from constants import automation_rules as rules
from models.automation import AutomationRunState, SlaTracking
from models.claim import Claim
from services import automation_notification_service as notif_svc

# Statuses whose stage is "open work" (used by the monitor to skip closed claims)
STAGE_FOR_STATUS = {
    "docs_pending": "document_verification",
    "manual_review": "manual_review",
    "fast_track_approved": "fast_track_decision",
    "senior_review": "senior_review",
    "approved": "settlement",
    "customer_confirmation_pending": "settlement",
}


def _deadline(claim: Claim, stage: str) -> tuple[datetime, int]:
    hours = rules.SLA["default_targets_hours"].get(stage, 24)
    return claim.status_updated_at + timedelta(hours=hours), hours


def start_stage(db: Session, claim: Claim, stage: str | None = None) -> SlaTracking | None:
    """Open (or re-open) the SLA clock for the claim's current stage.

    Called from status transitions. An existing running row for the same
    stage is reused (re-entry doesn't duplicate); rows of other stages are
    completed. No commit — runs in the caller's transaction.
    """
    stage = stage or STAGE_FOR_STATUS.get(claim.status.value)
    if stage is None:
        return None

    # Complete any other running rows for this claim.
    for row in db.scalars(select(SlaTracking).where(
            SlaTracking.claim_id == claim.id, SlaTracking.sla_status == "running")):
        if row.workflow_stage != stage:
            row.completed_at = datetime.now(timezone.utc)
            row.sla_status = "completed"

    existing = db.scalar(select(SlaTracking).where(
        SlaTracking.claim_id == claim.id,
        SlaTracking.workflow_stage == stage,
        SlaTracking.sla_status == "running",
    ))
    if existing is not None:
        return existing

    deadline, hours = _deadline(claim, stage)
    row = SlaTracking(
        claim_id=claim.id, workflow_stage=stage,
        started_at=claim.status_updated_at, deadline_at=deadline,
        sla_status="running",
        context={"target_hours": hours, "claim_type": claim.claim_type.value},
    )
    db.add(row)
    return row


def complete_all(db: Session, claim: Claim) -> None:
    """Claim reached a terminal status: close any running SLA clocks."""
    for row in db.scalars(select(SlaTracking).where(
            SlaTracking.claim_id == claim.id, SlaTracking.sla_status == "running")):
        row.completed_at = datetime.now(timezone.utc)
        row.sla_status = "completed"


def sync_stage_after_transition(db: Session, claim: Claim) -> None:
    """Hook for update_claim_status: keep clocks aligned with the new status."""
    if claim.status.value in STAGE_FOR_STATUS:
        start_stage(db, claim)
    else:
        complete_all(db, claim)


def _claim_for_row(db: Session, row: SlaTracking) -> Claim | None:
    return db.get(Claim, row.claim_id)


def run_monitor(db: Session) -> dict:
    """One idempotent monitor pass: warnings, breaches, escalations.

    Returns counts. Safe to run on a schedule (every minute) and to run
    concurrently with itself — the run_state keys deduplicate actions.
    """
    now = datetime.now(timezone.utc)
    warn_cutoff = timedelta(hours=rules.SLA["warning_threshold_hours"])
    counts = {"warned": 0, "breached": 0, "escalated": 0}

    running = list(db.scalars(select(SlaTracking).where(SlaTracking.sla_status == "running")))
    for row in running:
        claim = _claim_for_row(db, row)
        if claim is None:
            continue
        # Skip claims no longer in the stage this row tracks.
        if STAGE_FOR_STATUS.get(claim.status.value) != row.workflow_stage:
            row.completed_at = now
            row.sla_status = "completed"
            continue

        remaining = row.deadline_at - now
        day = now.strftime("%Y%m%d")

        if remaining <= timedelta(0):
            if row.sla_status == "running":
                row.sla_status = "breached"
            counts["breached"] += 1
            key = f"sla:breach:{row.id}:{day}"
            if not _already_run(db, key):
                db.add(AutomationRunState(run_key=key, action="SLA_BREACH"))
                notif_svc.notify_sla(db, claim, row.workflow_stage, "breach",
                                     row.deadline_at)
                _escalate(db, row, claim, now)
                counts["escalated"] += 1
        elif remaining <= warn_cutoff and row.warned_at is None:
            row.warned_at = now
            counts["warned"] += 1
            key = f"sla:warn:{row.id}:{day}"
            if not _already_run(db, key):
                db.add(AutomationRunState(run_key=key, action="SLA_WARNING"))
                notif_svc.notify_sla(db, claim, row.workflow_stage, "warning",
                                     row.deadline_at)

    # Automation paths may move a claim's status without passing through
    # update_claim_status — reconcile stage clocks here so no stage goes
    # untracked (start_stage reuses running rows for the same stage).
    stageless = list(db.scalars(select(Claim).where(
        Claim.status.in_(list(STAGE_FOR_STATUS.keys())))))
    for claim in stageless:
        current_stage = STAGE_FOR_STATUS.get(claim.status.value)
        has_running = db.scalar(select(SlaTracking).where(
            SlaTracking.claim_id == claim.id,
            SlaTracking.workflow_stage == current_stage,
            SlaTracking.sla_status == "running",
        ))
        if has_running is None:
            claim.status_updated_at = claim.status_updated_at or now
            start_stage(db, claim)

    db.commit()
    return counts


def _already_run(db: Session, key: str) -> bool:
    return db.scalar(select(AutomationRunState).where(
        AutomationRunState.run_key == key)) is not None


def _escalate(db: Session, row: SlaTracking, claim: Claim, now: datetime) -> None:
    """Record an escalation on the claim's audit trail + alert ops leads."""
    from constants.enums import EventVisibility, NotificationType
    from models.claim_event import ClaimEvent
    from models.notification import Notification
    from models.user import User
    from services import sync_service

    row.escalated_at = now
    claim.events.append(ClaimEvent(
        event_type="sla_escalated",
        description=f"SLA breached at stage '{row.workflow_stage}' — escalated to supervisor",
        visibility=EventVisibility.INTERNAL,
    ))
    lead = db.scalar(select(User).where(User.role == "ops").limit(1))
    if lead is not None:
        db.add(Notification(
            claim_id=claim.id, user_id=lead.id,
            title=f"SLA breach escalation — {claim.public_id}",
            message=f"Stage '{row.workflow_stage}' breached "
                    f"(deadline {row.deadline_at.isoformat()}). Escalated for supervision.",
            notification_type=NotificationType.SLA_BREACH,
        ))
    sync_service.record_event(db, claim, "SLA_ESCALATED",
                              message=f"Stage '{row.workflow_stage}' breached",
                              audience=sync_service.AUD_OPS)


def overview(db: Session) -> dict:
    """Aggregates for the ops SLA dashboard."""
    now = datetime.now(timezone.utc)
    warn_cutoff = timedelta(hours=rules.SLA["warning_threshold_hours"])
    rows = list(db.scalars(select(SlaTracking).order_by(SlaTracking.deadline_at)))

    result = []
    counts = {"pending": 0, "warning": 0, "breached": 0, "completed": 0}
    for row in rows:
        claim = _claim_for_row(db, row)
        if claim is None:
            continue
        remaining_hours = None
        state = row.sla_status
        if row.sla_status == "running":
            remaining = row.deadline_at - now
            remaining_hours = round(remaining.total_seconds() / 3600, 1)
            state = "breached" if remaining <= timedelta(0) else (
                "warning" if remaining <= warn_cutoff else "pending")
        elif row.sla_status == "completed":
            state = "completed"
        counts[state] = counts.get(state, 0) + 1
        result.append({
            "id": row.id,
            "claim_id": claim.public_id,
            "stage": row.workflow_stage,
            "status": claim.status.value,
            "started_at": row.started_at.isoformat(),
            "deadline_at": row.deadline_at.isoformat(),
            "remaining_hours": remaining_hours,
            "sla_state": state,
            "escalated_at": row.escalated_at.isoformat() if row.escalated_at else None,
        })
    return {"counts": counts, "targets_hours": rules.SLA["default_targets_hours"],
            "rows": result}


def breaches(db: Session) -> list[dict]:
    data = overview(db)
    return [r for r in data["rows"] if r["sla_state"] == "breached"]
