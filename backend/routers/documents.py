"""Document endpoints — the ops verification queue and verify/reject actions."""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth_deps import authorize_claim_access, get_current_user, require_ops
from app.dependencies import get_db
from constants.enums import DocumentVerificationStatus
from models.claim_document import ClaimDocument
from models.user import User
from schemas.document_schema import DocumentResponse
from services import automation_pipeline, claim_service

router = APIRouter(prefix="/api/documents", tags=["documents"])


class DocumentVerificationRequest(BaseModel):
    """Ops decision on a submitted document."""

    verification_status: DocumentVerificationStatus
    remarks: str | None = Field(default=None, max_length=500)


class DocumentQueueItem(DocumentResponse):
    """A queued document plus the claim it belongs to."""

    claim_id: str


class DocumentQueueEnvelope(BaseModel):
    documents: list[DocumentQueueItem]
    total: int = Field(ge=0)


@router.get("", response_model=DocumentQueueEnvelope)
def list_documents(
    verification_status: DocumentVerificationStatus | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _ops: User = Depends(require_ops),
) -> DocumentQueueEnvelope:
    """Documents across all claims, filterable by verification status."""
    base = (
        select(ClaimDocument)
        .join(ClaimDocument.claim)
        .order_by(ClaimDocument.uploaded_at.desc().nullslast(), ClaimDocument.id.desc())
    )
    count_stmt = select(func.count(ClaimDocument.id))
    if verification_status:
        base = base.where(ClaimDocument.verification_status == verification_status)
        count_stmt = count_stmt.where(ClaimDocument.verification_status == verification_status)

    total = db.scalar(count_stmt) or 0
    docs = list(db.scalars(base.limit(limit).offset(offset)))
    items = []
    for doc in docs:
        data = DocumentResponse.model_validate(doc).model_dump()
        data["claim_id"] = doc.claim.public_id
        items.append(DocumentQueueItem.model_validate(data))
    return DocumentQueueEnvelope(documents=items, total=total)


@router.patch("/{document_id}", response_model=DocumentResponse)
def verify_document(
    document_id: int,
    payload: DocumentVerificationRequest,
    db: Session = Depends(get_db),
    _ops: User = Depends(require_ops),
) -> DocumentResponse:
    """Verify or reject a document (ops). The customer sees the outcome."""
    try:
        document = claim_service.set_document_verification(
            db, document_id, payload.verification_status, payload.remarks
        )
    except claim_service.UnknownReferenceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    # Re-triage after the verification; the pipeline auto-fast-tracks the
    # claim when every mandatory rule now passes (straightforward claims).
    automation_pipeline.on_document_verified(db, document.claim)
    return DocumentResponse.model_validate(document)
