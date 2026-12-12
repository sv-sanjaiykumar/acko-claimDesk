// Step 5 — repair estimate lines, then review and submit.

import { useState } from 'react'

const PART_TYPES = ['plastic', 'rubber', 'fibreglass', 'glass', 'paint', 'labour', 'metal']

export default function EstimateStep({ form, patchForm, onBack, submitting, submitError, onSubmit }) {
  const [lines, setLines] = useState(form.estimateLines)

  function addLine() {
    setLines([...lines, { item: '', part_type: 'plastic', amount_inr: '' }])
  }

  function updateLine(index, patch) {
    setLines(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)))
  }

  function removeLine(index) {
    setLines(lines.filter((_, i) => i !== index))
  }

  function handleSubmit() {
    const cleaned = lines
      .filter((line) => line.item.trim() && Number(line.amount_inr) > 0)
      .map((line) => ({
        item: line.item.trim(),
        part_type: line.part_type,
        amount_inr: Math.round(Number(line.amount_inr)),
      }))
    patchForm({ estimateLines: cleaned })
    onSubmit()
  }

  const total = lines.reduce((sum, line) => sum + (Number(line.amount_inr) || 0), 0)
  const garage = form.garageId

  return (
    <section className="card">
      <h2>Repair estimate</h2>
      <p className="hint">
        Add the damaged parts and their repair cost. If you don't know yet, your garage can add
        these later — you can also skip this step.
      </p>

      {lines.map((line, index) => (
        <div key={index} className="estimate-row">
          <input
            placeholder="Part (e.g. Rear bumper)"
            value={line.item}
            onChange={(e) => updateLine(index, { item: e.target.value })}
          />
          <select
            value={line.part_type}
            onChange={(e) => updateLine(index, { part_type: e.target.value })}
          >
            {PART_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
          <input
            type="number"
            min="0"
            placeholder="₹ Cost"
            value={line.amount_inr}
            onChange={(e) => updateLine(index, { amount_inr: e.target.value })}
          />
          <button className="btn btn-small btn-ghost" onClick={() => removeLine(index)} aria-label="Remove line">
            ✕
          </button>
        </div>
      ))}

      <button className="btn btn-secondary" onClick={addLine}>+ Add part</button>

      {total > 0 && (
        <p className="estimate-total">
          Estimated repair total: <strong>₹{total.toLocaleString('en-IN')}</strong>
        </p>
      )}

      <div className="review-box">
        <h3>Before you submit</h3>
        <ul>
          <li><strong>{form.policy.make_model}</strong> · {form.policy.reg_no} · Policy {form.policy.policy_no}</li>
          <li>{form.claimType.charAt(0).toUpperCase() + form.claimType.slice(1)} claim on {form.incidentDate}</li>
          <li>Garage: {garage}</li>
          <li>{form.photos.length} photo{form.photos.length === 1 ? '' : 's'} attached</li>
          <li>{form.documents.length} other document{form.documents.length === 1 ? '' : 's'} ticked</li>
        </ul>
      </div>

      {submitError && <p className="error-note">{submitError}</p>}

      <div className="button-row">
        <button className="btn btn-ghost" onClick={onBack} disabled={submitting}>Back</button>
        <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
          {submitting ? 'Filing your claim…' : 'Submit claim'}
        </button>
      </div>
    </section>
  )
}
