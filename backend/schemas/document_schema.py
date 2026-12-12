"""Document schemas — submitted documents and requirements."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict

from constants.enums import DocumentType, DocumentVerificationStatus


class DocumentResponse(BaseModel):
    """A document submitted against a claim."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    doc_type: DocumentType
    file_name: str | None = None
    file_path: str | None = None
    url: str | None = None
    verification_status: DocumentVerificationStatus
    uploaded_at: datetime | None = None
    verified_at: datetime | None = None
    verification_remarks: str | None = None


class DocumentRequirementResponse(BaseModel):
    """A document a claim needs (may not have been uploaded yet)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    doc_type: DocumentType
    is_required: bool
    status: str | None = None
