"""ClaimDocument model — a document submitted against a claim.

File contents live on disk; only metadata and paths are stored here.
"""

from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from constants.enums import DocumentType, DocumentVerificationStatus


class ClaimDocument(Base):
    __tablename__ = "claim_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )
    doc_type: Mapped[DocumentType] = mapped_column(
        Enum(DocumentType, native_enum=False, length=30, name="document_type"), nullable=False
    )

    file_name: Mapped[str | None] = mapped_column(String(255))
    file_path: Mapped[str | None] = mapped_column(String(500))

    verification_status: Mapped[DocumentVerificationStatus] = mapped_column(
        Enum(
            DocumentVerificationStatus,
            native_enum=False,
            length=30,
            name="document_verification_status",
        ),
        default=DocumentVerificationStatus.UPLOADED,
        index=True,
        nullable=False,
    )

    uploaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verification_remarks: Mapped[str | None] = mapped_column(String(500))

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    claim: Mapped["Claim"] = relationship(back_populates="documents")  # noqa: F821

    @property
    def url(self) -> str | None:
        """Public URL the document file is served from (uploads/ is mounted)."""
        return f"/{self.file_path}" if self.file_path else None

    def __repr__(self) -> str:
        return f"<ClaimDocument id={self.id} claim_id={self.claim_id} doc_type={self.doc_type}>"
