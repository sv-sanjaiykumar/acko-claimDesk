"""Claim queries. Only database access — status logic lives in services."""

from sqlalchemy import Integer, cast, desc, func, select
from sqlalchemy.orm import Session, selectinload

from constants.enums import ClaimStatus, ClaimType
from models.claim import Claim
from models.policy import Policy


class ClaimRepository:
    """Read/write access to claims."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_public_id(self, public_id: str) -> Claim | None:
        """Full claim detail with all children eagerly loaded."""
        stmt = (
            select(Claim)
            .options(
                selectinload(Claim.policy),
                selectinload(Claim.garage),
                selectinload(Claim.documents),
                selectinload(Claim.document_requirements),
                selectinload(Claim.photos),
                selectinload(Claim.estimate_lines),
                selectinload(Claim.events),
                selectinload(Claim.notifications),
            )
            .where(Claim.public_id == public_id)
        )
        return self.db.scalar(stmt)

    def list(self,
             status: ClaimStatus | None = None,
             claim_type: ClaimType | None = None,
             policy_no: str | None = None,
             user_id: int | None = None,
             limit: int = 100,
             offset: int = 0) -> tuple[list[Claim], int]:
        """Queue listing with filters. Returns (claims, total).

        user_id scopes to one customer's claims (via their policies).
        """
        stmt = select(Claim).order_by(desc(Claim.created_at))
        count_stmt = select(func.count(Claim.id))
        if status:
            stmt = stmt.where(Claim.status == status)
            count_stmt = count_stmt.where(Claim.status == status)
        if claim_type:
            stmt = stmt.where(Claim.claim_type == claim_type)
            count_stmt = count_stmt.where(Claim.claim_type == claim_type)
        if policy_no:
            stmt = stmt.where(Claim.policy_no == policy_no)
            count_stmt = count_stmt.where(Claim.policy_no == policy_no)
        if user_id is not None:
            owner = select(Policy.policy_no).where(Policy.user_id == user_id)
            stmt = stmt.where(Claim.policy_no.in_(owner))
            count_stmt = count_stmt.where(Claim.policy_no.in_(owner))

        total = self.db.scalar(count_stmt) or 0
        claims = list(self.db.scalars(stmt.limit(limit).offset(offset)))
        return claims, total

    def next_public_id(self) -> str:
        """Generate the next CL-0xxx identifier, continuing past seeded claims."""
        max_suffix = self.db.scalar(
            select(func.max(cast(func.substring(Claim.public_id, 4), Integer)))
        )
        return f"CL-{(max_suffix or 0) + 1:04d}"

    def add(self, claim: Claim) -> Claim:
        self.db.add(claim)
        return claim
