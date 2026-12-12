// Vertical timeline of customer-visible claim events.

const EVENT_ICONS = {
  claim_created: '📄',
  status_changed: '🔄',
  note_added: '💬',
  photo_uploaded: '📷',
}

function formatDateTime(iso) {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function Timeline({ events }) {
  if (!events?.length) {
    return <p className="empty-note">Nothing has happened on this claim yet.</p>
  }
  const ordered = [...events].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  return (
    <ul className="timeline">
      {ordered.map((event) => (
        <li key={event.id} className="timeline-item">
          <span className="timeline-icon" aria-hidden="true">
            {EVENT_ICONS[event.event_type] ?? '•'}
          </span>
          <div>
            <p className="timeline-title">{event.description || event.event_type.replaceAll('_', ' ')}</p>
            <p className="timeline-time">{formatDateTime(event.created_at)}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}
