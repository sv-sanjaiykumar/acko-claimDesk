// Track a claim: status, what we need from you, photos, timeline.
// Supports /track (enter claim id) and /track/:claimId.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CheckCircle2, CircleAlert, Clock3, RefreshCw } from 'lucide-react'
import StatusBadge from '../components/StatusBadge'
import Timeline from '../components/Timeline'
import { useToasts } from '../components/Toasts'
import ClaimEditForm from '../features/claims/ClaimEditForm'
import EstimateEditor from '../features/claims/EstimateEditor'
import useClaimSocket from '../hooks/useClaimSocket'
import { docLabel } from '../utils/docMeta'
import {
  getClaim,
  listClaims,
  photoAbsoluteUrl,
  uploadDocument,
  uploadPhoto,
} from '../services/claimService'

const NEXT_STEP_COPY = {
  docs_pending: 'We are waiting for your documents. Upload or send them to move things along.',
  manual_review: 'Our claims team is reviewing your claim. No action needed from you right now.',
  senior_review: 'A senior claims specialist is looking at this claim — usually because of its size or type.',
  fast_track_approved: 'Good news: your claim is approved for fast-track settlement.',
  approved: 'Your claim is approved. The payout is being processed.',
  settled: 'This claim is settled. The amount has been paid.',
  customer_confirmation_pending: 'We need your decision before we proceed. See the details below.',
  reject_recommended: 'Our system recommends rejecting this claim. A human will make the final call and we will contact you.',
  rejected: 'This claim has been rejected. Please contact us if you believe this is a mistake.',
  auto_closed: 'This claim was closed automatically because documents were pending too long. Contact us to reopen it.',
}

export default function TrackClaimPage() {
  const { claimId: routeClaimId } = useParams()
  const navigate = useNavigate()

  const [claimIdInput, setClaimIdInput] = useState('')
  const [claim, setClaim] = useState(null)
  const [policyClaims, setPolicyClaims] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const missingDocInputRef = useRef(null)
  const [pendingDocType, setPendingDocType] = useState('')
  // Staged uploads: { [docType]: File }. Nothing is sent until the user
  // presses "Update Claim" — one explicit, confirmable submission.
  const [stagedDocs, setStagedDocs] = useState({})
  const [submittingDocs, setSubmittingDocs] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editingEstimate, setEditingEstimate] = useState(false)
  const pushToast = useToasts()

  // Live updates: ops actions (status changes, verification, document
  // requests) arrive over WebSocket and refresh this page automatically.
  const silentRefresh = useCallback(async (id) => {
    try {
      const data = await getClaim(id)
      setClaim(data)
    } catch {
      // transient errors are left to the next event or manual refresh
    }
  }, [])

  useClaimSocket({
    claimId: claim?.claim_id,
    viewer: 'customer',
    onEvent: (event) => {
      pushToast(event.message ?? 'Claim updated', 'info')
      silentRefresh(claim.claim_id)
    },
    onReconnected: () => silentRefresh(claim.claim_id),
  })

  const loadClaim = useCallback(async (id) => {
    setLoading(true)
    setError('')
    try {
      const data = await getClaim(id)
      setClaim(data)
      // Offer sibling claims from the same policy for quick switching.
      listClaims({ policyNo: data.policy_no })
        .then((res) => setPolicyClaims(res.claims.filter((c) => c.claim_id !== id)))
        .catch(() => setPolicyClaims([]))
    } catch (err) {
      setClaim(null)
      setError(err.message.includes('404')
        ? `No claim found with ID ${id}. Double-check the ID — it looks like "CL-0117".`
        : 'Could not load the claim. Is the backend running?')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (routeClaimId) loadClaim(routeClaimId)
  }, [routeClaimId, loadClaim])

  function handleLookup(event) {
    event.preventDefault()
    navigate(`/track/${claimIdInput.trim().toUpperCase()}`)
  }

  async function handlePhotoUpload(files) {
    if (!claim || !files.length) return
    setUploading(true)
    try {
      for (const file of files) {
        await uploadPhoto(claim.claim_id, file)
      }
      await loadClaim(claim.claim_id) // refresh photos + timeline
    } catch (err) {
      setError(`Photo upload failed: ${err.message}`)
    } finally {
      setUploading(false)
    }
  }

  /**
   * Stage (or replace) a file for a missing document. Nothing is uploaded
   * until "Update Claim" is pressed.
   */
  function stageDocUpload(file) {
    if (!file || !pendingDocType) return
    setStagedDocs((prev) => ({ ...prev, [pendingDocType]: file }))
    setPendingDocType('')
  }

  function clearStaged(docType) {
    setStagedDocs((prev) => {
      const next = { ...prev }
      delete next[docType]
      return next
    })
  }

  /**
   * "Update Claim": upload every staged document against the existing claim
   * ID, wait for backend persistence, then refresh and confirm. A failure
   * keeps the remaining files staged for retry.
   */
  async function handleUpdateClaim() {
    if (!claim || stagedDocs.length === 0) return
    setSubmittingDocs(true)
    setError('')
    const entries = Object.entries(stagedDocs)
    const failed = {}
    let okCount = 0
    for (const [docType, file] of entries) {
      try {
        await uploadDocument(claim.claim_id, docType, file)
        okCount += 1
      } catch (err) {
        failed[docType] = err.message
      }
    }

    await loadClaim(claim.claim_id) // authoritative refresh from PostgreSQL
    setStagedDocs(Object.keys(failed).length
      ? Object.fromEntries(Object.entries(stagedDocs).filter(([t]) => t in failed))
      : {})

    if (okCount > 0 && Object.keys(failed).length === 0) {
      pushToast(`Claim updated — ${okCount} document${okCount === 1 ? '' : 's'} submitted.`, 'success')
    } else if (okCount > 0) {
      pushToast(`${okCount} saved, some uploads failed — check the list and retry.`, 'error')
      setError(Object.entries(failed).map(([t, m]) => `${docLabel(t)}: ${m}`).join(' · '))
    } else {
      setError(`Upload failed: ${Object.values(failed)[0]}`)
      pushToast('Upload failed — nothing was saved.', 'error')
    }
    setSubmittingDocs(false)
  }

  // Lookup form when no claim is selected.
  if (!routeClaimId) {
    return (
      <main className="page">
        <h1>Track your claim</h1>
        <section className="card">
          <form onSubmit={handleLookup} className="form-grid">
            <label>
              Claim ID
              <input
                value={claimIdInput}
                onChange={(e) => setClaimIdInput(e.target.value)}
                placeholder="e.g. CL-0117"
                required
              />
            </label>
            <button className="btn btn-primary">Track claim</button>
          </form>
        </section>
      </main>
    )
  }

  return (
    <main className="page">
      <div className="track-header">
        <Link to="/track" className="back-link">← Track another claim</Link>
        <h1>Claim {routeClaimId}</h1>
      </div>

      {loading && <p className="hint">Loading claim…</p>}
      {error && (
        <section className="card">
          <p className="error-note">{error}</p>
          <Link className="btn btn-secondary" to="/track">Try another ID</Link>
        </section>
      )}

      {claim && (
        <>
          {/* Hidden input used by the per-document "Choose file" buttons. */}
          <input
            ref={missingDocInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
            hidden
            onChange={(e) => {
              stageDocUpload(e.target.files?.[0])
              e.target.value = ''
            }}
          />

          <section className="card status-card">
            <div className="status-head">
              <StatusBadge status={claim.status} />
              <span className="hint">Updated {new Date(claim.status_updated_at).toLocaleString('en-IN')}</span>
            </div>
            <p className="next-step">{NEXT_STEP_COPY[claim.status] ?? ''}</p>

            {claim.estimated_payable_inr != null && (
              <p className="payout-note">
                Estimated payout: <strong>₹{Number(claim.estimated_payable_inr).toLocaleString('en-IN')}</strong>
              </p>
            )}

            {claim.missing_documents.length > 0 && (
              <div className="missing-box">
                <h3>We still need from you</h3>
                <p className="hint">Choose the files, review them, then press Update Claim — nothing is sent until you do.</p>
                <ul className="missing-doc-list">
                  {claim.missing_documents.map((doc) => {
                    const staged = stagedDocs[doc.toUpperCase()]
                    return (
                      <li key={doc} className="missing-doc-row">
                        <div className="missing-doc-name">
                          <span>{docLabel(doc)}</span>
                          {staged && <span className="staged-file">{staged.name}</span>}
                        </div>
                        {doc === 'photos' ? (
                          <button
                            className="btn btn-small btn-secondary"
                            disabled={submittingDocs}
                            onClick={() => document.getElementById('track-photo-input')?.click()}
                          >
                            {staged ? 'Change' : 'Add photos'}
                          </button>
                        ) : (
                          <button
                            className="btn btn-small btn-secondary"
                            disabled={submittingDocs}
                            onClick={() => {
                              setPendingDocType(doc.toUpperCase())
                              missingDocInputRef.current?.click()
                            }}
                          >
                            {staged ? 'Change file' : 'Choose file'}
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>

                <div className="update-claim-row">
                  <button
                    className="btn btn-primary"
                    disabled={submittingDocs || Object.keys(stagedDocs).length === 0}
                    onClick={handleUpdateClaim}
                  >
                    {submittingDocs && <RefreshCw size={15} className="spin" aria-hidden="true" />}
                    {submittingDocs ? 'Updating claim…' : 'Update Claim'}
                  </button>
                  {Object.keys(stagedDocs).length > 0 && !submittingDocs && (
                    <button className="btn btn-ghost" onClick={() => setStagedDocs({})}>
                      Clear selection
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          <section className="card">
            <h2>Damage photos</h2>
            {claim.photos.length > 0 ? (
              <div className="photo-grid">
                {claim.photos.map((photo) => (
                  <img
                    key={photo.id}
                    className="photo-thumb-img"
                    src={photoAbsoluteUrl(photo.url)}
                    alt={photo.file_name}
                  />
                ))}
              </div>
            ) : (
              <p className="empty-note">No photos uploaded yet.</p>
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic"
              multiple
              hidden
              id="track-photo-input"
              onChange={(e) => { handlePhotoUpload(e.target.files); e.target.value = '' }}
            />
            <button
              className="btn btn-secondary"
              disabled={uploading}
              onClick={() => document.getElementById('track-photo-input')?.click()}
            >
              {uploading ? 'Uploading…' : '+ Upload photos'}
            </button>
          </section>

          <section className="card">
            <h2>Documents</h2>
            {claim.documents.length > 0 ? (
              <ul className="doc-submitted-list">
                {claim.documents.map((doc) => {
                  const rejected = doc.verification_status === 'rejected'
                  const verified = doc.verification_status === 'verified'
                  const canReplace = rejected && claim.missing_documents.includes(doc.doc_type)
                  return (
                    <li key={doc.id}>
                      <div className="doc-status-cell">
                        <span>{docLabel(doc.doc_type)}</span>
                        {verified && (
                          <span className="doc-status verified">
                            <CheckCircle2 size={13} aria-hidden="true" /> Verified
                          </span>
                        )}
                        {rejected && (
                          <span className="doc-status rejected">
                            <CircleAlert size={13} aria-hidden="true" /> Rejected
                            {doc.verification_remarks && (
                              <span className="doc-remarks"> — {doc.verification_remarks}</span>
                            )}
                          </span>
                        )}
                        {!verified && !rejected && (
                          <span className="doc-status pending">
                            <Clock3 size={13} aria-hidden="true" /> Under review
                          </span>
                        )}
                      </div>
                      <span className="doc-actions">
                        {doc.url && (
                          <a href={photoAbsoluteUrl(doc.url)} target="_blank" rel="noreferrer">
                            View file
                          </a>
                        )}
                        {canReplace && (
                          <button
                            className="btn btn-small btn-secondary"
                            disabled={submittingDocs}
                            onClick={() => {
                              setPendingDocType(doc.doc_type.toUpperCase())
                              missingDocInputRef.current?.click()
                            }}
                          >
                            Replace
                          </button>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="empty-note">No documents submitted yet.</p>
            )}
          </section>

          <section className="card">
            <div className="section-head">
              <h2>Repair estimate</h2>
              {!editingEstimate && (
                <button className="btn btn-small btn-secondary" onClick={() => setEditingEstimate(true)}>
                  {claim.estimate_lines.length > 0 ? 'Add items' : 'Add estimate details'}
                </button>
              )}
            </div>

            {editingEstimate ? (
              <EstimateEditor
                claimId={claim.claim_id}
                onCancel={() => setEditingEstimate(false)}
                onSaved={(updated) => {
                  setClaim(updated)
                  setEditingEstimate(false)
                }}
              />
            ) : claim.estimate_lines.length > 0 ? (
              <>
                <ul className="doc-submitted-list">
                  {claim.estimate_lines.map((line) => (
                    <li key={line.id}>
                      <span>
                        {line.item}
                        {line.part_type && <span className="hint"> · {line.part_type}</span>}
                      </span>
                      <strong>₹{Number(line.line_total_inr).toLocaleString('en-IN')}</strong>
                    </li>
                  ))}
                </ul>
                <p className="estimate-total">
                  Repair estimate total: <strong>₹{Number(claim.estimated_repair_inr).toLocaleString('en-IN')}</strong>
                </p>
              </>
            ) : (
              <p className="empty-note">
                No repair estimate provided yet. If the garage gave you one, add the items here —
                it helps us assess your claim faster.
              </p>
            )}
          </section>

          <section className="card">
            <h2>What's happening</h2>
            <Timeline events={(claim.events ?? []).filter((e) => e.visibility === 'customer')} />
          </section>

          <section className="card">
            <div className="section-head">
              <h2>Claim details</h2>
              {!editing && (
                <button className="btn btn-small btn-secondary" onClick={() => setEditing(true)}>
                  Edit claim
                </button>
              )}
            </div>

            {editing ? (
              <ClaimEditForm
                claim={claim}
                onCancel={() => setEditing(false)}
                onSaved={(updated) => {
                  setClaim(updated)
                  setEditing(false)
                }}
              />
            ) : (
              <dl className="detail-list">
                <div><dt>Vehicle</dt><dd>{claim.policy.make_model} · {claim.policy.reg_no}</dd></div>
                <div><dt>Policy</dt><dd>{claim.policy_no}</dd></div>
                <div><dt>Type</dt><dd>{claim.claim_type}</dd></div>
                <div><dt>Incident date</dt><dd>{claim.incident_date}</dd></div>
                <div><dt>Garage</dt><dd>{claim.garage.name} {claim.garage.is_network ? '(cashless)' : '(reimbursement)'}</dd></div>
                <div><dt>Description</dt><dd>{claim.description}</dd></div>
                <div><dt>Declarations</dt><dd>
                  {[claim.driver_had_valid_licence ? 'valid licence' : 'no valid licence',
                    claim.alcohol_involved ? 'alcohol involved' : 'no alcohol',
                    claim.commercial_use ? 'commercial use' : 'private use',
                    claim.cause ? `cause: ${claim.cause.replaceAll('_', ' ')}` : null,
                  ].filter(Boolean).join(' · ')}
                </dd></div>
              </dl>
            )}
          </section>

          {policyClaims.length > 0 && (
            <section className="card">
              <h2>Other claims on this policy</h2>
              <ul className="sibling-claims">
                {policyClaims.map((c) => (
                  <li key={c.claim_id}>
                    <Link to={`/track/${c.claim_id}`}>{c.claim_id}</Link> · {c.claim_type} · {c.incident_date}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  )
}
