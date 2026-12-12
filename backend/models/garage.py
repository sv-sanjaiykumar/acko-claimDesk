"""Garage model — repair garages and their network status."""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Garage(Base):
    __tablename__ = "garages"

    id: Mapped[int] = mapped_column(primary_key=True)
    garage_code: Mapped[str] = mapped_column(String(20), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)

    address: Mapped[str | None] = mapped_column(String(255))
    city: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    state: Mapped[str | None] = mapped_column(String(80))
    phone: Mapped[str | None] = mapped_column(String(20))

    # Cashless (network) vs reimbursement garages
    is_network: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    claims: Mapped[list["Claim"]] = relationship(back_populates="garage")  # noqa: F821

    def __repr__(self) -> str:
        return f"<Garage id={self.id} garage_code={self.garage_code!r} city={self.city!r}>"
