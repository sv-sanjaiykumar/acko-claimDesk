"""Shared enumerations for ClaimDesk.

These string enums are the single source of truth for values stored in the
database (models) and validated in API payloads (schemas). They are declared
with `StrEnum` so every member serialises as its plain string value.
"""

from enum import StrEnum


class UserRole(StrEnum):
    """Application roles. Only customer and operations exist for now."""

    CUSTOMER = "customer"
    OPS = "ops"


class PolicyStatus(StrEnum):
    """Lifecycle of a motor policy."""

    ACTIVE = "active"
    EXPIRED = "expired"
    CANCELLED = "cancelled"


class ClaimType(StrEnum):
    """Own-damage claim types from the ops playbook (B1)."""

    ACCIDENT = "accident"
    THEFT = "theft"
    FLOOD = "flood"
    GLASS = "glass"


class ClaimStatus(StrEnum):
    """Claim statuses used across the buildathon levels."""

    DOCS_PENDING = "docs_pending"
    MANUAL_REVIEW = "manual_review"
    SENIOR_REVIEW = "senior_review"
    FAST_TRACK_APPROVED = "fast_track_approved"
    APPROVED = "approved"
    SETTLED = "settled"
    CUSTOMER_CONFIRMATION_PENDING = "customer_confirmation_pending"
    REJECT_RECOMMENDED = "reject_recommended"
    REJECTED = "rejected"
    AUTO_CLOSED = "auto_closed"


class DocumentType(StrEnum):
    """Document types required per claim type (playbook B1)."""

    RC = "rc"
    DRIVING_LICENCE = "driving_licence"
    REPAIR_ESTIMATE = "repair_estimate"
    PHOTOS = "photos"
    FIR = "fir"
    BOTH_KEYS = "both_keys"


class DocumentVerificationStatus(StrEnum):
    """Verification lifecycle of a submitted document."""

    UPLOADED = "uploaded"
    PENDING_VERIFICATION = "pending_verification"
    VERIFIED = "verified"
    REJECTED = "rejected"


class EventVisibility(StrEnum):
    """Who can see a claim event: customers see only CUSTOMER events."""

    CUSTOMER = "customer"
    INTERNAL = "internal"


class NotificationType(StrEnum):
    """Notification categories (keeps Level 2 template mapping open)."""

    ACK = "ack"
    DOCS_MISSING = "docs_missing"
    APPROVED = "approved"
    NCB_ADVISORY = "ncb_advisory"
    REMINDER = "reminder"
    AUTO_CLOSED = "auto_closed"
    SLA_BREACH = "sla_breach"
    GENERAL = "general"
