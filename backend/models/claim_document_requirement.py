"""ClaimDocumentRequirement model — which documents a claim NEEDS.

Deliberately separate from ClaimDocument: a required document may not have
been uploaded yet, and the gap between the two tables is exactly the
"missing documents" list used throughout the product.
"""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from constants.enums import DocumentType


class ClaimDocumentRequirement(Base):
    __tablename__ = "claim_document_requirements"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )
    doc_type: Mapped[DocumentType] = mapped_column(
        Enum(DocumentType, native_enum=False, length=30, name="document_type"), nullable=False
    )
    is_required: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Free-form status for later phases (e.g. "requested", "waived").
    status: Mapped[str | None] = mapped_column(String(40))

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    claim: Mapped["Claim"] = relationship(back_populates="document_requirements")  # noqa: F821

    def __repr__(self) -> str:
        return (
            f"<ClaimDocumentRequirement id={self.id} claim_id={self.claim_id} "
            f"doc_type={self.doc_type} required={self.is_required}>"
        )
