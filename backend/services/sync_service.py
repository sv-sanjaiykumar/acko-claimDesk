"""Cross-portal synchronization: event recording + delivery.

Pattern: transactional outbox.

1. A mutation service calls `record_event()` while the DB transaction is
   still open — the outbox row commits atomically with the change.
2. After the router's transaction commits, it calls `publish_claim_events()`
   which delivers undelivered rows to WebSocket subscribers.
3. If nobody is connected (or the hub fails), the rows stay undelivered and
   are delivered when a subscriber next connects (`deliver_pending`).

The database is always the source of truth; delivery is best-effort with
retry. Events with audience "ops" are never shown to customer connections.
"""

import json
from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app import ws_hub
from models.event_outbox import EventOutbox

# audience values
AUD_ALL = "all"
AUD_CUSTOMER = "customer"
AUD_OPS = "ops"


def record_event(
    db: Session,
    claim,  # Claim
    event_type: str,
    message: str | None = None,
    entity_id: str | None = None,
    audience: str = AUD_ALL,
    payload: dict | None = None,
) -> EventOutbox:
    """Insert an outbox row inside the caller's open transaction.

    Must be called BEFORE db.commit() so the event commits atomically with
    the change it announces (or not at all, if the transaction rolls back).
    """
    row = EventOutbox(
        claim_id=claim.id,
        claim_public_id=claim.public_id,
        event_type=event_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        message=message,
        audience=audience,
        payload=json.dumps(payload) if payload else None,
    )
    db.add(row)
    return row


def _event_dict(row: EventOutbox) -> dict:
    return {
        "event_id": f"evt-{row.id}",
        "event_type": row.event_type,
        "claim_id": row.claim_public_id,
        "entity_id": row.entity_id,
        "timestamp": row.created_at.isoformat() if row.created_at else None,
        "message": row.message,
        "audience": row.audience,
        "payload": json.loads(row.payload) if row.payload else None,
    }


def publish_claim_events(db: Session, claim_id: int) -> int:
    """Deliver all undelivered events for one claim. Called after commit.

    Safe to call from sync router code: the hub's queue put never blocks.
    Rows only stay pending when no subscriber is connected.
    """
    rows = list(db.scalars(
        select(EventOutbox)
        .where(EventOutbox.claim_id == claim_id, EventOutbox.delivered_at.is_(None))
        .order_by(EventOutbox.id)
    ))
    if not rows:
        return 0

    delivered_ids = [
        row.id for row in rows
        if ws_hub.hub.broadcast_nowait(row.claim_public_id, _event_dict(row))
    ]
    if delivered_ids:
        db.execute(
            update(EventOutbox)
            .where(EventOutbox.id.in_(delivered_ids))
            .values(delivered_at=datetime.now(timezone.utc))
        )
        db.commit()
    return len(delivered_ids)


def deliver_pending(db_factory, claim_public_id: str) -> int:
    """Deliver events missed while the subscriber was offline.

    Runs its own short-lived session. Called from the WebSocket endpoint on
    connect; brief blocking DB work is acceptable there (one call per
    connection, not per message).
    """
    db = db_factory()
    try:
        return publish_claim_events(db, _claim_row_id(db, claim_public_id))
    finally:
        db.close()


def _claim_row_id(db: Session, claim_public_id: str) -> int | None:
    from repositories.claim_repository import ClaimRepository
    claim = ClaimRepository(db).get_by_public_id(claim_public_id)
    return claim.id if claim else None
