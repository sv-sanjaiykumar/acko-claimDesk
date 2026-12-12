"""FastAPI application entry point.

Kept small and focused:
- configure CORS for the two frontend dev origins
- register routers (as they are implemented in later phases)
- root and health-check endpoints
"""

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.config import get_settings
from app.database import get_db
from app.jobs import start_jobs, stop_jobs
from routers import admin, auth, automation, claims, documents, garages, notifications, policies, ws
from services.seed_service import ensure_seeded

settings = get_settings()

app = FastAPI(title=settings.app_name)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Uploads (damage photos) are served back to both apps from disk.
app.mount("/uploads", StaticFiles(directory=settings.upload_dir), name="uploads")

app.include_router(policies.router)
app.include_router(garages.router)
app.include_router(auth.router)
app.include_router(claims.router)
app.include_router(documents.router)
app.include_router(notifications.router)
app.include_router(automation.router)
app.include_router(ws.router)
app.include_router(admin.router)

_sla_job_task = None


@app.on_event("startup")
def seed_on_first_boot() -> None:
    """Load the seed data the first time the app runs against an empty database."""
    global _sla_job_task
    ensure_seeded()
    # Level 2: background SLA monitor (idempotent, safe to overlap).
    _sla_job_task = start_jobs()


@app.on_event("shutdown")
def stop_background_jobs() -> None:
    global _sla_job_task
    stop_jobs(_sla_job_task)
    _sla_job_task = None


@app.get("/")
def root() -> dict[str, str]:
    return {"app": settings.app_name, "status": "running"}


@app.get("/health")
def health(db=Depends(get_db)) -> dict[str, str]:
    """Reports process and database connectivity."""
    try:
        db.execute(text("SELECT 1"))
        database = "connected"
    except Exception:  # noqa: BLE001 - health check must not raise
        database = "unavailable"
    return {"status": "ok", "environment": settings.environment, "database": database}
