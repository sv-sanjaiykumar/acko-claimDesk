// Claim details workspace: overview / documents / activity tabs, with the
// ops actions (status change, notes, document verification).

import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Eye, ShieldCheck, ShieldX, StickyNote, Loader2, FileQuestion } from 'lucide-react'
import { StatusBadge, Spinner, EmptyState, ModalWithAction } from '../components/ui'
import { useToasts } from '../components/Toasts'
import AutomationAssessment from '../components/AutomationAssessment'
import useClaimSocket from '../hooks/useClaimSocket'
import {
  getClaim, updateClaimStatus, addClaimNote, verifyDocument, fileAbsoluteUrl,
  requestDocument,
} from '../services/claimService'
import { formatDate, formatDateTime, formatINR } from '../utils/format'

const STATUS_OPTIONS = [
  { value: 'docs_pending', label: 'Docs pending' },
  { value: 'manual_review', label: 'Manual review' },
  { value: 'senior_review', label: 'Senior review' },
  { value: 'fast_track_approved', label: 'Fast-track approved' },
  { value: 'approved', label: 'Approved' },
  { value: 'settled', label: 'Settled' },
  { value: 'customer_confirmation_pending', label: 'Customer confirmation' },
  { value: 'reject_recommended', label: 'Reject recommended' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'auto_closed', label: 'Auto-closed' },
]

const DOC_LABELS = {
  rc: 'Registration certificate',
  driving_licence: 'Driving licence',
  repair_estimate: 'Repair estimate',
  photos: 'Damage photos',
  fir: 'FIR copy',
  both_keys: 'Both keys',
}

const VERIF_TONES = { uploaded: 'warn', pending_verification: 'warn', verified: 'success', rejected: 'danger' }

const REQUESTABLE_DOCS = ['rc', 'driving_licence', 'repair_estimate', 'photos', 'fir', 'both_keys']

export default function ClaimDetailPage() {
  const { claimId } = useParams()
  const [claim, setClaim] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('overview')

  // Ops action state
  const [newStatus, setNewStatus] = useState('')
  const [statusNote, setStatusNote] = useState('')
  const [savingStatus, setSavingStatus] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [actionError, setActionError] = useState('')
  const [docModal, setDocModal] = useState(null) // {doc, decision}
  const [remarks, setRemarks] = useState('')
  const [busyDoc, setBusyDoc] = useState(false)
  // Additional-document request (ops → customer)
  const [requestOpen, setRequestOpen] = useState(false)
  const [requestType, setRequestType] = useState('repair_estimate')
  const [requestReason, setRequestReason] = useState('')
  const [requesting, setRequesting] = useState(false)
  const pushToast = useToasts()

  // Live sync: customer uploads and edits arrive here without a refresh.
  const load = useCallback(() => {
    setLoading(true)
    getClaim(claimId)
      .then((data) => { setClaim(data); setNewStatus(data.status) })
      .catch(() => setError(`Could not load claim ${claimId}.`))
      .finally(() => setLoading(false))
  }, [claimId])

  useEffect(() => { load() }, [load])

  const silentRefresh = useCallback(() => {
    getClaim(claimId)
      .then((data) => setClaim(data))
      .catch(() => {})
  }, [claimId])

  useClaimSocket({
    claimId,
    viewer: 'ops',
    onEvent: (event) => {
      pushToast(event.message ?? 'Claim updated', 'info')
      silentRefresh()
    },
    onReconnected: silentRefresh,
  })

  async function handleStatusUpdate() {
    if (!newStatus || newStatus === claim.status) return
    setSavingStatus(true)
    setActionError('')
    try {
      const updated = await updateClaimStatus(claim.claim_id, newStatus, statusNote,
                                              claim.version)
      setClaim((prev) => ({ ...prev, ...updated }))
      setStatusNote('')
      pushToast(`Status updated to ${newStatus.replaceAll('_', ' ')}.`, 'success')
    } catch (err) {
      setActionError(err.message.includes('409')
        ? 'Someone else updated this claim while you were editing. The page has the latest data — review and retry.'
        : `Status update failed: ${err.message}`)
      if (err.message.includes('409')) silentRefresh()
    } finally {
      setSavingStatus(false)
    }
  }

  async function handleRequestDocument() {
    if (!requestReason.trim()) return
    setRequesting(true)
    setActionError('')
    try {
      await requestDocument(claim.claim_id, requestType, requestReason.trim())
      setRequestOpen(false)
      setRequestReason('')
      pushToast('Document requested — the customer has been notified.', 'success')
      silentRefresh()
    } catch (err) {
      setActionError(`Request failed: ${err.message}`)
      setRequestOpen(false)
    } finally {
      setRequesting(false)
    }
  }

  async function handleAddNote() {
    if (!noteText.trim()) return
    setSavingNote(true)
    setActionError('')
    try {
      await addClaimNote(claim.claim_id, noteText.trim())
      setNoteText('')
      load()
    } catch (err) {
      setActionError(`Note failed: ${err.message}`)
    } finally {
      setSavingNote(false)
    }
  }

  function openDocModal(doc, decision) {
    setDocModal({ doc, decision })
    setRemarks('')
  }

  async function handleVerifyDocument() {
    setBusyDoc(true)
    try {
      await verifyDocument(docModal.doc.id, docModal.decision, remarks.trim() || null)
      setDocModal(null)
      load()
    } catch (err) {
      setActionError(`Document update failed: ${err.message}`)
      setDocModal(null)
    } finally {
      setBusyDoc(false)
    }
  }

  if (loading) return <main className="ops-content"><Spinner label="Loading claim…" /></main>

  if (error || !claim) {
    return (
      <main className="ops-content">
        <div className="panel"><p className="error-note">{error ?? 'Claim not found.'}</p></div>
      </main>
    )
  }

  const photos = claim.photos ?? []
  const documents = claim.documents ?? []
  const events = [...(claim.events ?? [])].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at),
  )

  return (
    <main className="ops-content">
      <Link to="/claims" className="btn btn-small btn-ghost" style={{ marginBottom: '0.7rem' }}>
        <ArrowLeft size={14} strokeWidth={2} /> Back to queue
      </Link>

      <div className="detail-head">
        <h1>{claim.claim_id}</h1>
        <StatusBadge status={claim.status} />
        <span className="badge badge-muted">{claim.claim_type}</span>
        <span className="spacer" />
      </div>

      {/* Ops action bar */}
      <div className="panel panel-tight">
        <div className="field-row">
          <label style={{ flex: 1, minWidth: 200 }}>
            Change status
            <select value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
              {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <label style={{ flex: 2, minWidth: 220 }}>
            Audit note (optional)
            <input value={statusNote} onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Why is the status changing?" />
          </label>
          <button className="btn btn-primary" onClick={handleStatusUpdate}
            disabled={savingStatus || newStatus === claim.status}>
            {savingStatus && <Loader2 size={14} className="spin" aria-hidden="true" />}
            Update status
          </button>
          <label style={{ flex: 2, minWidth: 220 }}>
            Internal note
            <input value={noteText} onChange={(e) => setNoteText(e.target.value)}
              placeholder="Visible to ops only" />
          </label>
          <button className="btn btn-secondary" onClick={handleAddNote} disabled={savingNote || !noteText.trim()}>
            {savingNote ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <StickyNote size={14} strokeWidth={2} />}
            Add note
          </button>
          <button className="btn btn-ghost" onClick={() => setRequestOpen(true)}>
            <FileQuestion size={14} strokeWidth={2} /> Request document
          </button>
        </div>
        {actionError && <p className="error-note" style={{ marginTop: '0.6rem' }}>{actionError}</p>}
      </div>

      {/* Tabs */}
      <div className="tab-row" role="tablist">
        {[['overview', 'Overview'], ['documents', `Documents (${documents.length})`],
          ['automation', 'Automation'], ['activity', `Activity (${events.length})`]].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key}
            className={'tab' + (tab === key ? ' active' : '')} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div className="panel">
            <h2>Incident & claim</h2>
            <dl className="kv-grid">
              <div className="kv"><dt>Incident date</dt><dd>{formatDate(claim.incident_date)}</dd></div>
              <div className="kv"><dt>Reported</dt><dd>{formatDateTime(claim.reported_at)}</dd></div>
              <div className="kv"><dt>Description</dt><dd>{claim.description}</dd></div>
              <div className="kv"><dt>Cause</dt><dd>{claim.cause?.replaceAll('_', ' ') ?? '—'}</dd></div>
              <div className="kv"><dt>Repair estimate</dt><dd>{formatINR(claim.estimated_repair_inr)}</dd></div>
              <div className="kv"><dt>Est. payable</dt><dd>{claim.estimated_payable_inr == null ? '— (Level 2 engine)' : formatINR(claim.estimated_payable_inr)}</dd></div>
              <div className="kv"><dt>Valid licence</dt><dd>{claim.driver_had_valid_licence ? 'Yes' : 'No'}</dd></div>
              <div className="kv"><dt>Alcohol involved</dt><dd>{claim.alcohol_involved ? 'Yes' : 'No'}</dd></div>
              <div className="kv"><dt>Commercial use</dt><dd>{claim.commercial_use ? 'Yes' : 'No'}</dd></div>
              <div className="kv"><dt>Status since</dt><dd>{formatDateTime(claim.status_updated_at)}</dd></div>
            </dl>
          </div>

          <div className="panel">
            <h2>Repair estimate items</h2>
            {(claim.estimate_lines ?? []).length === 0 ? (
              <p className="event-meta">
                No estimate items provided yet. The customer can add them from their tracking page.
              </p>
            ) : (
              <>
                <div className="table-scroll">
                  <table className="data-table" style={{ minWidth: 480 }}>
                    <thead>
                      <tr><th>Item</th><th>Material</th><th style={{ textAlign: 'right' }}>Amount</th></tr>
                    </thead>
                    <tbody>
                      {claim.estimate_lines.map((line) => (
                        <tr key={line.id}>
                          <td>{line.item}</td>
                          <td>{line.part_type ?? '—'}</td>
                          <td style={{ textAlign: 'right' }}>{formatINR(line.line_total_inr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="event-meta" style={{ textAlign: 'right', marginTop: '0.4rem' }}>
                  Total: <strong>{formatINR(claim.estimated_repair_inr)}</strong>
                </p>
              </>
            )}
          </div>

          <div className="panel">
            <h2>Policy & customer</h2>
            <dl className="kv-grid">
              <div className="kv"><dt>Customer</dt><dd>{claim.policy.holder_first_name}{claim.policy.holder_last_name ? ` ${claim.policy.holder_last_name}` : ''} · {claim.policy.city ?? '—'}</dd></div>
              <div className="kv"><dt>Policy</dt><dd>{claim.policy_no}</dd></div>
              <div className="kv"><dt>Vehicle</dt><dd>{claim.policy.make_model} · {claim.policy.reg_no}</dd></div>
              <div className="kv"><dt>Coverage</dt><dd>{formatDate(claim.policy.start_date)} → {formatDate(claim.policy.end_date)}</dd></div>
              <div className="kv"><dt>IDV</dt><dd>{formatINR(claim.policy.idv_inr)}</dd></div>
              <div className="kv"><dt>Zero-dep add-on</dt><dd>{claim.policy.zero_dep_addon ? 'Yes' : 'No'}</dd></div>
              <div className="kv"><dt>NCB</dt><dd>{claim.policy.ncb_percent}%</dd></div>
              <div className="kv"><dt>Garage</dt><dd>{claim.garage ? `${claim.garage.name} (${claim.garage.is_network ? 'network — cashless' : 'non-network — reimbursement'})` : '— (theft claim: no garage)'}</dd></div>
            </dl>
          </div>

          {claim.missing_documents.length > 0 && (
            <div className="banner">
              <span>
                Missing documents: <strong>{claim.missing_documents.map((d) => DOC_LABELS[d] ?? d).join(', ')}</strong>
              </span>
            </div>
          )}
        </>
      )}

      {tab === 'documents' && (
        <>
          <div className="panel">
            <h2>Damage photos</h2>
            {photos.length === 0 ? (
              <p className="event-meta">No photos uploaded.</p>
            ) : (
              <div className="photo-grid">
                {photos.map((photo) => (
                  <a key={photo.id} href={fileAbsoluteUrl(photo.url)} target="_blank" rel="noreferrer"
                    title={`Open ${photo.file_name}`}>
                    <img className="photo-thumb-img" src={fileAbsoluteUrl(photo.url)} alt={photo.file_name} />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="panel">
            <h2>Submitted documents</h2>
            {documents.length === 0 && <p className="event-meta">No documents recorded.</p>}
            {documents.map((doc) => (
              <div key={doc.id} className="doc-row">
                <div className="grow">
                  <p className="doc-title">{DOC_LABELS[doc.doc_type] ?? doc.doc_type}</p>
                  <p className="event-meta">
                    {doc.file_name ?? 'ticked at filing (no file)'} · uploaded {formatDateTime(doc.uploaded_at)}
                  </p>
                </div>
                <span className={`badge badge-${VERIF_TONES[doc.verification_status] ?? 'muted'}`}>
                  {doc.verification_status.replaceAll('_', ' ')}
                </span>
                {doc.verification_remarks && (
                  <span className="event-meta">“{doc.verification_remarks}”</span>
                )}
                {doc.url && (
                  <a className="btn btn-small btn-ghost" href={fileAbsoluteUrl(doc.url)} target="_blank" rel="noreferrer">
                    <Eye size={13} strokeWidth={2} /> View
                  </a>
                )}
                {doc.url && doc.verification_status !== 'verified' && (
                  <button className="btn btn-small btn-primary" onClick={() => openDocModal(doc, 'verified')}>
                    <ShieldCheck size={13} strokeWidth={2} /> Verify
                  </button>
                )}
                {doc.url && doc.verification_status !== 'rejected' && (
                  <button className="btn btn-small btn-danger" onClick={() => openDocModal(doc, 'rejected')}>
                    <ShieldX size={13} strokeWidth={2} /> Reject
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'automation' && (
        <AutomationAssessment claim={claim} onActionDone={load} />
      )}

      {tab === 'activity' && (
        <div className="panel">
          <h2>Full audit trail</h2>
          {events.length === 0 ? (
            <EmptyState title="No events" />
          ) : (
            events.map((event) => (
              <div key={event.id} className="event-row">
                <div className="event-body">
                  <p className="event-desc">{event.description ?? event.event_type.replaceAll('_', ' ')}</p>
                  <p className="event-meta">
                    {formatDateTime(event.created_at)} · {event.event_type.replaceAll('_', ' ')}
                    {event.new_status ? ` → ${event.new_status.replaceAll('_', ' ')}` : ''}
                  </p>
                </div>
                <span className={'badge ' + (event.visibility === 'internal' ? 'badge-muted' : 'badge-info')}>
                  {event.visibility === 'internal' ? 'internal' : 'customer-visible'}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {requestOpen && (
        <ModalWithAction
          title="Request a document from the customer"
          onClose={() => setRequestOpen(false)}
          onAction={handleRequestDocument}
          busy={requesting}
          actionLabel="Send request"
        >
          <p style={{ margin: '0 0 0.7rem', color: 'var(--text-2)', fontSize: '0.9rem' }}>
            The customer sees this in their &ldquo;we still need from you&rdquo; list and is
            notified immediately. Their upload appears here automatically.
          </p>
          <label>
            Document type
            <select value={requestType} onChange={(e) => setRequestType(e.target.value)}>
              {REQUESTABLE_DOCS.map((type) => (
                <option key={type} value={type}>{DOC_LABELS[type] ?? type}</option>
              ))}
            </select>
          </label>
          <label style={{ marginTop: '0.6rem' }}>
            Why is it needed? (customer-visible)
            <textarea rows={3} value={requestReason} onChange={(e) => setRequestReason(e.target.value)}
              placeholder="e.g. The repair estimate photo is unreadable — please upload a clearer copy" />
          </label>
        </ModalWithAction>
      )}

      {docModal && (
        <ModalWithAction
          title={docModal.decision === 'verified' ? 'Verify document' : 'Reject document'}
          onClose={() => setDocModal(null)}
          onAction={handleVerifyDocument}
          busy={busyDoc}
          danger={docModal.decision === 'rejected'}
          actionLabel={docModal.decision === 'verified' ? 'Confirm verification' : 'Confirm rejection'}
        >
          <p style={{ margin: '0 0 0.7rem', color: 'var(--text-2)', fontSize: '0.9rem' }}>
            {DOC_LABELS[docModal.doc.doc_type] ?? docModal.doc.doc_type} · {docModal.doc.file_name}
            {docModal.decision === 'rejected' && ' — the customer will see your remarks.'}
          </p>
          <label>
            Remarks {docModal.decision === 'rejected' ? '(recommended)' : '(optional)'}
            <textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)}
              placeholder={docModal.decision === 'rejected' ? 'e.g. Photo is blurry; please re-upload' : 'e.g. Matches RC details'} />
          </label>
        </ModalWithAction>
      )}
    </main>
  )
}
