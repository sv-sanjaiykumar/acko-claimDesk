"""Policy model — motor insurance policies."""

from datetime import date, datetime

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from constants.enums import PolicyStatus


class Policy(Base):
    __tablename__ = "policies"

    id: Mapped[int] = mapped_column(primary_key=True)
    policy_no: Mapped[str] = mapped_column(String(20), unique=True, index=True, nullable=False)

    # Customer information
    holder_first_name: Mapped[str] = mapped_column(String(80), nullable=False)
    holder_last_name: Mapped[str | None] = mapped_column(String(80))
    city: Mapped[str | None] = mapped_column(String(80))

    # Owning customer account (demo: seeded from the holder name; real auth
    # will replace the seeding with registration).
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    customer: Mapped["User | None"] = relationship()  # noqa: F821

    # Vehicle
    reg_no: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    make_model: Mapped[str] = mapped_column(String(120), nullable=False)
    first_registration_date: Mapped[date | None] = mapped_column(Date)

    # Cover
    idv_inr: Mapped[int] = mapped_column(Numeric(12, 2), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[PolicyStatus] = mapped_column(
        Enum(PolicyStatus, native_enum=False, length=20, name="policy_status"),
        default=PolicyStatus.ACTIVE,
        nullable=False,
    )

    # Add-ons / pricing (needed by the Level 2 payout engine)
    zero_dep_addon: Mapped[bool] = mapped_column(default=False, nullable=False)
    ncb_percent: Mapped[int] = mapped_column(default=0, nullable=False)
    base_od_premium_inr: Mapped[int] = mapped_column(Numeric(12, 2), default=0, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    claims: Mapped[list["Claim"]] = relationship(back_populates="policy")  # noqa: F821

    def __repr__(self) -> str:
        return f"<Policy id={self.id} policy_no={self.policy_no!r} reg_no={self.reg_no!r}>"
