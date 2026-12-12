// Automation Assessment: triage rules, risk indicators, payout breakdown and
// the decision audit trail for one claim. Ops-only data — loaded lazily when
// the claim workspace's Automation tab opens.

import { useEffect, useState } from 'react'
import { Zap, CircleAlert, Loader2, CheckCircle2, XCircle } from 'lucide-react'
import { Spinner, EmptyState } from './ui'
import {
  getTriageResult, getPayout, getDecisionHistory, confirmFastTrack,
} from '../services/automationService'
import { formatDateTime, formatINR } from '../utils/format'

export default function AutomationAssessment({ claim, onActionDone }) {
  const [triage, setTriage] = useState(null)
  const [payout, setPayout] = useState(null)
  const [decisions, setDecisions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    setLoading(true)
    Promise.all([
      getTriageResult(claim.claim_id).catch(() => null),
      getPayout(claim.claim_id).catch(() => null),
      getDecisionHistory(claim.claim_id).catch(() => null),
    ])
      .then(([t, p, d]) => {
        setTriage(t)
        setPayout(p?.estimated_payout !== undefined ? p : null)
        setDecisions(d?.decisions ?? [])
        if (!t && !p && !d) setError('No automation data for this claim yet.')
      })
      .catch(() => setError('Could not load automation data.'))
      .finally(() => setLoading(false))
  }, [claim.claim_id, claim.version])

  async function handleFastTrack() {
    setBusy(true)
    setNote('')
    try {
      const result = await confirmFastTrack(claim.claim_id, claim.version)
      setNote(`Fast-track authorized — claim is now ${result.status}.`)
      onActionDone?.()
    } catch (err) {
      setNote(err.message.replace(/^API error /, ''))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <Spinner />
  if (error) return <p className="error-note">{error}</p>

  const failedChecks = (triage?.checks ?? []).filter((c) => !c.passed)
  const passedChecks = (triage?.checks ?? []).filter((c) => c.passed)
  const canFastTrack = !['approved', 'fast_track_approved', 'settled', 'rejected']
    .includes(claim.status)

  return (
    <div className="stack">
      {note && <div className="banner"><p>{note}</p></div>}

      {triage && (
        <div className="panel">
          <div className="panel-head">
            <h2>Triage assessment</h2>
            <span className={`badge ${triage.triage_category === 'FAST_TRACK_CANDIDATE' ? 'badge-success' : 'badge-warn'}`}>
              {triage.triage_category.replace(/_/g, ' ')}
            </span>
          </div>
          <p className="event-meta">
            Ruleset v{triage.ruleset_version} · evaluated {formatDateTime(triage.evaluated_at)}
          </p>

          {(triage.risk_indicators ?? []).length > 0 && (
            <div className="risk-box">
              <p className="risk-title"><CircleAlert size={15} aria-hidden="true" /> Risk indicators (indicators — not proof of fraud)</p>
              <ul>
                {triage.risk_indicators.map((r, i) => (
                  <li key={i}>
                    <strong>{r.indicator.replace(/_/g, ' ')}</strong> ({r.severity}) — {r.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rules-columns">
            <div>
              <h3>Passed rules ({passedChecks.length})</h3>
              <ul className="rule-list">
                {passedChecks.map((c) => (
                  <li key={c.rule_id}><CheckCircle2 size={13} aria-hidden="true" /> {c.rule_id}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Failed rules ({failedChecks.length})</h3>
              {failedChecks.length === 0 ? <p className="event-meta">None — all mandatory rules pass.</p> : (
                <ul className="rule-list failed">
                  {failedChecks.map((c) => (
                    <li key={c.rule_id} title={c.message}>
                      <XCircle size={13} aria-hidden="true" /> {c.rule_id}: {c.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {payout && (
        <div className="panel">
          <div className="panel-head">
            <h2>Payout estimate</h2>
            <span className="badge badge-muted">v{payout.calculation_version}</span>
          </div>
          <dl className="payout-grid">
            <div><dt>Repair estimate</dt><dd>{formatINR(payout.repair_estimate ?? 0)}</dd></div>
            <div><dt>Coverage limit</dt><dd>{payout.coverage_limit != null ? formatINR(payout.coverage_limit) : '—'}</dd></div>
            <div><dt>Deductible</dt><dd>{payout.deductible != null ? formatINR(payout.deductible) : '—'}</dd></div>
            <div><dt>Depreciation</dt><dd>{payout.depreciation != null ? formatINR(payout.depreciation) : '—'}</dd></div>
            <div className="payout-total"><dt>Estimated payout</dt>
              <dd>{payout.estimated_payout != null ? formatINR(payout.estimated_payout) : 'manual review'}</dd></div>
          </dl>
          {payout.requires_manual_review && (
            <p className="error-note">A policy term was missing or unusual — an authorized review is required before payout.</p>
          )}
          {(payout.calculation_breakdown ?? []).length > 0 && (
            <details>
              <summary className="event-meta">Calculation breakdown</summary>
              <ol className="breakdown-list">
                {payout.calculation_breakdown.map((line, i) => (
                  <li key={i}>
                    <strong>{line.step.replace(/_/g, ' ')}</strong>
                    {line.amount != null && ` ${line.amount.startsWith('-') ? '−₹' : '₹'}${line.amount.replace('-', '')}`}
                    {' — '}{line.explanation}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}

      {canFastTrack && (
        <div className="panel panel-tight">
          <button className="btn btn-primary" onClick={handleFastTrack} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <Zap size={14} strokeWidth={2} />}
            Authorize fast-track
          </button>
          <span className="event-meta" style={{ marginLeft: '0.6rem' }}>
            Runs every mandatory rule again before authorizing.
          </span>
        </div>
      )}

      <div className="panel">
        <h2>Decision audit trail</h2>
        {decisions.length === 0 ? (
          <EmptyState icon={Zap} title="No decisions yet">
            <p>Automated and authorized decisions will appear here.</p>
          </EmptyState>
        ) : (
          <ul className="decision-list">
            {decisions.map((d) => (
              <li key={d.id}>
                <p className="doc-title">
                  {d.decision_type.replace(/_/g, ' ')} · {d.decision_status}
                  {' '}· source: {d.decision_source}
                  {d.authorized_by != null && ` (user #${d.authorized_by})`}
                </p>
                <p className="event-meta">
                  {d.reason} — v{d.ruleset_version} at {formatDateTime(d.created_at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
