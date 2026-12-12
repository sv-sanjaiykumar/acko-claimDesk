"""Policy endpoints — listing, lookup, and adding a vehicle (new policy)."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.auth_deps import get_current_user
from app.dependencies import get_db
from models.user import User
from repositories.policy_garage_repository import PolicyRepository
from schemas.policy_schema import PolicyCreate, PolicyResponse
from services import claim_service, policy_service

router = APIRouter(prefix="/api/policies", tags=["policies"])


@router.get("", response_model=list[PolicyResponse])
def list_policies(
    user_id: int | None = Query(default=None, description="Scope to one customer (ops only)"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[PolicyResponse]:
    """Policies: customers always get only their own; ops may scope by user_id."""
    effective_user_id = user.id if user.role == "customer" else user_id
    return [PolicyResponse.model_validate(p)
            for p in PolicyRepository(db).list(user_id=effective_user_id)]


@router.post("", response_model=PolicyResponse, status_code=201)
def add_vehicle(
    payload: PolicyCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PolicyResponse:
    """Add a vehicle: issue a new policy for the signed-in customer's car."""
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can add vehicles")
    try:
        policy = policy_service.create_policy(db, payload, user)
    except policy_service.DuplicateVehicleError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    db.commit()
    db.refresh(policy)
    return PolicyResponse.model_validate(policy)


@router.get("/lookup", response_model=PolicyResponse)
def lookup_policy(
    policy_no: str = Query(min_length=1, max_length=20),
    reg_no: str = Query(min_length=1, max_length=20),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PolicyResponse:
    """Validate policy number + vehicle registration (filing step 1)."""
    try:
        policy = claim_service.lookup_policy(db, policy_no, reg_no)
    except claim_service.UnknownReferenceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except claim_service.RegistrationMismatchError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    # A customer may only file against their own policy.
    if user.role == "customer" and policy.user_id != user.id:
        raise HTTPException(status_code=403, detail="This policy belongs to another customer")
    return PolicyResponse.model_validate(policy)
