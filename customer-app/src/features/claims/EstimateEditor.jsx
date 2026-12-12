// Add repair estimate lines AFTER filing. Reuses the same part-type taxonomy
// as the filing wizard; saves through POST /api/claims/{id}/estimate.

import { useState } from 'react'
import { Plus, Trash2, Loader2 } from 'lucide-react'
import { addEstimateLines } from '../../services/claimService'

const PART_TYPES = ['plastic', 'rubber', 'fibreglass', 'glass', 'paint', 'labour', 'metal']

export default function EstimateEditor({ claimId, onSaved, onCancel }) {
  const [lines, setLines] = useState([{ item: '', part_type: 'plastic', amount_inr: '' }])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function updateLine(index, patch) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)))
  }

  function removeLine(index) {
    setLines((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSave(event) {
    event.preventDefault()
    const valid = lines
      .map((line) => ({
        item: line.item.trim(),
        part_type: line.part_type,
        amount_inr: Number(line.amount_inr),
      }))
      .filter((line) => line.item && Number.isFinite(line.amount_inr) && line.amount_inr >= 0)

    if (valid.length === 0) {
      setError('Add at least one item with a name and amount.')
      return
    }

    setSaving(true)
    setError('')
    try {
      const updated = await addEstimateLines(claimId, valid)
      onSaved(updated)
    } catch (err) {
      setError(err.message.includes('422')
        ? 'Those details were not accepted — check the amounts and try again.'
        : `Could not save: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="estimate-editor" onSubmit={handleSave}>
      {lines.map((line, index) => (
        <div key={index} className="estimate-editor-row">
          <label>
            Part / work
            <input
              value={line.item}
              onChange={(e) => updateLine(index, { item: e.target.value })}
              placeholder="e.g. Front bumper"
              required
            />
          </label>
          <label>
            Material
            <select
              value={line.part_type}
              onChange={(e) => updateLine(index, { part_type: e.target.value })}
            >
              {PART_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label>
            Amount (₹)
            <input
              type="number"
              min="0"
              value={line.amount_inr}
              onChange={(e) => updateLine(index, { amount_inr: e.target.value })}
              placeholder="4500"
              required
            />
          </label>
          <button
            type="button"
            className="icon-btn"
            onClick={() => removeLine(index)}
            disabled={lines.length === 1}
            aria-label={`Remove line ${index + 1}`}
          >
            <Trash2 size={16} strokeWidth={2} />
          </button>
        </div>
      ))}

      <button
        type="button"
        className="btn btn-ghost btn-small"
        onClick={() => setLines([...lines, { item: '', part_type: 'plastic', amount_inr: '' }])}
      >
        <Plus size={14} strokeWidth={2} /> Add another item
      </button>

      {error && <p className="error-note">{error}</p>}

      <div className="button-row">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving && <Loader2 size={15} className="spin" aria-hidden="true" />}
          Save estimate
        </button>
      </div>
    </form>
  )
}
