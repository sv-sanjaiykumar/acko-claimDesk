// Step 2 — what happened: claim type, incident date, description, declarations.

import { CarFront, ShieldAlert, CloudRain, AppWindow } from 'lucide-react'

const CLAIM_TYPES = [
  { value: 'accident', label: 'Accident', icon: CarFront, hint: 'Collision or impact damage' },
  { value: 'theft', label: 'Theft', icon: ShieldAlert, hint: 'Vehicle stolen' },
  { value: 'flood', label: 'Flood', icon: CloudRain, hint: 'Water damage' },
  { value: 'glass', label: 'Glass', icon: AppWindow, hint: 'Broken windscreen or windows' },
]

export default function IncidentStep({ form, patchForm, onBack, onNext }) {
  const canContinue = form.incidentDate && form.description.trim().length > 0

  function setDeclaration(key, value) {
    patchForm({ declarations: { ...form.declarations, [key]: value } })
  }

  return (
    <section className="card">
      <h2>What happened?</h2>

      <fieldset className="type-cards">
        <legend>Claim type</legend>
        {CLAIM_TYPES.map((type) => (
          <label
            key={type.value}
            className={'type-card' + (form.claimType === type.value ? ' selected' : '')}
          >
            <input
              type="radio"
              name="claimType"
              value={type.value}
              checked={form.claimType === type.value}
              onChange={() => patchForm({ claimType: type.value })}
            />
            <span className="type-icon" aria-hidden="true"><type.icon size={22} strokeWidth={1.8} /></span>
            <span className="type-label">{type.label}</span>
            <span className="type-hint">{type.hint}</span>
          </label>
        ))}
      </fieldset>

      <label>
        Date of incident
        <input
          type="date"
          value={form.incidentDate}
          max={new Date().toISOString().slice(0, 10)}
          onChange={(e) => patchForm({ incidentDate: e.target.value })}
          required
        />
      </label>

      <label>
        Tell us what happened
        <textarea
          rows={4}
          value={form.description}
          onChange={(e) => patchForm({ description: e.target.value })}
          placeholder="A few honest sentences are perfect — where it happened, what got damaged."
          required
        />
      </label>

      <fieldset className="declarations">
        <legend>A few declarations (required by your policy)</legend>
        <label className="check">
          <input
            type="checkbox"
            checked={form.declarations.driver_had_valid_licence}
            onChange={(e) => setDeclaration('driver_had_valid_licence', e.target.checked)}
          />
          The driver had a valid driving licence
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.declarations.alcohol_involved}
            onChange={(e) => setDeclaration('alcohol_involved', e.target.checked)}
          />
          Alcohol or drugs were involved
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.declarations.commercial_use}
            onChange={(e) => setDeclaration('commercial_use', e.target.checked)}
          />
          The car was being used commercially (e.g. as a taxi)
        </label>
      </fieldset>

      <div className="button-row">
        <button className="btn btn-ghost" onClick={onBack}>Back</button>
        <button className="btn btn-primary" onClick={onNext} disabled={!canContinue}>
          Continue
        </button>
      </div>
    </section>
  )
}
