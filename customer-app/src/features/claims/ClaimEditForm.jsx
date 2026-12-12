// Editable claim form: description, garage and declarations.
// "Apply changes" persists through PATCH /api/claims/{id} and the parent
// reloads the claim so the timeline shows the edit.

import { useEffect, useState } from 'react'
import { listGarages } from '../../services/garageService'
import { updateClaim } from '../../services/claimService'

const CAUSES = ['collision', 'fire', 'theft', 'flood', 'falling_object', 'vandalism', 'other']

export default function ClaimEditForm({ claim, onSaved, onCancel }) {
  const [description, setDescription] = useState(claim.description)
  const [garageId, setGarageId] = useState(claim.garage_id)
  const [declarations, setDeclarations] = useState({
    driver_had_valid_licence: claim.driver_had_valid_licence,
    alcohol_involved: claim.alcohol_involved,
    commercial_use: claim.commercial_use,
    cause: claim.cause ?? 'collision',
  })
  const [garages, setGarages] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    listGarages()
      .then((data) => { if (!cancelled) setGarages(data.garages) })
      .catch(() => { if (!cancelled) setGarages([]) })
    return () => { cancelled = true }
  }, [])

  function setDeclaration(key, value) {
    setDeclarations((prev) => ({ ...prev, [key]: value }))
  }

  async function handleApply(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const updated = await updateClaim(claim.claim_id, {
        description: description.trim(),
        garage_id: garageId,
        declarations,
      })
      onSaved(updated)
    } catch (err) {
      setError(err.message.includes('404')
        ? 'That garage could not be found. Please pick another one.'
        : `Could not save changes: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="edit-form" onSubmit={handleApply}>
      <label>
        What happened
        <textarea
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />
      </label>

      <label>
        Repair garage
        <select value={garageId} onChange={(e) => setGarageId(e.target.value)}>
          {garages.map((g) => (
            <option key={g.garage_code} value={g.garage_code}>
              {g.name} ({g.city}) — {g.is_network ? 'cashless' : 'reimbursement'}
            </option>
          ))}
        </select>
      </label>

      <label>
        Cause of damage
        <select
          value={declarations.cause}
          onChange={(e) => setDeclaration('cause', e.target.value)}
        >
          {CAUSES.map((cause) => (
            <option key={cause} value={cause}>{cause.replaceAll('_', ' ')}</option>
          ))}
        </select>
      </label>

      <fieldset className="declarations">
        <legend>Declarations</legend>
        <label className="check">
          <input
            type="checkbox"
            checked={declarations.driver_had_valid_licence}
            onChange={(e) => setDeclaration('driver_had_valid_licence', e.target.checked)}
          />
          The driver had a valid driving licence
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={declarations.alcohol_involved}
            onChange={(e) => setDeclaration('alcohol_involved', e.target.checked)}
          />
          Alcohol or drugs were involved
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={declarations.commercial_use}
            onChange={(e) => setDeclaration('commercial_use', e.target.checked)}
          />
          The car was being used commercially (e.g. as a taxi)
        </label>
      </fieldset>

      {error && <p className="error-note">{error}</p>}

      <div className="button-row">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Apply changes'}
        </button>
      </div>
    </form>
  )
}
