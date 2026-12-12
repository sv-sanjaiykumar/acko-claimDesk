"""Policy and garage queries.

Small focused repositories: only database access, no business rules.
"""

from sqlalchemy import Integer, cast, func, select
from sqlalchemy.orm import Session

from models.garage import Garage
from models.policy import Policy


class PolicyRepository:
    """Read access to policies."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_policy_no(self, policy_no: str) -> Policy | None:
        return self.db.scalar(select(Policy).where(Policy.policy_no == policy_no))

    def find_by_number_and_registration(self, policy_no: str, reg_no: str) -> Policy | None:
        """Customer filing step 1: policy number + vehicle registration must match."""
        return self.db.scalar(
            select(Policy).where(Policy.policy_no == policy_no, Policy.reg_no == reg_no)
        )

    def list(self, user_id: int | None = None) -> list[Policy]:
        """All policies, or only one customer's when user_id is given."""
        stmt = select(Policy).order_by(Policy.policy_no)
        if user_id is not None:
            stmt = stmt.where(Policy.user_id == user_id)
        return list(self.db.scalars(stmt))

    def reg_no_exists(self, reg_no: str) -> bool:
        """A vehicle registration can only be insured once."""
        return self.db.scalar(
            select(func.count()).select_from(Policy).where(Policy.reg_no == reg_no)
        ) > 0

    def next_policy_no(self) -> str:
        """Generate the next MP-1xxx number, continuing past seeded policies."""
        max_suffix = self.db.scalar(
            select(func.max(cast(func.substring(Policy.policy_no, 4), Integer)))
        )
        return f"MP-{(max_suffix or 1000) + 1}"

    def add(self, policy: Policy) -> Policy:
        self.db.add(policy)
        return policy


class GarageRepository:
    """Read access to garages."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_code(self, garage_code: str) -> Garage | None:
        return self.db.scalar(select(Garage).where(Garage.garage_code == garage_code))

    def list(self, city: str | None = None, network_only: bool | None = None) -> list[Garage]:
        """Garage picker listing, filterable by city and network status."""
        stmt = select(Garage).where(Garage.is_active.is_(True)).order_by(Garage.city, Garage.name)
        if city:
            stmt = stmt.where(Garage.city == city)
        if network_only is not None:
            stmt = stmt.where(Garage.is_network.is_(network_only))
        return list(self.db.scalars(stmt))
