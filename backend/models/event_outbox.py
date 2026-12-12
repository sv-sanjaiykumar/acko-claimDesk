"""EventOutbox model — transactional outbox for cross-portal sync.

An outbox row is inserted in the SAME transaction as the change it announces.
After commit, a publisher delivers it to WebSocket subscribers and marks it
delivered. If delivery fails, the row stays undelivered and is retried when a
subscriber reconnects — the database change itself is never rolled back.
"""

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class EventOutbox(Base):
    __tablename__ = "event_outbox"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )
    claim_public_id: Mapped[str] = mapped_column(String(20), nullable=False)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_id: Mapped[str | None] = mapped_column(String(40))
    message: Mapped[str | None] = mapped_column(Text)
    # "customer" | "ops" | "all"
    audience: Mapped[str] = mapped_column(String(20), default="all", nullable=False)
    payload: Mapped[str | None] = mapped_column(Text)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    def __repr__(self) -> str:
        return f"<EventOutbox id={self.id} type={self.event_type!r} claim={self.claim_public_id!r}>"
