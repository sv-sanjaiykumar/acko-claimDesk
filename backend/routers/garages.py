"""Garage endpoints — listing for the garage picker."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth_deps import get_current_user
from app.dependencies import get_db
from models.user import User
from repositories.policy_garage_repository import GarageRepository
from schemas.garage_schema import GarageListResponse, GarageResponse

router = APIRouter(prefix="/api/garages", tags=["garages"])


@router.get("", response_model=GarageListResponse)
def list_garages(
    city: str | None = Query(default=None, max_length=80),
    network_only: bool | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> GarageListResponse:
    """Garage picker listing, filterable by city and network status."""
    garages = GarageRepository(db).list(city=city, network_only=network_only)
    return GarageListResponse(
        garages=[GarageResponse.model_validate(g) for g in garages],
        total=len(garages),
    )
