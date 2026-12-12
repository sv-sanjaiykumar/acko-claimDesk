// Customer app home: two clear paths — file a claim, or track one.

import { Link } from 'react-router-dom'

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
        <Link to="/file" className="home-card">
          <span className="home-card-icon" aria-hidden="true">📝</span>
          <h2>File a claim</h2>
          <p>Five short steps. We'll tell you exactly what we need from you.</p>
        </Link>
        <Link to="/track" className="home-card">
          <span className="home-card-icon" aria-hidden="true">📍</span>
          <h2>Track a claim</h2>
          <p>See where your claim is, what's next, and what we still need.</p>
        </Link>
      </div>
    </main>
  )
}
