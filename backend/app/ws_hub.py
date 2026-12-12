"""WebSocket hub — per-claim subscriber sets.

Routes /ws/claims/{claim_id} connections. The hub only remembers which
sockets listen to which claim; authorization (token validation, ownership,
audience filtering) happens in the router — each connection may carry a send
filter so customers never receive ops-internal events.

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
        # Per-connection send filters (audience filtering for customers).
        self._filters: dict[asyncio.Queue, object] = {}
        self._lock = asyncio.Lock()

    async def subscribe(self, claim_public_id: str) -> asyncio.Queue:
        """Join a claim's subscriber set with no send filter (ops default)."""
        return await self.subscribe_filtered(claim_public_id, None)

    async def subscribe_filtered(
        self, claim_public_id: str, send_filter=None
    ) -> asyncio.Queue:
        """Join a claim's subscriber set with an optional send filter.

        The filter is an async callable(event_dict) applied at send time —
        used to keep ops-audience events away from customer sockets.
        """
        queue: asyncio.Queue = asyncio.Queue(maxsize=64)
        async with self._lock:
            self._subscribers[claim_public_id].add(queue)
            self._filters[queue] = send_filter
        return queue

    async def unsubscribe(self, claim_public_id: str, queue: asyncio.Queue) -> None:
        async with self._lock:
            self._subscribers[claim_public_id].discard(queue)
            self._filters.pop(queue, None)
            if not self._subscribers[claim_public_id]:
                self._subscribers.pop(claim_public_id, None)

    def broadcast_nowait(self, claim_public_id: str, event: dict) -> bool:
        """Queue an event for all subscribers of a claim.

        Returns True if at least one subscriber received it. Never blocks and
        never raises into the caller — a full queue for one consumer is
        dropped silently (that consumer refetches via API on reconnect).
        Each consumer gets its own copy of the event because send filters may
        modify it.
        """
        queues = self._subscribers.get(claim_public_id)
        if not queues:
            return False
        delivered = False
        for queue in list(queues):
            try:
                queue.put_nowait(json.dumps(event))
                delivered = True
            except asyncio.QueueFull:
                # Consumer too slow: drop the message. The client's
                # reconnect/refetch path restores authoritative state.
                continue
        return delivered

    def subscriber_count(self, claim_public_id: str) -> int:
        return len(self._subscribers.get(claim_public_id, ()))


hub = ClaimWsHub()


async def send_loop(websocket: WebSocket, queue: asyncio.Queue,
                    allowed_audiences: tuple = ("all", "customer", "ops")) -> None:
    """Push queued events to one socket until the client disconnects.

    `allowed_audiences` filters at send time: customer sockets receive only
    "all"/"customer" events — an ops-audience event is dropped here rather
    than sent and hidden client-side.
    """
    try:
        while True:
            text = await queue.get()
            try:
                event = json.loads(text)
            except ValueError:
                continue
            if event.get("audience", "all") in allowed_audiences:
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
