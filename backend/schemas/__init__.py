"""Pydantic schemas for ClaimDesk API payloads.

Request/response models, one file per domain. Schemas carry validation only —
no business logic and no database access. New schema files should be
re-exported here for convenient imports.
"""

from schemas.auth_schema import (
    CurrentUserResponse,
    LoginRequest,
    RegistrationRequest,
    TokenResponse,
)
from schemas.claim_schema import (
    ClaimCreate,
    ClaimCreatedResponse,
    ClaimListEnvelope,
    ClaimListResponse,
    ClaimResponse,
    ClaimStatusUpdate,
    ClaimUpdate,
    DriverDeclarations,
)
from schemas.document_schema import DocumentRequirementResponse, DocumentResponse
from schemas.estimate_schema import EstimateLineCreate, EstimateLineResponse
from schemas.event_schema import ClaimEventCreate, ClaimEventResponse
from schemas.garage_schema import GarageListResponse, GarageResponse
from schemas.notification_schema import NotificationCreate, NotificationResponse
from schemas.photo_schema import PhotoResponse
from schemas.policy_schema import PolicyLookupRequest, PolicyResponse
from schemas.user_schema import UserCreate, UserResponse

__all__ = [
    "ClaimCreate",
    "ClaimCreatedResponse",
    "ClaimEventCreate",
    "ClaimEventResponse",
    "ClaimListEnvelope",
    "ClaimListResponse",
    "ClaimResponse",
    "ClaimStatusUpdate",
    "ClaimUpdate",
    "CurrentUserResponse",
    "DocumentRequirementResponse",
    "DocumentResponse",
    "DriverDeclarations",
    "EstimateLineCreate",
    "EstimateLineResponse",
    "GarageListResponse",
    "GarageResponse",
    "LoginRequest",
    "NotificationCreate",
    "NotificationResponse",
    "PhotoResponse",
    "PolicyLookupRequest",
    "PolicyResponse",
    "RegistrationRequest",
    "TokenResponse",
    "UserCreate",
    "UserResponse",
]
