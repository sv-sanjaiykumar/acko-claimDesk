// Step 1 — identify the policy by number + vehicle registration.

import { useState } from 'react'
import { lookupPolicy } from '../../services/policyService'

export default function PolicyStep({ form, patchForm, onNext }) {
  const [policyNo, setPolicyNo] = useState(form.policy?.policy_no ?? '')
  const [regNo, setRegNo] = useState(form.policy?.reg_no ?? '')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')

  async function handleVerify(event) {
    event.preventDefault()
    setChecking(true)
    setError('')
    try {
      const policy = await lookupPolicy(policyNo.trim(), regNo.trim())
      patchForm({ policy })
    } catch (err) {
      setError(
        err.message.includes('422')
          ? 'That registration number does not match this policy. Please check and try again.'
          : 'We could not find a policy with those details. Please check both fields.',
      )
    } finally {
      setChecking(false)
    }
  }

  return (
    <section className="card">
      <h2>Which car is this about?</h2>
      <p className="hint">Enter your policy number and your car's registration number.</p>

      {!form.policy ? (
        <form onSubmit={handleVerify} className="form-grid">
          <label>
            Policy number
            <input
              value={policyNo}
              onChange={(e) => setPolicyNo(e.target.value)}
              placeholder="e.g. MP-1001"
              required
            />
          </label>
          <label>
            Vehicle registration
            <input
              value={regNo}
              onChange={(e) => setRegNo(e.target.value)}
              placeholder="e.g. KA-01-AB-1234"
              required
            />
          </label>
          {error && <p className="error-note">{error}</p>}
          <button className="btn btn-primary" disabled={checking}>
            {checking ? 'Checking…' : 'Find my policy'}
          </button>
        </form>
      ) : (
        <div>
          <div className="policy-confirmed">
            <p className="policy-hello">
              Hi {form.policy.holder_first_name} — we found your policy.
            </p>
            <p>
              <strong>{form.policy.make_model}</strong> · {form.policy.reg_no}
            </p>
            <p className="hint">
              Cover: {form.policy.start_date} to {form.policy.end_date}
              {form.policy.zero_dep_addon ? ' · Zero-dep add-on' : ''}
            </p>
          </div>
          <div className="button-row">
            <button
              className="btn btn-ghost"
              onClick={() => {
                patchForm({ policy: null })
                setPolicyNo('')
                setRegNo('')
              }}
            >
              This isn't my car
            </button>
            <button className="btn btn-primary" onClick={onNext}>
              Continue
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
