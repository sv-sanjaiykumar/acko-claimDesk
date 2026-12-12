"""Scheduled background jobs (Level 2).

The SLA monitor runs as an asyncio task inside the FastAPI lifespan — no
external scheduler dependency. It is idempotent (automation_run_state keys),
so overlaps or restarts never duplicate warnings/escalations.
"""

import asyncio
import contextlib

from app.database import SessionLocal
from services import sla_service

INTERVAL_SECONDS = 60


async def sla_monitor_loop() -> None:
    """Periodic SLA sweep. Owns short-lived sessions; never crashes the app."""
    while True:
        try:
            db = SessionLocal()
            try:
                sla_service.run_monitor(db)
            finally:
                db.close()
        except Exception:
            # A failed pass must not kill the loop; the next pass retries.
            pass
        await asyncio.sleep(INTERVAL_SECONDS)


def start_jobs() -> asyncio.Task:
    return asyncio.create_task(sla_monitor_loop())


def stop_jobs(task: asyncio.Task | None) -> None:
    if task is not None:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            pass
