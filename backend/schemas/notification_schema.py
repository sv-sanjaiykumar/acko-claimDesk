"""Notification schemas — in-app notification records."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from constants.enums import NotificationType


class NotificationCreate(BaseModel):
    """Payload for creating a notification record (service layer use)."""

    title: str = Field(min_length=1, max_length=200)
    message: str | None = None
    notification_type: NotificationType = NotificationType.GENERAL
    user_id: int | None = None


class NotificationResponse(BaseModel):
    """A notification as shown in either app."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    claim_id: int | None = None
    user_id: int | None = None
    title: str
    message: str | None = None
    notification_type: NotificationType
    is_read: bool
    created_at: datetime
    read_at: datetime | None = None
