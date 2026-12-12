"""Photo schemas — vehicle damage photo metadata."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class PhotoResponse(BaseModel):
    """Metadata for an uploaded damage photo (binary stays on disk)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    file_name: str
    file_path: str
    url: str | None = None
    mime_type: str | None = None
    file_size: int | None = None
    uploaded_at: datetime
