"""Claim schemas — creation, update, status change and responses.

The create payload matches the buildathon kit's claim shape exactly
(practice_claims.json / seed_claims.json): `garage_id`, `documents_submitted`,
and `estimate` lines with `amount_inr`. Internal model fields differ
(`garage_code`, `unit_price_inr`) and are mapped in the service layer.
"""

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from constants.enums import ClaimStatus, ClaimType, DocumentType, EventVisibility
from schemas.document_schema import DocumentRequirementResponse, DocumentResponse
from schemas.estimate_schema import EstimateLineCreate, EstimateLineResponse
from schemas.event_schema import ClaimEventResponse
from schemas.garage_schema import GarageResponse
from schemas.photo_schema import PhotoResponse
from schemas.policy_schema import PolicyResponse


class DriverDeclarations(BaseModel):
    """Exclusion-relevant declarations made by the driver (playbook M-6)."""

    driver_had_valid_licence: bool = True
    alcohol_involved: bool = False
    commercial_use: bool = False
    cause: str | None = Field(default=None, max_length=40)


class ClaimCreate(BaseModel):
    """File a claim — same shape as the kit's claim objects."""

    policy_no: str = Field(min_length=1, max_length=20)
    # Optional: required for repairable claims, omitted for theft (no repair).
    garage_id: str | None = Field(default=None, min_length=1, max_length=20)
    claim_type: ClaimType
    incident_date: date
    reported_at: datetime | None = None  # defaults to server "now" in the service layer
    description: str = Field(min_length=1)
    declarations: DriverDeclarations = DriverDeclarations()
    documents_submitted: list[str] = Field(default_factory=list, max_length=20)
    estimate: list[EstimateLineCreate] = Field(default_factory=list, max_length=50)


class ClaimCreatedResponse(BaseModel):
    """Response right after filing: identity, status and what's missing."""

    claim_id: str
    status: ClaimStatus
    estimated_payable_inr: int | None = None
    missing_documents: list[str] = Field(default_factory=list)
    message: str


class ClaimStatusUpdate(BaseModel):
    """Ops action: move a claim to a new status with an audit note.

    expected_version enables optimistic concurrency (409 on stale writes).
    """

    new_status: ClaimStatus
    note: str | None = Field(default=None, max_length=500)
    expected_version: int | None = Field(default=None, ge=1)


class ClaimNoteCreate(BaseModel):
    """Ops action: append a note to the claim's audit trail."""

    note: str = Field(min_length=1, max_length=2000)
    visibility: EventVisibility = EventVisibility.INTERNAL


class ClaimEstimateUpdate(BaseModel):
    """Customer action: add repair estimate lines after filing (kit shape)."""

    estimate: list[EstimateLineCreate] = Field(min_length=1, max_length=50)


class ClaimUpdate(BaseModel):
    """Editable claim fields (descriptions, declarations, garage).

    expected_version enables optimistic concurrency (409 on stale writes).
    """

    description: str | None = Field(default=None, min_length=1)
    garage_id: str | None = Field(default=None, min_length=1, max_length=20)
    declarations: DriverDeclarations | None = None
    expected_version: int | None = Field(default=None, ge=1)


class DocumentRequestCreate(BaseModel):
    """Ops action: request an additional document from the customer."""

    doc_type: DocumentType
    reason: str = Field(min_length=3, max_length=500)


class ClaimResponse(BaseModel):
    """Full claim detail as returned to either app.

    Model columns `public_id`/`garage_code` are exposed as `claim_id`/`garage_id`
    in API responses (the kit's naming).
    """

    model_config = ConfigDict(from_attributes=True)

    claim_id: str = Field(serialization_alias="claim_id", alias="public_id")
    status: ClaimStatus
    claim_type: ClaimType
    incident_date: date
    reported_at: datetime
    description: str
    driver_had_valid_licence: bool
    alcohol_involved: bool
    commercial_use: bool
    cause: str | None = None
    policy_no: str
    garage_id: str | None = Field(default=None, serialization_alias="garage_id", alias="garage_code")
    estimated_repair_inr: int | None = None
    estimated_payable_inr: int | None = None
    missing_documents: list[str] = Field(default_factory=list)
    status_updated_at: datetime
    created_at: datetime
    # Optimistic concurrency token: clients echo it back on writes.
    version: int = 1

    policy: PolicyResponse
    garage: GarageResponse | None = None
    documents: list[DocumentResponse] = Field(default_factory=list)
    document_requirements: list[DocumentRequirementResponse] = Field(default_factory=list)
    photos: list[PhotoResponse] = Field(default_factory=list)
    estimate_lines: list[EstimateLineResponse] = Field(default_factory=list)
    events: list[ClaimEventResponse] = Field(default_factory=list)


class ClaimListResponse(BaseModel):
    """One row of the claims queue / track list."""

    model_config = ConfigDict(from_attributes=True)

    claim_id: str = Field(serialization_alias="claim_id", alias="public_id")
    status: ClaimStatus
    claim_type: ClaimType
    incident_date: date
    policy_no: str
    garage_id: str | None = Field(default=None, serialization_alias="garage_id", alias="garage_code")
    estimated_payable_inr: int | None = None
    status_updated_at: datetime


class ClaimListEnvelope(BaseModel):
    """Envelope for the claims list with a total count."""

    claims: list[ClaimListResponse]
    total: int = Field(ge=0)
