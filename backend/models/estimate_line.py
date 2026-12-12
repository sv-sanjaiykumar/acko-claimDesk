"""EstimateLine model — one line item of a repair estimate."""

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class EstimateLine(Base):
    __tablename__ = "estimate_lines"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )

    item: Mapped[str] = mapped_column(String(160), nullable=False)
    # Part material (plastic, metal, glass, ...) drives Level 2 depreciation;
    # kept as a plain string here so the taxonomy stays open.
    part_type: Mapped[str | None] = mapped_column(String(40))

    quantity: Mapped[int] = mapped_column(default=1, nullable=False)
    unit_price_inr: Mapped[int] = mapped_column(Numeric(12, 2), nullable=False)
    line_total_inr: Mapped[int] = mapped_column(Numeric(12, 2), nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    claim: Mapped["Claim"] = relationship(back_populates="estimate_lines")  # noqa: F821

    def __repr__(self) -> str:
        return f"<EstimateLine id={self.id} claim_id={self.claim_id} item={self.item!r}>"
