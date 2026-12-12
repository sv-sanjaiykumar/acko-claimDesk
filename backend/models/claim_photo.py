"""ClaimPhoto model — metadata for uploaded vehicle damage photos.

Images live on disk (backend/uploads/claims/); only metadata is stored here.
"""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class ClaimPhoto(Base):
    __tablename__ = "claim_photos"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(
        ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False
    )

    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    mime_type: Mapped[str | None] = mapped_column(String(100))
    # BigInt: photos can exceed 2 MB, and some databases count in bytes.
    file_size: Mapped[int | None] = mapped_column(BigInteger)

    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    claim: Mapped["Claim"] = relationship(back_populates="photos")  # noqa: F821

    @property
    def url(self) -> str:
        """Public URL the photo is served from (uploads/ is mounted statically)."""
        return f"/{self.file_path}"

    def __repr__(self) -> str:
        return f"<ClaimPhoto id={self.id} claim_id={self.claim_id} file={self.file_name!r}>"
