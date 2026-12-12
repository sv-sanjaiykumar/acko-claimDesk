"""Policy schemas — lookup and response payloads."""

from datetime import date

from pydantic import BaseModel, ConfigDict, Field

from constants.enums import PolicyStatus


class PolicyLookupRequest(BaseModel):
    """Identify a policy by number + vehicle registration (customer flow step 1)."""

    policy_no: str = Field(min_length=1, max_length=20)
    reg_no: str = Field(min_length=1, max_length=20)


class PolicyResponse(BaseModel):
    """Policy details safe to show in the customer filing form."""

    model_config = ConfigDict(from_attributes=True)

    policy_no: str
    holder_first_name: str
    holder_last_name: str | None = None
    city: str | None = None
    # Owning customer account (demo identity for the customer portal).
    user_id: int | None = None
    reg_no: str
    make_model: str
    first_registration_date: date | None = None
    idv_inr: int
    start_date: date
    end_date: date
    status: PolicyStatus
    zero_dep_addon: bool
    ncb_percent: int
