"""Policy endpoints — listing and lookup for the filing flow."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.dependencies import get_db
from repositories.policy_garage_repository import PolicyRepository
from schemas.policy_schema import PolicyResponse
from services import claim_service

router = APIRouter(prefix="/api/policies", tags=["policies"])


@router.get("", response_model=list[PolicyResponse])
def list_policies(
    user_id: int | None = Query(default=None, description="Scope to one customer"),
    db: Session = Depends(get_db),
) -> list[PolicyResponse]:
    """Policies in the dataset; pass user_id for one customer's own policies."""
    return [PolicyResponse.model_validate(p)
            for p in PolicyRepository(db).list(user_id=user_id)]


@router.get("/lookup", response_model=PolicyResponse)
def lookup_policy(
    policy_no: str = Query(min_length=1, max_length=20),
    reg_no: str = Query(min_length=1, max_length=20),
    db: Session = Depends(get_db),
) -> PolicyResponse:
    """Validate policy number + vehicle registration (filing step 1)."""
    try:
        policy = claim_service.lookup_policy(db, policy_no, reg_no)
    except claim_service.UnknownReferenceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except claim_service.RegistrationMismatchError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return PolicyResponse.model_validate(policy)
