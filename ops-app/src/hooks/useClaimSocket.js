// Live claim updates over WebSocket for the ops portal.
// Same contract and reconnect strategy as the customer hook, but ops
// receives all audiences (including customer-submitted events).

import { useEffect, useRef } from 'react'
import { readStoredToken } from '../services/apiClient'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'
const WS_BASE = API_BASE.replace(/^http/, 'ws')

export function useClaimSocket({ claimId, viewer = 'ops', onEvent, onReconnected }) {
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
      // Auth: JWT as a query param (browsers can't set headers on WS).
      const token = readStoredToken()
      const url = `${WS_BASE}/ws/claims/${encodeURIComponent(claimId)}?viewer=${viewer}&token=${encodeURIComponent(token)}`
      socket = new WebSocket(url)

      socket.onopen = () => {
        if (attempt > 0 && onReconnectedRef.current) onReconnectedRef.current()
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
