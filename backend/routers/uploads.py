"""Upload storage helper — saves photo files to disk.

Files live under uploads/claims/<claim_id>/; the database stores only the
relative path. Size limit keeps accidental huge uploads from filling the disk.
"""

import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB per file
IMAGE_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic"}
DOCUMENT_MIME_TYPES = IMAGE_MIME_TYPES | {"application/pdf"}


async def save_upload(
    file: UploadFile,
    claim_public_id: str,
    upload_dir: Path,
    folder: str = "photos",
    allowed_types: set[str] | None = None,
) -> tuple[str, int]:
    """Persist an uploaded file and return (stored file name, size in bytes).

    Files are grouped per claim: uploads/claims/<claim_id>/<folder>/<name>.
    Photos accept images only; documents also accept PDFs.
    """
    allowed = allowed_types or IMAGE_MIME_TYPES
    if file.content_type not in allowed:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type {file.content_type}.",
        )

    claim_dir = upload_dir / "claims" / claim_public_id / folder
    claim_dir.mkdir(parents=True, exist_ok=True)

    suffix = Path(file.filename or "photo.jpg").suffix.lower() or ".jpg"
    stored_name = f"{uuid.uuid4().hex[:12]}{suffix}"
    target = claim_dir / stored_name

    size = 0
    with target.open("wb") as out:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                out.close()
                target.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="Photo exceeds the 10 MB limit")
            out.write(chunk)

    return stored_name, size
