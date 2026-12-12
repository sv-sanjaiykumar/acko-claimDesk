// Ops notifications: recent claim activity across the book, newest first —
// new submissions, doc uploads, status changes (the seeded notifications).

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { Spinner, EmptyState } from '../components/ui'
import { listClaims, getClaim } from '../services/claimService'
import { formatDateTime } from '../utils/format'

export default function NotificationsPage() {
  const [claims, setClaims] = useState([])
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    listClaims({ limit: 200 })
      .then(async (data) => {
        if (cancelled) return
        setClaims(data.claims)
        // Pull timelines for the most recently updated claims (bounded work).
        const recent = [...data.claims]
          .sort((a, b) => new Date(b.status_updated_at) - new Date(a.status_updated_at))
          .slice(0, 12)
        const timelines = await Promise.all(
          recent.map((claim) => getClaim(claim.claim_id).catch(() => null)),
        )
        if (cancelled) return
        const events = timelines
          .filter(Boolean)
          .flatMap((claim) => (claim.events ?? []).map((event) => ({ ...event, claim })))
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
          .slice(0, 40)
        setItems(events)
      })
      .catch(() => { if (!cancelled) setError('Could not load notifications. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const grouped = useMemo(() => {
    const map = new Map()
    for (const item of items) {
      if (!map.has(item.claim.claim_id)) map.set(item.claim.claim_id, [])
      map.get(item.claim.claim_id).push(item)
    }
    return [...map.entries()]
  }, [items])

  if (loading) return <main className="ops-content"><Spinner /></main>

  return (
    <main className="ops-content">
      {error && <p className="error-note">{error}</p>}

      <div className="panel">
        <h2>Recent claim activity</h2>
        {grouped.length === 0 ? (
          <EmptyState icon={Bell} title="No activity">
            <p>Claim events (submissions, uploads, status changes) will appear here.</p>
          </EmptyState>
        ) : (
          grouped.map(([claimId, events]) => (
            <div key={claimId} style={{ marginBottom: '0.9rem' }}>
              <p className="doc-title" style={{ marginBottom: '0.2rem' }}>
                <Link to={`/claims/${claimId}`}>{claimId}</Link>
              </p>
              {events.map((event) => (
                <div key={`${claimId}-${event.id}`} className="event-row">
                  <div className="event-body">
                    <p className="event-desc">{event.description ?? event.event_type.replaceAll('_', ' ')}</p>
                    <p className="event-meta">{formatDateTime(event.created_at)}</p>
                  </div>
                  <span className={'badge ' + (event.visibility === 'internal' ? 'badge-muted' : 'badge-info')}>
                    {event.visibility === 'internal' ? 'internal' : 'customer'}
                  </span>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      <p className="event-meta">
        {claims.length} claim{claims.length === 1 ? '' : 's'} in the book · showing the latest activity
      </p>
    </main>
  )
}
