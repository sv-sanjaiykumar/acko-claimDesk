"""Claim model — the central entity of ClaimDesk."""

from datetime import date, datetime

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from constants.enums import ClaimStatus, ClaimType


class Claim(Base):
    __tablename__ = "claims"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Public identifier (e.g. "CL-0101") is separate from the internal PK.
    public_id: Mapped[str] = mapped_column(String(20), unique=True, index=True, nullable=False)

    policy_no: Mapped[str] = mapped_column(
        String(20), ForeignKey("policies.policy_no"), index=True, nullable=False
    )
    # Nullable: theft claims involve no repair, so no garage is chosen.
    garage_code: Mapped[str | None] = mapped_column(
        String(20), ForeignKey("garages.garage_code"), index=True
    )
    # Set once users exist; a claim may be filed without an authenticated user.
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)

    claim_type: Mapped[ClaimType] = mapped_column(
        Enum(ClaimType, native_enum=False, length=20, name="claim_type"), nullable=False
    )
    status: Mapped[ClaimStatus] = mapped_column(
        Enum(ClaimStatus, native_enum=False, length=40, name="claim_status"),
        default=ClaimStatus.DOCS_PENDING,
        index=True,
        nullable=False,
    )

    incident_date: Mapped[date] = mapped_column(Date, nullable=False)
    reported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)

    # Driver declarations (playbook M-6 exclusions)
    driver_had_valid_licence: Mapped[bool] = mapped_column(default=True, nullable=False)
    alcohol_involved: Mapped[bool] = mapped_column(default=False, nullable=False)
    commercial_use: Mapped[bool] = mapped_column(default=False, nullable=False)
    cause: Mapped[str | None] = mapped_column(String(40))

    # Money: NUMERIC, never float. estimated_payable_inr stays NULL until the
    # Level 2 payout engine computes it.
    estimated_repair_inr: Mapped[int | None] = mapped_column(Numeric(12, 2))
    estimated_payable_inr: Mapped[int | None] = mapped_column(Numeric(12, 2))

    # SLA bookkeeping (playbook B5: reminders, auto-close)
    reminders_sent: Mapped[int] = mapped_column(default=0, nullable=False)
    last_reminder_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # Optimistic concurrency: bumped on every accepted mutation so two
    # writers cannot silently overwrite each other.
    version: Mapped[int] = mapped_column(default=1, nullable=False)

    status_updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    # Relationships
    policy: Mapped["Policy"] = relationship(back_populates="claims")  # noqa: F821
    garage: Mapped["Garage"] = relationship(back_populates="claims")  # noqa: F821
    customer: Mapped["User | None"] = relationship(back_populates="claims")  # noqa: F821
    documents: Mapped[list["ClaimDocument"]] = relationship(  # noqa: F821
        back_populates="claim", cascade="all, delete-orphan", passive_deletes=True
    )
    document_requirements: Mapped[list["ClaimDocumentRequirement"]] = relationship(  # noqa: F821
        back_populates="claim", cascade="all, delete-orphan", passive_deletes=True
    )
    photos: Mapped[list["ClaimPhoto"]] = relationship(  # noqa: F821
        back_populates="claim", cascade="all, delete-orphan", passive_deletes=True
    )
    estimate_lines: Mapped[list["EstimateLine"]] = relationship(  # noqa: F821
        back_populates="claim", cascade="all, delete-orphan", passive_deletes=True
    )
    events: Mapped[list["ClaimEvent"]] = relationship(  # noqa: F821
        back_populates="claim", cascade="all, delete-orphan", passive_deletes=True
    )
    notifications: Mapped[list["Notification"]] = relationship(  # noqa: F821
        back_populates="claim", cascade="all, delete-orphan", passive_deletes=True
    )

    def __repr__(self) -> str:
        return f"<Claim id={self.id} public_id={self.public_id!r} status={self.status}>"
