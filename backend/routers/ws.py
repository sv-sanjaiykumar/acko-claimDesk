"""WebSocket endpoint — live claim updates for both portals.

GET ws://host/ws/claims/{claim_id}?token=<JWT>

Authorization:
- the token is REQUIRED and validated before the socket is accepted
  (unknown/expired token -> 4401 close before any data flows),
- the viewer's role comes from the token, not from a client-declared query
  param: customers can never claim to be ops,
- customer connections receive only events for claims on their OWN policies
  (4403 otherwise) and only audience "all"/"customer" events,
- ops connections receive all audiences for any claim.
"""

import asyncio
import json

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app import ws_hub
from app.database import SessionLocal
from app.security import decode_token
from models.claim import Claim
from models.policy import Policy
from services import sync_service

router = APIRouter()


def _authorize(db, claim_id: str, token: str | None) -> tuple[Claim | None, str | None, str]:
    """Check token + claim + ownership. Returns (claim, role, error_code)."""
    payload = decode_token(token) if token else None
    if payload is None or payload.get("sub") is None:
        return None, None, "4401"
    role = payload.get("role")
    claim = db.scalar(select(Claim).where(Claim.public_id == claim_id))
    if claim is None:
        return None, role, "4404"
    if role == "customer":
        owner_id = db.scalar(select(Policy.user_id).where(Policy.policy_no == claim.policy_no))
        if owner_id != int(payload["sub"]):
            return claim, role, "4403"
    return claim, role, None


@router.websocket("/ws/claims/{claim_id}")
async def claim_events_socket(
    websocket: WebSocket,
    claim_id: str,
    token: str = Query(default=""),
):
    db = SessionLocal()
    try:
        claim, role, error = _authorize(db, claim_id, token)
        if error is not None:
            await websocket.close(code=int(error))
            return
    finally:
        db.close()

    # Customers never receive ops-internal events: the socket's send loop
    # drops them at send time rather than hiding them client-side.
    allowed = ("all", "customer") if role == "customer" else ("all", "customer", "ops")

    await websocket.accept()
    queue = await ws_hub.hub.subscribe(claim_id)

    # Replay anything the client missed while disconnected (outbox rows that
    # were committed but never delivered).
    try:
        await asyncio.to_thread(sync_service.deliver_pending, SessionLocal, claim_id)
        await websocket.send_text(json.dumps({
            "event_type": "connected",
            "claim_id": claim_id,
            "viewer": role,
        }))
    except Exception:
        pass

    sender = asyncio.create_task(ws_hub.send_loop(websocket, queue, allowed))
    receiver = asyncio.create_task(ws_hub.receive_loop(websocket))
    try:
        await asyncio.wait({sender, receiver}, return_when=asyncio.FIRST_COMPLETED)
    finally:
        sender.cancel()
        receiver.cancel()
        await ws_hub.hub.unsubscribe(claim_id, queue)
        try:
            await websocket.close()
        except Exception:
            pass
