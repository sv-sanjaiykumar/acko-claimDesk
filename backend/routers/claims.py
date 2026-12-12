"""Claim endpoints — filing (customer) and reading (both apps).

All routes require a bearer token. Customers are scoped to their own
policies' claims; ops staff see the whole queue. Ops-only actions (status,
notes, document requests) are guarded by role.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Form, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session

from app.auth_deps import authorize_claim_access, get_current_user, require_ops
from app.config import get_settings
from app.dependencies import get_db
from constants.enums import ClaimStatus, ClaimType, DocumentType
from constants.playbook import missing_documents_for, required_documents_for
from models.user import User
from repositories.claim_repository import ClaimRepository
from routers.uploads import DOCUMENT_MIME_TYPES, save_upload
from schemas.claim_schema import (
    ClaimCreate,
    ClaimCreatedResponse,
    ClaimEstimateUpdate,
    ClaimListEnvelope,
    ClaimListResponse,
    ClaimNoteCreate,
    ClaimResponse,
    ClaimStatusUpdate,
    ClaimUpdate,
    DocumentRequestCreate,
)
from services import automation_pipeline, claim_service

router = APIRouter(prefix="/api/claims", tags=["claims"])


@router.post("", response_model=ClaimCreatedResponse, status_code=201)
def create_claim(payload: ClaimCreate, db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)) -> ClaimCreatedResponse:
    """File a new claim (customer app, final step of the wizard).

    The automation pipeline runs right after the Level 1 filing: first
    triage, customer/ops notifications, SLA clock — and an auto fast-track
    attempt (a fresh filing has unverified documents, so it normally routes
    to review; approval happens once docs are verified).
    """
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers file claims")
    try:
        claim = claim_service.create_claim(db, payload, customer_id=user.id)
    except claim_service.UnknownReferenceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    automation_pipeline.on_claim_filed(db, claim)

    missing = [d.value for d in missing_documents_for(payload.claim_type,
                                                      payload.documents_submitted)]
    return ClaimCreatedResponse(
        claim_id=claim.public_id,
        status=claim.status,
        missing_documents=missing,
        message=(
            "We've received your claim. Please upload the missing documents."
            if missing
            else "We've received your claim. Our team will review it shortly."
        ),
    )


@router.get("", response_model=ClaimListEnvelope)
def list_claims(
    status: ClaimStatus | None = None,
    claim_type: ClaimType | None = None,
    policy_no: str | None = None,
    user_id: int | None = Query(default=None, description="Scope to one customer's claims (ops only)"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ClaimListEnvelope:
    """Claim list with filters. Customers always see only their own claims;
    ops sees the whole queue (and may scope with ?user_id=)."""
    effective_user_id = user_id
    if user.role == "customer":
        effective_user_id = user.id  # server-enforced scope, ignoring the param
    claims, total = ClaimRepository(db).list(
        status=status, claim_type=claim_type, policy_no=policy_no,
        user_id=effective_user_id, limit=limit, offset=offset,
    )
    return ClaimListEnvelope(
        claims=[ClaimListResponse.model_validate(c) for c in claims],
        total=total,
    )


@router.get("/{claim_id}", response_model=ClaimResponse)
def get_claim(claim_id: str, db: Session = Depends(get_db),
              user: User = Depends(get_current_user)) -> ClaimResponse:
    """Full claim detail: policy, garage, documents, photos, estimate, history."""
    claim = _get_claim_or_404(db, claim_id)
    authorize_claim_access(claim, user)

    data = ClaimResponse.model_validate(claim)
    data.missing_documents = [
        r.doc_type.value for r in claim.document_requirements if r.status == "missing"
    ]
    return data


@router.patch("/{claim_id}", response_model=ClaimResponse)
def update_claim(
    claim_id: str,
    payload: ClaimUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ClaimResponse:
    """Apply customer edits (description, garage, declarations) to a claim."""
    claim = _get_claim_or_404(db, claim_id)
    authorize_claim_access(claim, user)
    try:
        claim_service.update_claim(db, claim, payload)
    except claim_service.UnknownReferenceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except claim_service.VersionConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    data = ClaimResponse.model_validate(claim)
    data.missing_documents = [
        r.doc_type.value for r in claim.document_requirements if r.status == "missing"
    ]
    return data


@router.patch("/{claim_id}/status", response_model=ClaimResponse)
def update_claim_status(
    claim_id: str,
    payload: ClaimStatusUpdate,
    db: Session = Depends(get_db),
    _ops: User = Depends(require_ops),
) -> ClaimResponse:
    """Ops action: move a claim to a new status (audit-noted)."""
    claim = _get_claim_or_404(db, claim_id)
    try:
        claim_service.update_claim_status(db, claim, payload.new_status, payload.note,
                                          expected_version=payload.expected_version)
    except claim_service.VersionConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    automation_pipeline.on_status_changed(db, claim)

    data = ClaimResponse.model_validate(claim)
    data.missing_documents = [
        r.doc_type.value for r in claim.document_requirements if r.status == "missing"
    ]
    return data


@router.post("/{claim_id}/notes", status_code=201, response_model=ClaimResponse)
def add_claim_note(
    claim_id: str,
    payload: ClaimNoteCreate,
    db: Session = Depends(get_db),
    _ops: User = Depends(require_ops),
) -> ClaimResponse:
    """Ops action: append a note to the claim's audit trail."""
    claim = _get_claim_or_404(db, claim_id)
    claim_service.add_note(db, claim, payload.note, payload.visibility)

    data = ClaimResponse.model_validate(claim)
    data.missing_documents = [
        r.doc_type.value for r in claim.document_requirements if r.status == "missing"
    ]
    return data


@router.post("/{claim_id}/estimate", response_model=ClaimResponse)
def add_estimate_lines(
    claim_id: str,
    payload: ClaimEstimateUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ClaimResponse:
    """Customer action: add repair estimate details after filing."""
    claim = _get_claim_or_404(db, claim_id)
    authorize_claim_access(claim, user)
    try:
        claim_service.add_estimate_lines(db, claim, payload.estimate)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    automation_pipeline.on_estimate_updated(db, claim)

    data = ClaimResponse.model_validate(claim)
    data.missing_documents = [
        r.doc_type.value for r in claim.document_requirements if r.status == "missing"
    ]
    return data


@router.post("/{claim_id}/document-requests", status_code=201, response_model=ClaimResponse)
def request_document(
    claim_id: str,
    payload: DocumentRequestCreate,
    db: Session = Depends(get_db),
    _ops: User = Depends(require_ops),
) -> ClaimResponse:
    """Ops action: request an additional document from the customer.

    The requirement appears in the customer's "we still need" list and the
    customer is notified through the sync channel.
    """
    claim = _get_claim_or_404(db, claim_id)
    claim_service.request_document(db, claim, payload.doc_type, payload.reason)

    data = ClaimResponse.model_validate(claim)
    data.missing_documents = [
        r.doc_type.value for r in claim.document_requirements if r.status == "missing"
    ]
    return data


@router.post("/{claim_id}/photos", status_code=201)
async def upload_photo(
    claim_id: str,
    file: UploadFile,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Upload a damage photo for a claim (customer app)."""
    claim = _get_claim_or_404(db, claim_id)
    authorize_claim_access(claim, user)

    settings = get_settings()
    stored_name, file_size = await save_upload(file, claim.public_id, settings.upload_dir,
                                               folder="photos")
    file_path = f"uploads/claims/{claim.public_id}/photos/{stored_name}"

    claim_service.add_photo(
        db, claim, file_name=file.filename or stored_name,
        file_path=file_path, mime_type=file.content_type, file_size=file_size,
    )
    return {"claim_id": claim.public_id, "file_name": file.filename,
            "file_path": file_path, "url": f"/{file_path}"}


@router.post("/{claim_id}/documents", status_code=201)
async def upload_document(
    claim_id: str,
    doc_type: str = Form(...),
    file: UploadFile = ...,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Upload a required document for a claim AFTER filing (customer app).

    Used when the customer didn't have e.g. the repair estimate at filing time.
    """
    claim = _get_claim_or_404(db, claim_id)
    authorize_claim_access(claim, user)

    try:
        document_type = DocumentType(doc_type.lower())
    except ValueError:
        raise HTTPException(status_code=422,
                            detail=f"Unknown document type '{doc_type}'") from None

    if document_type == DocumentType.PHOTOS:
        raise HTTPException(
            status_code=422,
            detail="Damage photos are uploaded through the photo upload endpoint.",
        )
    # Accept docs the playbook requires OR docs ops explicitly requested for
    # this claim (document requests extend the requirement list).
    playbook = {d.value for d in required_documents_for(claim.claim_type)}
    requested = {r.doc_type.value for r in claim.document_requirements}
    if document_type.value not in playbook | requested:
        raise HTTPException(
            status_code=422,
            detail=f"{document_type.value} is not required for a {claim.claim_type.value} claim.",
        )

    settings = get_settings()
    stored_name, _ = await save_upload(file, claim.public_id, settings.upload_dir,
                                       folder="documents", allowed_types=DOCUMENT_MIME_TYPES)
    file_path = f"uploads/claims/{claim.public_id}/documents/{stored_name}"

    claim_service.add_document(db, claim, document_type,
                               file_name=file.filename or stored_name, file_path=file_path)
    return {"claim_id": claim.public_id, "doc_type": document_type.value,
            "file_name": file.filename, "url": f"/{file_path}"}


def _get_claim_or_404(db: Session, claim_id: str):
    claim = ClaimRepository(db).get_by_public_id(claim_id)
    if claim is None:
        raise HTTPException(status_code=404, detail=f"Claim {claim_id} not found")
    return claim
