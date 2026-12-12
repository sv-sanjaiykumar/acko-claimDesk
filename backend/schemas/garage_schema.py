"""Garage schemas — garage list and detail payloads."""

from pydantic import BaseModel, ConfigDict, Field


class GarageResponse(BaseModel):
    """A garage as shown in pickers and claim detail."""

    model_config = ConfigDict(from_attributes=True)

    garage_code: str
    name: str
    address: str | None = None
    city: str
    state: str | None = None
    phone: str | None = None
    is_network: bool
    is_active: bool


class GarageListResponse(BaseModel):
    """Envelope for garage pickers (supports city/network filtering)."""

    garages: list[GarageResponse]
    total: int = Field(ge=0)
