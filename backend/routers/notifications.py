"""Notification endpoints — the per-claim notification outbox."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.auth_deps import authorize_claim_access, get_current_user
from app.dependencies import get_db
from models.notification import Notification
from models.user import User
from repositories.claim_repository import ClaimRepository
from schemas.notification_schema import NotificationResponse

router = APIRouter(prefix="/api/claims/{claim_id}/notifications", tags=["notifications"])


@router.get("", response_model=list[NotificationResponse])
def list_claim_notifications(
    claim_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[NotificationResponse]:
    """Notifications recorded for one claim (newest first)."""
    claim = ClaimRepository(db).get_by_public_id(claim_id)
    if claim is None:
        raise HTTPException(status_code=404, detail=f"Claim {claim_id} not found")
    authorize_claim_access(claim, user)
    stmt = (
        select(Notification)
        .where(Notification.claim_id == claim.id)
        .order_by(desc(Notification.created_at))
    )
    return [NotificationResponse.model_validate(n) for n in db.scalars(stmt)]
