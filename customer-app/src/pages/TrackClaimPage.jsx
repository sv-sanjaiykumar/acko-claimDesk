// Track a claim: status, what we need from you, photos, timeline.
// Supports /track (enter claim id) and /track/:claimId.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import StatusBadge from '../components/StatusBadge'
import Timeline from '../components/Timeline'
import ClaimEditForm from '../features/claims/ClaimEditForm'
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
  const [uploadingDoc, setUploadingDoc] = useState('') // doc type currently uploading
  const missingDocInputRef = useRef(null)
  const [pendingDocType, setPendingDocType] = useState('')
  const [editing, setEditing] = useState(false)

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
   * Upload one missing document (e.g. REPAIR_ESTIMATE) chosen from the
   * "we still need from you" list.
   */
  async function handleDocUpload(file) {
    if (!claim || !file || !pendingDocType) return
    setUploadingDoc(pendingDocType)
    setError('')
    try {
      await uploadDocument(claim.claim_id, pendingDocType, file)
      await loadClaim(claim.claim_id)
    } catch (err) {
      setError(`Upload failed: ${err.message}`)
    } finally {
      setUploadingDoc('')
      setPendingDocType('')
    }
  }

  function pickDocUpload(docType) {
    setPendingDocType(docType)
    missingDocInputRef.current?.click()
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
          {/* Hidden input used by the per-document Upload buttons above. */}
          <input
            ref={missingDocInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
            hidden
            onChange={(e) => {
              handleDocUpload(e.target.files?.[0])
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
                <p className="hint">No time to gather everything at once? Upload each document here when you have it.</p>
                <ul className="missing-doc-list">
                  {claim.missing_documents.map((doc) => (
                    <li key={doc} className="missing-doc-row">
                      <span>{docLabel(doc)}</span>
                      {doc === 'photos' ? (
                        <button
                          className="btn btn-small btn-secondary"
                          disabled={uploading}
                          onClick={() => document.getElementById('track-photo-input')?.click()}
                        >
                          Add photos
                        </button>
                      ) : (
                        <button
                          className="btn btn-small btn-secondary"
                          disabled={uploadingDoc === doc}
                          onClick={() => pickDocUpload(doc.toUpperCase())}
                        >
                          {uploadingDoc === doc ? 'Uploading…' : 'Upload'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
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
                {claim.documents.map((doc) => (
                  <li key={doc.id}>
                    <span>{docLabel(doc.doc_type)}</span>
                    {doc.url ? (
                      <a href={photoAbsoluteUrl(doc.url)} target="_blank" rel="noreferrer">
                        View file
                      </a>
                    ) : (
                      <span className="hint">marked at filing</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-note">No documents submitted yet.</p>
            )}
          </section>

          <section className="card">
            <h2>What's happening</h2>
            <Timeline events={claim.events} />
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
