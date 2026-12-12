"""Reusable FastAPI dependencies.

Minimal for Phase 1: only the database session dependency is re-exported here.
Authentication/authorisation dependencies will be added in a later phase.
"""

from app.database import get_db

__all__ = ["get_db"]
