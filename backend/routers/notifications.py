"""Notification endpoints — the per-claim notification outbox."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.dependencies import get_db
from models.notification import Notification
from repositories.claim_repository import ClaimRepository
from schemas.notification_schema import NotificationResponse

router = APIRouter(prefix="/api/claims/{claim_id}/notifications", tags=["notifications"])


@router.get("", response_model=list[NotificationResponse])
def list_claim_notifications(
    claim_id: str, db: Session = Depends(get_db)
) -> list[NotificationResponse]:
    """Notifications recorded for one claim (newest first)."""
    claim = ClaimRepository(db).get_by_public_id(claim_id)
    if claim is None:
        raise HTTPException(status_code=404, detail=f"Claim {claim_id} not found")
    stmt = (
        select(Notification)
        .where(Notification.claim_id == claim.id)
        .order_by(desc(Notification.created_at))
    )
    return [NotificationResponse.model_validate(n) for n in db.scalars(stmt)]
