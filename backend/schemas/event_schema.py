"""Event schemas — claim history / audit trail entries."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from constants.enums import ClaimStatus, EventVisibility


class ClaimEventCreate(BaseModel):
    """Payload when appending an event (service layer use)."""

    event_type: str = Field(min_length=1, max_length=40)
    previous_status: ClaimStatus | None = None
    new_status: ClaimStatus | None = None
    description: str | None = Field(default=None, max_length=2000)
    visibility: EventVisibility = EventVisibility.CUSTOMER


class ClaimEventResponse(BaseModel):
    """A single, immutable history entry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    event_type: str
    previous_status: ClaimStatus | None = None
    new_status: ClaimStatus | None = None
    description: str | None = None
    visibility: EventVisibility
    created_at: datetime
