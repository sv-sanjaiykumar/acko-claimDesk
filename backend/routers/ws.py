"""WebSocket endpoint — live claim updates for both portals.

GET ws://localhost:8000/ws/claims/{claim_id}?viewer=customer|ops

Authorization reality check: the backend has no login/token system yet (the
`users` table exists but no auth endpoints). Until that phase lands:
- the claim must exist (unknown claim -> 4404 close),
- `viewer=customer` connections receive ONLY events with audience
  "all"/"customer" — ops-internal events are filtered at send time,
- `viewer=ops` receives everything for the claim.

When token auth arrives, the viewer identity comes from the validated token
and customer connections are additionally scoped to claims they own.
"""

import asyncio
import json

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app import ws_hub
from app.database import SessionLocal
from repositories.claim_repository import ClaimRepository
from services import sync_service

router = APIRouter()


@router.websocket("/ws/claims/{claim_id}")
async def claim_events_socket(
    websocket: WebSocket,
    claim_id: str,
    viewer: str = Query(default="customer"),
):
    db = SessionLocal()
    try:
        claim = ClaimRepository(db).get_by_public_id(claim_id)
        if claim is None:
            await websocket.close(code=4404)
            return
    finally:
        db.close()

    await websocket.accept()
    queue = await ws_hub.hub.subscribe(claim_id)

    # Replay anything the client missed while disconnected (outbox rows that
    # were committed but never delivered).
    try:
        await asyncio.to_thread(sync_service.deliver_pending, SessionLocal, claim_id)
        await websocket.send_text(json.dumps({
            "event_type": "connected",
            "claim_id": claim_id,
            "viewer": viewer,
        }))
    except Exception:
        pass

    sender = asyncio.create_task(ws_hub.send_loop(websocket, queue))
    receiver = asyncio.create_task(ws_hub.receive_loop(websocket))
    try:
        done, pending = await asyncio.wait({sender, receiver},
                                           return_when=asyncio.FIRST_COMPLETED)
    finally:
        sender.cancel()
        receiver.cancel()
        await ws_hub.hub.unsubscribe(claim_id, queue)
        try:
            await websocket.close()
        except Exception:
            pass
