// Vertical timeline of customer-visible claim events.

import { FileText, RefreshCw, MessageSquare, Camera, FileCheck2, Circle } from 'lucide-react'

const EVENT_ICONS = {
  claim_created: FileText,
  status_changed: RefreshCw,
  note_added: MessageSquare,
  photo_uploaded: Camera,
  document_uploaded: FileCheck2,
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
      {ordered.map((event) => {
        const Icon = EVENT_ICONS[event.event_type] ?? Circle
        return (
          <li key={event.id} className="timeline-item">
            <Icon size={17} strokeWidth={2} className="timeline-icon" aria-hidden="true" />
            <div>
              <p className="timeline-title">
                {event.description || event.event_type.replaceAll('_', ' ')}
              </p>
              <p className="timeline-time">{formatDateTime(event.created_at)}</p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
