"""SQLAlchemy models for ClaimDesk.

Importing this package registers every model on the shared declarative
Base.metadata, which is what Alembic autogenerate inspects. New model files
must be imported here.
"""

from models.claim import Claim
from models.claim_document import ClaimDocument
from models.claim_document_requirement import ClaimDocumentRequirement
from models.claim_event import ClaimEvent
from models.claim_photo import ClaimPhoto
from models.estimate_line import EstimateLine
from models.event_outbox import EventOutbox
from models.garage import Garage
from models.notification import Notification
from models.policy import Policy
from models.user import User
from models.automation import (
    AutomationDecision,
    AutomationRunState,
    ClaimTriageResult,
    PayoutCalculation,
    SlaTracking,
)

__all__ = [
    "Claim",
    "ClaimDocument",
    "ClaimDocumentRequirement",
    "ClaimEvent",
    "ClaimPhoto",
    "EstimateLine",
    "Garage",
    "Notification",
    "Policy",
    "User",
    "AutomationDecision",
    "AutomationRunState",
    "ClaimTriageResult",
    "PayoutCalculation",
    "SlaTracking",
]
