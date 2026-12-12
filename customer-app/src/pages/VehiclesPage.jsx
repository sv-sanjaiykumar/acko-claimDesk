// My Vehicles: the signed-in customer's policies as vehicle cards, plus an
// "Add vehicle" flow that issues a new policy for another car.

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Car, ShieldCheck, ShieldAlert, BadgeCheck, Plus, X, Loader2, CircleAlert,
} from 'lucide-react'
import { EmptyState, Spinner, ErrorNote } from '../components/ui'
import { addVehicle, listPolicies } from '../services/policyService'
import { useDemoIdentity } from '../context/DemoUserContext'
import { formatDate, formatINR } from '../utils/format'

const POLICY_KEY = 'claimdesk:policy_no'

const EMPTY_FORM = {
  reg_no: '',
  make_model: '',
  city: '',
  idv_inr: '',
  zero_dep_addon: false,
}

export default function VehiclesPage() {
  const { user } = useDemoIdentity()
  const [policies, setPolicies] = useState([])
  const [myPolicy, setMyPolicy] = useState(() => localStorage.getItem(POLICY_KEY))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Add-vehicle form state
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const load = useCallback(() => {
    // Only the signed-in customer's vehicles.
    return listPolicies({ userId: user?.user_id })
      .then((data) => setPolicies(data.policies))
      .catch(() => setError('Could not load vehicles. Is the backend running?'))
      .finally(() => setLoading(false))
  }, [user?.user_id])

  useEffect(() => {
    setError('')
    setLoading(true)
    load()
  }, [load])

  function setAsMine(policyNo) {
    localStorage.setItem(POLICY_KEY, policyNo)
    setMyPolicy(policyNo)
  }

  function patchForm(patch) {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  async function handleAddVehicle(event) {
    event.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      const created = await addVehicle({
        reg_no: form.reg_no.trim(),
        make_model: form.make_model.trim(),
        city: form.city.trim() || null,
        idv_inr: Number(form.idv_inr),
        zero_dep_addon: form.zero_dep_addon,
      })
      setShowForm(false)
      setForm(EMPTY_FORM)
      await load()
      // A new vehicle becomes the context for dashboard/filing.
      setAsMine(created.policy_no)
    } catch (err) {
      setFormError(err.message.replace(/^API error /, ''))
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="page">
      <div className="page-head">
        <h1>My vehicles</h1>
        <button className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>
          {showForm ? <><X size={15} strokeWidth={2} /> Cancel</>
            : <><Plus size={15} strokeWidth={2} /> Add vehicle</>}
        </button>
      </div>
      <p className="hint">
        All cars insured under your account. You can file a claim on any of them.
      </p>

      {showForm && (
        <section className="card add-vehicle-card">
          <h2>Add a vehicle</h2>
          <p className="hint">
            We&apos;ll issue a one-year own-damage policy for the car — it then appears
            here and on My policies, ready to file claims against.
          </p>
          {formError && (
            <div className="banner banner-error">
              <CircleAlert size={18} strokeWidth={2} aria-hidden="true" />
              <p>{formError}</p>
            </div>
          )}
          <form className="form-grid" onSubmit={handleAddVehicle}>
            <div className="field-row">
              <label>
                Registration number
                <input
                  type="text"
                  placeholder="KA-05-XY-1234"
                  required
                  minLength={4}
                  maxLength={20}
                  value={form.reg_no}
                  onChange={(e) => patchForm({ reg_no: e.target.value })}
                />
              </label>
              <label>
                Make &amp; model
                <input
                  type="text"
                  placeholder="Honda City ZX"
                  required
                  minLength={2}
                  value={form.make_model}
                  onChange={(e) => patchForm({ make_model: e.target.value })}
                />
              </label>
            </div>
            <div className="field-row">
              <label>
                City
                <input
                  type="text"
                  placeholder="Bengaluru"
                  value={form.city}
                  onChange={(e) => patchForm({ city: e.target.value })}
                />
              </label>
              <label>
                IDV (₹)
                <input
                  type="number"
                  placeholder="650000"
                  required
                  min={10000}
                  max={50000000}
                  step={1000}
                  value={form.idv_inr}
                  onChange={(e) => patchForm({ idv_inr: e.target.value })}
                />
              </label>
            </div>
            <label className="check-field">
              <input
                type="checkbox"
                checked={form.zero_dep_addon}
                onChange={(e) => patchForm({ zero_dep_addon: e.target.checked })}
              />
              Zero depreciation add-on (2 claims/year)
            </label>
            <button className="btn btn-primary" disabled={saving}>
              {saving && <Loader2 size={15} className="spin" aria-hidden="true" />}
              Issue policy &amp; add vehicle
            </button>
          </form>
        </section>
      )}

      <ErrorNote>{error}</ErrorNote>
      {loading && <Spinner />}

      {!loading && policies.length === 0 && !showForm && (
        <EmptyState icon={Car} title="No vehicles yet">
          <p>Add your first car to start insuring it with ClaimDesk.</p>
        </EmptyState>
      )}

      {!loading && (
        <div className="vehicle-grid">
          {policies.map((policy) => {
            const isExpired = new Date(policy.end_date) < new Date()
            const isMine = myPolicy === policy.policy_no
            return (
              <section key={policy.policy_no} className={'card vehicle-card' + (isMine ? ' mine' : '')}>
                <div className="vehicle-head">
                  <Car size={22} strokeWidth={2} aria-hidden="true" />
                  <div>
                    <h2>{policy.make_model}</h2>
                    <p className="hint">{policy.reg_no} · {policy.city ?? '—'}</p>
                  </div>
                  {isMine && <span className="badge badge-info">My policy</span>}
                </div>

                <dl className="detail-list compact">
                  <div><dt>Policy</dt><dd>{policy.policy_no}</dd></div>
                  <div><dt>Cover until</dt><dd>{formatDate(policy.end_date)}</dd></div>
                  <div><dt>IDV</dt><dd>{formatINR(policy.idv_inr)}</dd></div>
                  <div><dt>Add-ons</dt><dd>{policy.zero_dep_addon ? 'Zero depreciation' : '—'}</dd></div>
                </dl>

                <p className={'ins-status ' + (isExpired ? 'expired' : 'active')}>
                  {isExpired
                    ? <><ShieldAlert size={15} aria-hidden="true" /> Expired</>
                    : <><ShieldCheck size={15} aria-hidden="true" /> Insured</>}
                </p>

                <div className="button-row">
                  <Link to="/policies" className="btn btn-ghost">View policy</Link>
                  {!isMine && (
                    <button className="btn btn-secondary" onClick={() => setAsMine(policy.policy_no)}>
                      <BadgeCheck size={16} strokeWidth={2} /> This is my policy
                    </button>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </main>
  )
}
