"""WebSocket hub — per-claim subscriber sets.

Routes /ws/claims/{claim_id} connections. The hub only remembers which
sockets listen to which claim; authorization (claim existence, visibility
filtering) happens in the router before a connection joins.

Delivery is fire-and-forget from sync code: `broadcast_nowait` queues messages
onto each subscriber's outbox queue and never blocks the request thread. A
slow or dead consumer is dropped by the send loop, not by the writer.
"""

import asyncio
import json
from collections import defaultdict

from fastapi import WebSocket


class ClaimWsHub:
    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def subscribe(self, claim_public_id: str) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=64)
        async with self._lock:
            self._subscribers[claim_public_id].add(queue)
        return queue

    async def unsubscribe(self, claim_public_id: str, queue: asyncio.Queue) -> None:
        async with self._lock:
            self._subscribers[claim_public_id].discard(queue)
            if not self._subscribers[claim_public_id]:
                self._subscribers.pop(claim_public_id, None)

    def broadcast_nowait(self, claim_public_id: str, event: dict) -> bool:
        """Queue an event for all subscribers of a claim.

        Returns True if at least one subscriber received it. Never blocks and
        never raises into the caller — a full queue for one consumer is
        dropped silently (that consumer refetches via API on reconnect).
        """
        queues = self._subscribers.get(claim_public_id)
        if not queues:
            return False
        delivered = False
        text = json.dumps(event)
        for queue in list(queues):
            try:
                queue.put_nowait(text)
                delivered = True
            except asyncio.QueueFull:
                # Consumer too slow: drop the message. The client's
                # reconnect/refetch path restores authoritative state.
                continue
        return delivered

    def subscriber_count(self, claim_public_id: str) -> int:
        return len(self._subscribers.get(claim_public_id, ()))


hub = ClaimWsHub()


async def send_loop(websocket: WebSocket, queue: asyncio.Queue) -> None:
    """Push queued events to one socket until the client disconnects."""
    try:
        while True:
            text = await queue.get()
            await websocket.send_text(text)
    except Exception:
        return  # client went away; cleanup handled by the endpoint


async def receive_loop(websocket: WebSocket) -> None:
    """Drain client messages (pings) so the socket stays healthy.

    Clients may send {"type": "ping"}; anything else is ignored — the server
    never trusts client-pushed claim data over this channel.
    """
    try:
        while True:
            text = await websocket.receive_text()
            if text == "ping":
                await websocket.send_text(json.dumps({"event_type": "pong"}))
    except Exception:
        return
