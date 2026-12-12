"""Admin endpoints — database reset for demos and test runs."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth_deps import require_ops
from app.dependencies import get_db
from models.user import User
from services.seed_service import reset_database

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.post("/reset")
def admin_reset(db: Session = Depends(get_db),
                _ops: User = Depends(require_ops)) -> dict:
    """Wipe all tables and reload exactly the seed data (ops only)."""
    claim_count = reset_database(db)
    return {"status": "reset", "claims_loaded": claim_count}
