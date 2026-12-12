// Customer app home: two clear paths — file a claim, or track one.

import { Link } from 'react-router-dom'
import { FilePlus2, MapPin } from 'lucide-react'

export default function HomePage() {
  return (
    <main className="page home-page">
      <header className="home-hero">
        <h1>ClaimDesk</h1>
        <p className="tagline">
          Had an accident, theft, flood or broken glass? File your claim in minutes and track
          every step — no phone calls, no guessing.
        </p>
      </header>

      <div className="home-actions">
        <Link to="/claims/new" className="home-card">
          <FilePlus2 size={28} strokeWidth={1.8} aria-hidden="true" />
          <h2>File a claim</h2>
          <p>Five short steps. We'll tell you exactly what we need from you.</p>
        </Link>
        <Link to="/track" className="home-card">
          <MapPin size={28} strokeWidth={1.8} aria-hidden="true" />
          <h2>Track a claim</h2>
          <p>See where your claim is, what's next, and what we still need.</p>
        </Link>
      </div>
    </main>
  )
}
