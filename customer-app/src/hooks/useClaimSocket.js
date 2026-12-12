// Live claim updates over WebSocket, with resilient reconnect.
//
// Contract with the backend (services/sync_service.py):
//   ws://host/ws/claims/{claimId}?viewer=customer|ops
//   messages: {event_type, claim_id, message, timestamp, audience, ...}
//
// Behavior:
// - "connected"        -> initial handshake, clears retry state
// - audience "ops"     -> ignored on customer connections (defence in depth;
//                         the backend already filters, we never trust that it did)
// - any business event -> onEvent(event), so the page can refetch the claim
// - disconnect         -> exponential backoff reconnect; after each successful
//                         reconnect onReconnected() fires so the page refetches
//                         authoritative state from the API (a missed event may
//                         never arrive — the outbox replays it, but we don't
//                         assume it did)

import { useEffect, useRef } from 'react'
import { readStoredToken } from '../services/apiClient'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'
const WS_BASE = API_BASE.replace(/^http/, 'ws')

const CUSTOMER_AUDIENCES = new Set(['all', 'customer'])

export function useClaimSocket({ claimId, viewer = 'customer', onEvent, onReconnected }) {
  // Keep callbacks in refs so a changing parent render never rebinds the socket.
  const onEventRef = useRef(onEvent)
  const onReconnectedRef = useRef(onReconnected)
  onEventRef.current = onEvent
  onReconnectedRef.current = onReconnected

  useEffect(() => {
    if (!claimId) return undefined

    let socket = null
    let cancelled = false
    let attempt = 0
    let retryTimer = null

    function connect() {
      if (cancelled) return
      // Auth: the JWT rides along as a query param — browsers cannot set
      // headers on WebSocket handshakes. Server rejects invalid tokens.
      const token = readStoredToken()
      const url = `${WS_BASE}/ws/claims/${encodeURIComponent(claimId)}?viewer=${viewer}&token=${encodeURIComponent(token)}`
      socket = new WebSocket(url)

      socket.onopen = () => {
        if (attempt > 0 && onReconnectedRef.current) {
          onReconnectedRef.current() // refetch: we may have missed events
        }
        attempt = 0
      }

      socket.onmessage = (raw) => {
        let event
        try {
          event = JSON.parse(raw.data)
        } catch {
          return
        }
        if (event.event_type === 'connected' || event.event_type === 'pong') return
        // Defence in depth: customers never react to ops-internal events.
        if (viewer === 'customer' && !CUSTOMER_AUDIENCES.has(event.audience ?? 'all')) return
        onEventRef.current?.(event)
      }

      socket.onclose = () => {
        if (cancelled) return
        attempt += 1
        const delay = Math.min(15000, 800 * 2 ** Math.min(attempt, 4))
        retryTimer = setTimeout(connect, delay)
      }

      socket.onerror = () => socket?.close()
    }

    connect()

    // Health ping keeps intermediaries from idling the socket out.
    const pingTimer = setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) socket.send('ping')
    }, 25000)

    return () => {
      cancelled = true
      clearInterval(pingTimer)
      clearTimeout(retryTimer)
      socket?.close()
    }
  }, [claimId, viewer])
}

export default useClaimSocket
