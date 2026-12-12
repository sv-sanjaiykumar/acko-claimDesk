// Honest placeholder for ops modules whose backend phase hasn't landed yet.

import { Link } from 'react-router-dom'
import { CircleHelp } from 'lucide-react'
import { EmptyState } from '../components/ui'

export default function PlaceholderPage({ title, phase, needs }) {
  return (
    <main className="ops-content">
      <div className="panel">
        <h2>{title}</h2>
        <EmptyState icon={CircleHelp} title="Backend not available yet">
          <p>
            This module needs {needs} — part of {phase}, which hasn&apos;t been built in the
            backend. Per the project rules, the UI is not faked with mock data.
          </p>
          <p style={{ fontSize: '0.85rem' }}>
            What exists today: claims queue, claim workspace, document verification and the
            admin reset. Start from the <Link to="/dashboard">dashboard</Link>.
          </p>
        </EmptyState>
      </div>
    </main>
  )
}
