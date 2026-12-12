"""Policy business rules: issuing a new policy (customer adds a vehicle)."""

from datetime import date, timedelta

from sqlalchemy.orm import Session

from models.policy import Policy
from models.user import User
from repositories.policy_garage_repository import PolicyRepository
from schemas.policy_schema import PolicyCreate


class DuplicateVehicleError(Exception):
    """The vehicle registration is already insured."""


def _to_int(value) -> int:
    """NUMERIC columns come back as Decimal — normalise for arithmetic."""
    return int(value)


def create_policy(db: Session, payload: PolicyCreate, customer: User) -> Policy:
    """Issue a new policy for the customer's vehicle.

    The holder is the signed-in account; the policy number is generated
    (continuing the seeded MP-1xxx sequence) and cover defaults to one year
    from today.
    """
    repo = PolicyRepository(db)
    reg_no = payload.reg_no.strip().upper()
    if repo.reg_no_exists(reg_no):
        raise DuplicateVehicleError(
            f"Vehicle {reg_no} is already insured on a ClaimDesk policy"
        )

    start = payload.start_date or date.today()
    end = payload.end_date or (start + timedelta(days=365))

    policy = Policy(
        policy_no=repo.next_policy_no(),
        holder_first_name=customer.full_name.split(" ")[0] or customer.full_name,
        holder_last_name=" ".join(customer.full_name.split(" ")[1:]) or None,
        city=payload.city,
        user_id=customer.id,
        reg_no=reg_no,
        make_model=payload.make_model.strip(),
        first_registration_date=payload.first_registration_date,
        idv_inr=payload.idv_inr,
        start_date=start,
        end_date=end,
        zero_dep_addon=payload.zero_dep_addon,
        ncb_percent=0,
        base_od_premium_inr=round(_to_int(payload.idv_inr) * 0.03),  # ~3% of IDV
    )
    return repo.add(policy)
