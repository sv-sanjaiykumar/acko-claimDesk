"""Automation notification engine — idempotent customer/ops notifications.

Built on the existing transactional outbox: every notification is written in
the SAME transaction as the change it announces, with an idempotency key
(automation_run_state) so retries/replays never duplicate it. WS delivery
continues through sync_service; the notifications table stays the durable,
queryable record (the customer Notifications inbox reads it).
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from constants.enums import EventVisibility, NotificationType
from models.automation import AutomationRunState
from models.claim import Claim
from models.notification import Notification
from models.user import User
from services import sync_service

# claim event_type -> (notification_type, customer title, ops title)
CUSTOMER_TEMPLATES = {
    "claim_created": ("ack", "Claim received", "Your claim has been received and is being processed"),
    "document_uploaded": ("docs_missing", "Document received", "Your document was received and will be verified shortly"),
    "document_verification": ("general", "Document update", "A document on your claim was reviewed"),
    "document_requested": ("docs_missing", "Additional document needed", "The claims team requested an additional document"),
    "fast_tracked": ("general", "Expedited processing", "Your claim qualifies for expedited processing"),
    "auto_approved": ("approved", "Claim approved", "Your claim has been approved"),
    "status_changed": ("general", "Claim update", "Your claim status changed"),
}
OPS_EVENT_TYPES = {
    "claim_created", "document_uploaded", "document_requested",
    "fast_tracked", "auto_approved", "document_verification",
}


def _key(db: Session, run_key: str) -> bool:
    """True (and reserve the key) when this action has not run yet.

    The insert happens in the caller's transaction: two concurrent writers
    cannot both reserve the same key (unique constraint).
    """
    exists = db.scalar(select(AutomationRunState).where(AutomationRunState.run_key == run_key))
    if exists is not None:
        return False
    db.add(AutomationRunState(run_key=run_key, action="NOTIFICATION"))
    return True


def notify_claim_event(db: Session, claim: Claim, event_type: str) -> None:
    """Generate customer + ops notifications for a claim event (no commit).

    Called while the business transaction is open, so notifications commit
    atomically with the change. Idempotent per (claim, event_type).
    """
    template = CUSTOMER_TEMPLATES.get(event_type)
    if template is not None:
        ntype, title, message = template
        if _key(db, f"notif:customer:{claim.id}:{event_type}"):
            db.add(Notification(
                claim_id=claim.id,
                title=title,
                message=message,
                notification_type=ntype,
            ))
            sync_service.record_event(
                db, claim, f"CUSTOMER_{event_type.upper()}",
                message=f"{title}: {message}",
                audience=sync_service.AUD_CUSTOMER,
            )
    if event_type in OPS_EVENT_TYPES and _key(
            db, f"notif:ops:{claim.id}:{event_type}"):
        db.add(Notification(
            claim_id=claim.id,
            title=f"Claim {claim.public_id}: {event_type.replace('_', ' ')}",
            message=f"Event '{event_type}' on claim {claim.public_id}",
            notification_type=NotificationType.GENERAL,
        ))
        sync_service.record_event(
            db, claim, f"OPS_{event_type.upper()}",
            message=f"Claim {claim.public_id}: {event_type.replace('_', ' ')}",
            audience=sync_service.AUD_OPS,
        )


def notify_ops(db: Session, claim: Claim, title: str, message: str,
               notification_type: NotificationType = NotificationType.GENERAL,
               user_id: int | None = None, event_type: str = "OPS_ALERT") -> None:
    """An ops-targeted alert (risk indicators, SLA warnings, escalations)."""
    db.add(Notification(
        claim_id=claim.id, user_id=user_id,
        title=title, message=message, notification_type=notification_type,
    ))
    sync_service.record_event(db, claim, event_type, message=message,
                              audience=sync_service.AUD_OPS)


def notify_risk_indicator(db: Session, claim: Claim, indicators: list[dict]) -> None:
    """Ops alert when triage found medium/high risk indicators."""
    if not indicators:
        return
    high = [i for i in indicators if i["severity"] == "high"]
    summary = "; ".join(f"{i['indicator']} ({i['severity']})" for i in indicators)
    title = ("High-severity risk indicator" if high
             else "Risk indicator") + f" — claim {claim.public_id}"
    if _key(db, f"notif:risk:{claim.id}:{summary[:60]}"):
        notify_ops(db, claim, title, summary,
                   notification_type=NotificationType.GENERAL,
                   event_type="RISK_INDICATOR")


def notify_sla(db: Session, claim: Claim, stage: str, kind: str,
               deadline: object) -> None:
    """SLA warning or breach alert to ops (idempotent per stage+kind+day)."""
    from datetime import datetime, timezone
    day_key = datetime.now(timezone.utc).strftime("%Y%m%d")
    label = "approaching deadline" if kind == "warning" else "BREACHED"
    ntype = (NotificationType.REMINDER if kind == "warning"
             else NotificationType.SLA_BREACH)
    if _key(db, f"notif:sla:{claim.id}:{stage}:{kind}:{day_key}"):
        notify_ops(db, claim,
                   f"SLA {label}: {stage.replace('_', ' ')} — {claim.public_id}",
                   f"Stage '{stage}' deadline is {deadline.isoformat()} "
                   f"({'warn' if kind == 'warning' else 'exceeded'})",
                   notification_type=ntype,
                   event_type="SLA_WARNING" if kind == "warning" else "SLA_BREACH")


def claim_notifications(db: Session, claim: Claim):
    """Customer-visible notifications for one claim, newest first."""
    return list(db.scalars(
        select(Notification)
        .where(Notification.claim_id == claim.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
    ))
