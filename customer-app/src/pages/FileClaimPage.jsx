// Claim filing wizard: 5 steps, one screen at a time.
// Step state lives here; each step is a small presentational component in
// features/claims/. On submit the payload matches the backend ClaimCreate.

import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Stepper from '../components/Stepper'
import PolicyStep from '../features/claims/PolicyStep'
import IncidentStep from '../features/claims/IncidentStep'
import GarageStep from '../features/claims/GarageStep'
import DocumentsStep from '../features/claims/DocumentsStep'
import EstimateStep from '../features/claims/EstimateStep'
import { createClaim } from '../services/claimService'
import { listPolicies } from '../services/policyService'

const STEPS_ALL = [
  { key: 'policy', label: 'Your policy' },
  { key: 'incident', label: 'What happened' },
  { key: 'garage', label: 'Garage' },
  { key: 'documents', label: 'Documents' },
  { key: 'estimate', label: 'Estimate' },
]

// A theft has no repair, so no garage choice is needed — the step is removed
// from the wizard entirely when the customer selects theft.
const stepKeysFor = (claimType) =>
  STEPS_ALL.filter((s) => s.key !== 'garage' || claimType !== 'theft')

const EMPTY_FORM = {
  policy: null, // {policy_no, reg_no, holder_first_name, make_model, ...}
  claimType: 'accident',
  incidentDate: '',
  description: '',
  declarations: {
    driver_had_valid_licence: true,
    alcohol_involved: false,
    commercial_use: false,
    cause: 'collision',
  },
  garageId: '',
  documents: [], // ["RC", "DRIVING_LICENCE", ...] the customer already has
  photos: [], // File objects
  estimateLines: [], // {item, part_type, amount_inr}
}

export default function FileClaimPage() {
  const [step, setStep] = useState(0)
  const [form, setForm] = useState(EMPTY_FORM)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [filed, setFiled] = useState(null) // response from the API
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // "File another claim on this policy" links here with ?policy_no= — the
  // policy is resolved once and the wizard starts at step 2 (What happened).
  const prefillDone = useRef(false)

  useEffect(() => {
    const policyNo = searchParams.get('policy_no')
    if (!policyNo || prefillDone.current) return
    prefillDone.current = true
    // One-shot GET; no cancellation flag — React StrictMode's simulated
    // unmount/remount would otherwise discard the result of the first run
    // while the ref guard blocks the second.
    listPolicies()
      .then(({ policies }) => {
        const match = policies.find((p) => p.policy_no === policyNo)
        if (match) {
          setForm((prev) => ({ ...prev, policy: match }))
          setStep(1) // skip "Your policy" — it's already identified
        }
      })
      .catch(() => { /* fall back to the normal lookup step */ })
  }, [searchParams])

  // Steps adapt to the claim type chosen in the incident step: theft skips
  // the garage. `step` is an index into that (dynamic) list, so next/back
  // always move to the actually-relevant step.
  const steps = stepKeysFor(form.claimType)
  const stepKey = steps[step]?.key

  const patchForm = (patch) => setForm((prev) => ({ ...prev, ...patch }))

  async function handleSubmit() {
    setSubmitting(true)
    setSubmitError('')
    try {
      const response = await createClaim({
        policy_no: form.policy.policy_no,
        // Theft has no repair: no garage is chosen (or sent).
        garage_id: form.claimType === 'theft' ? null : form.garageId,
        claim_type: form.claimType,
        incident_date: form.incidentDate,
        description: form.description,
        declarations: form.declarations,
        documents_submitted: form.documents,
        estimate: form.estimateLines,
      })
      // Remember context for dashboard/profile/notifications in this demo.
      localStorage.setItem('claimdesk:policy_no', form.policy.policy_no)
      localStorage.setItem('claimdesk:last_claim', response.claim_id)
      setFiled(response)
    } catch (error) {
      setSubmitError(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  // Success screen after filing.
  if (filed) {
    return (
      <main className="page">
        <div className="card success-card">
          <h1>Claim {filed.claim_id} filed</h1>
          <p>{filed.message}</p>
          {filed.missing_documents.length > 0 && (
            <p className="missing-note">
              Still needed from you:{' '}
              <strong>{filed.missing_documents.join(', ').replaceAll('_', ' ')}</strong>
            </p>
          )}
          <button className="btn btn-primary" onClick={() => navigate(`/claims/${filed.claim_id}`)}>
            Track your claim
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="page">
      <h1>File a claim</h1>
      <Stepper steps={steps.map((s) => s.label)} current={step} />

      {form.policy && step > 0 && (
        <p className="prefill-note hint">
          Claim on policy <strong>{form.policy.policy_no}</strong> · {form.policy.make_model} ({form.policy.reg_no}) — another claim on the same policy is fine, one per incident.
        </p>
      )}

      {stepKey === 'policy' && (
        <PolicyStep form={form} patchForm={patchForm} onNext={() => setStep(step + 1)} />
      )}
      {stepKey === 'incident' && (
        <IncidentStep
          form={form}
          patchForm={patchForm}
          onBack={() => setStep(step - 1)}
          onNext={() => setStep(step + 1)}
        />
      )}
      {stepKey === 'garage' && (
        <GarageStep
          form={form}
          patchForm={patchForm}
          onBack={() => setStep(step - 1)}
          onNext={() => setStep(step + 1)}
        />
      )}
      {stepKey === 'documents' && (
        <DocumentsStep
          form={form}
          patchForm={patchForm}
          onBack={() => setStep(step - 1)}
          onNext={() => setStep(step + 1)}
        />
      )}
      {stepKey === 'estimate' && (
        <EstimateStep
          form={form}
          patchForm={patchForm}
          onBack={() => setStep(step - 1)}
          submitting={submitting}
          submitError={submitError}
          onSubmit={handleSubmit}
        />
      )}
    </main>
  )
}
