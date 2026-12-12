"""Auth schemas — registration, login and token payloads."""

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from constants.enums import UserRole


class RegistrationRequest(BaseModel):
    """Create a new user account."""

    full_name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    # Plain text over HTTPS only; the API hashes it before storage.
    password: str = Field(min_length=8, max_length=128)
    role: UserRole = UserRole.CUSTOMER


class LoginRequest(BaseModel):
    """Exchange credentials for a token."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    """JWT access token envelope."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int


class CurrentUserResponse(BaseModel):
    """Minimal identity payload embedded in authenticated responses."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    role: UserRole
