// Step 3 — pick a repair garage. Network garages mean cashless repair.

import { useEffect, useState } from 'react'
import { listGarages } from '../../services/garageService'

export default function GarageStep({ form, patchForm, onBack, onNext }) {
  const [garages, setGarages] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cityFilter, setCityFilter] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    listGarages({ city: cityFilter || undefined })
      .then((data) => { if (!cancelled) setGarages(data.garages) })
      .catch(() => { if (!cancelled) setError('Could not load garages. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [cityFilter])

  const cities = [...new Set(garages.map((g) => g.city))].filter(Boolean).sort()

  return (
    <section className="card">
      <h2>Where will your car be repaired?</h2>
      <p className="hint">
        Network garages are cashless — you don't pay upfront. Other garages mean you pay first
        and we reimburse you.
      </p>

      {cities.length > 0 && (
        <label>
          Filter by city
          <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)}>
            <option value="">All cities</option>
            {cities.map((city) => <option key={city} value={city}>{city}</option>)}
          </select>
        </label>
      )}

      {loading && <p className="hint">Loading garages…</p>}
      {error && <p className="error-note">{error}</p>}

      <div className="garage-list">
        {garages.map((garage) => (
          <label
            key={garage.garage_code}
            className={'garage-item' + (form.garageId === garage.garage_code ? ' selected' : '')}
          >
            <input
              type="radio"
              name="garage"
              value={garage.garage_code}
              checked={form.garageId === garage.garage_code}
              onChange={() => patchForm({ garageId: garage.garage_code })}
            />
            <div>
              <p className="garage-name">{garage.name}</p>
              <p className="hint">{garage.city}</p>
            </div>
            <span className={'badge ' + (garage.is_network ? 'badge-success' : 'badge-muted')}>
              {garage.is_network ? 'Cashless' : 'Reimbursement'}
            </span>
          </label>
        ))}
      </div>

      <div className="button-row">
        <button className="btn btn-ghost" onClick={onBack}>Back</button>
        <button className="btn btn-primary" onClick={onNext} disabled={!form.garageId}>
          Continue
        </button>
      </div>
    </section>
  )
}
