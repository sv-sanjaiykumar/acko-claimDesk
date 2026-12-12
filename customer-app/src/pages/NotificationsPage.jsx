// Notifications: the per-claim outbox, plus customer-visible claim updates.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, Inbox } from 'lucide-react'
import { EmptyState, Spinner, ErrorNote } from '../components/ui'
import { getClaim, listClaims } from '../services/claimService'
import { apiClient } from '../services/apiClient'
import { useDemoIdentity } from '../context/DemoUserContext'
import { formatDateTime, statusLabel } from '../utils/format'

const NOTIF_LABELS = {
  ack: 'Acknowledgement',
  docs_missing: 'Documents missing',
  approved: 'Approved',
  ncb_advisory: 'NCB advisory',
  reminder: 'Reminder',
  auto_closed: 'Auto-closed',
  sla_breach: 'SLA breach',
  general: 'Update',
}

export default function NotificationsPage() {
  const { user } = useDemoIdentity()
  const [claims, setClaims] = useState([])
  const [selected, setSelected] = useState('')
  const [notifications, setNotifications] = useState([])
  const [timeline, setTimeline] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    listClaims({ limit: 200, userId: user?.user_id })
      .then((data) => {
        setClaims(data.claims)
        const last = localStorage.getItem('claimdesk:last_claim')
        const initial = data.claims.find((c) => c.claim_id === last)?.claim_id
          ?? data.claims[0]?.claim_id ?? ''
        setSelected(initial)
      })
      .catch(() => setError('Could not load notifications. Is the backend running?'))
      .finally(() => setLoading(false))
  }, [user?.user_id])

  useEffect(() => {
    if (!selected) return
    let cancelled = false
    Promise.all([
      apiClient.get(`/api/claims/${selected}/notifications`),
      getClaim(selected),
    ])
      .then(([notifs, claim]) => {
        if (cancelled) return
        setNotifications(notifs)
        setTimeline((claim.events ?? []).filter((e) => e.visibility === 'customer'))
      })
      .catch(() => { if (!cancelled) setError('Could not load notifications for this claim.') })
    return () => { cancelled = true }
  }, [selected])

  return (
    <main className="page">
      <h1>Notifications</h1>

      <label className="inline-field">
        Claim
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          {claims.map((claim) => (
            <option key={claim.claim_id} value={claim.claim_id}>
              {claim.claim_id} — {statusLabel(claim.status)}
            </option>
          ))}
        </select>
      </label>

      <ErrorNote>{error}</ErrorNote>
      {loading && <Spinner />}

      {!loading && !selected && (
        <EmptyState icon={Bell} title="No claims yet">
          <p>Notifications about your claims will appear here.</p>
        </EmptyState>
      )}

      {selected && (
        <>
          <section className="card">
            <h2>Inbox for {selected}</h2>
            {notifications.length === 0 ? (
              <EmptyState icon={Inbox} title="No notifications yet">
                <p>When we send you something about this claim, it lands here.</p>
              </EmptyState>
            ) : (
              <ul className="notif-list">
                {notifications.map((notif) => (
                  <li key={notif.id} className={'notif-item' + (notif.is_read ? '' : ' unread')}>
                    <div>
                      <p className="row-title">{notif.title}</p>
                      {notif.message && <p className="hint">{notif.message}</p>}
                    </div>
                    <span className="badge badge-muted">{NOTIF_LABELS[notif.notification_type] ?? notif.notification_type}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h2>Claim updates</h2>
            {timeline.length === 0 ? (
              <p className="empty-note">No updates yet.</p>
            ) : (
              <ul className="row-list">
                {timeline.map((event) => (
                  <li key={event.id} className="notif-item">
                    <div>
                      <p>{event.description ?? event.event_type.replaceAll('_', ' ')}</p>
                      <p className="hint">{formatDateTime(event.created_at)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Link to={`/claims/${selected}`} className="btn btn-ghost">Open claim</Link>
          </section>
        </>
      )}
    </main>
  )
}
