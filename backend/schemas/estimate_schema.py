"""Estimate schemas — repair estimate line items."""

from pydantic import BaseModel, ConfigDict, Field


class EstimateLineCreate(BaseModel):
    """One repair estimate line, in the kit's shape ({item, part_type, amount_inr})."""

    item: str = Field(min_length=1, max_length=160)
    # Material taxonomy (plastic, metal, glass, ...) drives Level 2
    # depreciation; kept as a free string until the taxonomy is locked.
    part_type: str | None = Field(default=None, max_length=40)
    amount_inr: int = Field(ge=0, le=100_000_000)


class EstimateLineResponse(BaseModel):
    """An estimate line as stored."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    item: str
    part_type: str | None = None
    quantity: int
    unit_price_inr: int
    line_total_inr: int
