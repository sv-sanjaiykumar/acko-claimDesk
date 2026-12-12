"""Garage endpoints — listing for the garage picker."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.dependencies import get_db
from repositories.policy_garage_repository import GarageRepository
from schemas.garage_schema import GarageListResponse, GarageResponse

router = APIRouter(prefix="/api/garages", tags=["garages"])


@router.get("", response_model=GarageListResponse)
def list_garages(
    city: str | None = Query(default=None, max_length=80),
    network_only: bool | None = Query(default=None),
    db: Session = Depends(get_db),
) -> GarageListResponse:
    """Garage picker listing, filterable by city and network status."""
    garages = GarageRepository(db).list(city=city, network_only=network_only)
    return GarageListResponse(
        garages=[GarageResponse.model_validate(g) for g in garages],
        total=len(garages),
    )
