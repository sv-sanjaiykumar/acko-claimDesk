"""ClaimEvent model — the claim's history and audit trail.

Rows are append-only: new events are INSERTs, never UPDATEs, so history is
never overwritten. Visibility separates customer-facing timeline entries from
internal ops notes.
"""

from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from constants.enums import ClaimStatus, EventVisibility


class ClaimEvent(Base):
    __tablename__ = "claim_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # Ops user who caused the event, when applicable (notes, status changes).
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))

    # e.g. claim_created / status_changed / note_added / photo_uploaded
    event_type: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    previous_status: Mapped[ClaimStatus | None] = mapped_column(
        Enum(ClaimStatus, native_enum=False, length=40, name="claim_status")
    )
    new_status: Mapped[ClaimStatus | None] = mapped_column(
        Enum(ClaimStatus, native_enum=False, length=40, name="claim_status")
    )
    description: Mapped[str | None] = mapped_column(Text)

    visibility: Mapped[EventVisibility] = mapped_column(
        Enum(EventVisibility, native_enum=False, length=20, name="event_visibility"),
        default=EventVisibility.CUSTOMER,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    claim: Mapped["Claim"] = relationship(back_populates="events")  # noqa: F821
    actor: Mapped["User | None"] = relationship()  # noqa: F821

    def __repr__(self) -> str:
        return (
            f"<ClaimEvent id={self.id} claim_id={self.claim_id} "
            f"type={self.event_type!r} visibility={self.visibility}>"
        )
