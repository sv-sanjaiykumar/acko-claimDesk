"""User schemas — user records as seen by the API.

`UserResponse` deliberately excludes `hashed_password`.
"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from constants.enums import UserRole


class UserCreate(BaseModel):
    """Payload for creating a user (mirrors RegistrationRequest minus auth)."""

    full_name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: UserRole = UserRole.CUSTOMER


class UserResponse(BaseModel):
    """A user as returned by the API — never includes the password hash."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    role: UserRole
    is_active: bool
    created_at: datetime
