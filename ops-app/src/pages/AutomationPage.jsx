// Automation Dashboard: KPIs, fast-track queue with confirm action, and the
// active ruleset. The deterministic engine auto-approves straightforward
// claims; this queue is where recommendations (ops-confirmation mode) land.

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Zap, Gauge, CheckCircle2, AlertTriangle,
  RefreshCw, ChevronRight,
} from 'lucide-react'
import { KpiCard, Spinner, EmptyState } from '../components/ui'
import {
  getAutomationDashboard, confirmFastTrack, getFastTrackQueue,
  getAutomationRules,
} from '../services/automationService'
import { formatINR } from '../utils/format'

export default function AutomationPage() {
  const [kpis, setKpis] = useState(null)
  const [queue, setQueue] = useState([])
  const [rules, setRules] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyClaim, setBusyClaim] = useState('')
  const [actionNote, setActionNote] = useState('')

  const load = useCallback(() => {
    return Promise.all([
      getAutomationDashboard(), getFastTrackQueue(), getAutomationRules(),
    ])
      .then(([dash, q, r]) => {
        setKpis(dash)
        setQueue(q.claims)
        setRules(r)
      })
      .catch(() => setError('Could not load automation data. Is the backend running?'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    setError('')
    setLoading(true)
    load()
  }, [load])

  async function handleConfirm(claim) {
    setBusyClaim(claim.claim_id)
    setActionNote('')
    try {
      const result = await confirmFastTrack(claim.claim_id, null)
      setActionNote(`Claim ${result.claim_id} fast-track approved — status ${result.status}`)
      await load()
    } catch (err) {
      setActionNote(err.message.replace(/^API error /, ''))
    } finally {
      setBusyClaim('')
    }
  }

  if (loading) return <main className="page"><Spinner /></main>

  return (
    <main className="page">
      <div className="page-head">
        <h1>Automation</h1>
        <button className="btn btn-ghost" onClick={() => { setLoading(true); load() }}>
          <RefreshCw size={15} strokeWidth={2} /> Refresh
        </button>
      </div>
      <p className="hint">
        Deterministic ruleset v{rules?.ruleset_version} — every decision is
        rule-driven, explainable and audited. Straightforward claims are
        fast-tracked automatically; everything else routes to a human.
      </p>

      {error && <p className="error-note">{error}</p>}

      {kpis && (
        <div className="kpi-grid">
          <KpiCard icon={Gauge} label="Claims evaluated" value={kpis.total_evaluated} />
          <KpiCard icon={Zap} label="Fast-tracked" value={kpis.fast_tracked} tone="good" />
          <KpiCard icon={CheckCircle2} label="Auto-approved" value={kpis.auto_approved} tone="good" />
          <KpiCard icon={AlertTriangle} label="SLA breached" value={kpis.sla.breached ?? 0}
                   tone={(kpis.sla.breached ?? 0) > 0 ? 'bad' : ''} />
        </div>
      )}

      {kpis && (
        <section className="card">
          <h2>Triage routing</h2>
          <div className="chip-row">
            {Object.entries(kpis.by_triage_category).map(([cat, count]) => (
              <span key={cat} className="chip">
                {cat.replace(/_/g, ' ').toLowerCase()} · {count}
              </span>
            ))}
            {Object.keys(kpis.by_triage_category).length === 0 && (
              <span className="hint">No evaluations recorded yet.</span>
            )}
          </div>
        </section>
      )}

      {actionNote && (
        <div className="banner"><p>{actionNote}</p></div>
      )}

      <section className="card">
        <h2>Fast-track queue</h2>
        <p className="hint">
          Claims the engine recommends for expedited approval. Confirming runs
          the same mandatory rule checks again — nothing is skipped.
        </p>
        {queue.length === 0 ? (
          <EmptyState icon={Zap} title="Queue is clear">
            <p>No claims are waiting for fast-track confirmation.</p>
          </EmptyState>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Claim</th><th>Customer</th><th>Vehicle</th>
                <th>Estimate</th><th>Reasons</th><th></th>
              </tr>
            </thead>
            <tbody>
              {queue.map((item) => (
                <tr key={item.claim_id}>
                  <td>
                    <Link to={`/claims/${item.claim_id}`} className="claim-link">
                      {item.claim_id} <ChevronRight size={13} aria-hidden="true" />
                    </Link>
                  </td>
                  <td>{item.customer ?? '—'}</td>
                  <td>{item.vehicle}</td>
                  <td>{formatINR(item.estimate_inr)}</td>
                  <td className="reasons-cell">
                    {(item.reasons || []).slice(0, 2).join('; ') || '—'}
                  </td>
                  <td>
                    <button
                      className="btn btn-primary"
                      disabled={busyClaim === item.claim_id}
                      onClick={() => handleConfirm(item)}
                    >
                      <Zap size={14} strokeWidth={2} /> Confirm fast-track
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {rules && (
        <section className="card">
          <h2>Active rules</h2>
          <div className="rules-grid">
            <div>
              <h3>Fast-track</h3>
              <ul className="hint">
                <li>Claim types: {rules.fast_track.eligible_claim_types.join(', ')}</li>
                <li>Max estimate: {formatINR(rules.fast_track.max_estimate_inr)}</li>
                <li>Auto-approval: {rules.fast_track.auto_approval.enabled ? 'on' : 'off'}
                  {' '}(hard limit {formatINR(rules.fast_track.auto_approval.hard_limit_inr)})</li>
                <li>Mandatory rules: {rules.fast_track.mandatory_rules.length}</li>
              </ul>
            </div>
            <div>
              <h3>SLA targets</h3>
              <ul className="hint">
                {Object.entries(rules.sla.default_targets_hours).map(([stage, hours]) => (
                  <li key={stage}>{stage.replace(/_/g, ' ')}: {hours}h</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Payout</h3>
              <ul className="hint">
                {Object.entries(rules.payout.deductible_inr).map(([type, amt]) => (
                  <li key={type}>{type} deductible: {formatINR(amt)}</li>
                ))}
                <li>Calculation version: v{rules.payout.calculation_version}</li>
              </ul>
            </div>
          </div>
        </section>
      )}
    </main>
  )
}
