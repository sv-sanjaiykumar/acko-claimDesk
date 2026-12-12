// Document verification queue across all claims.

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileCheck2, Eye, ShieldCheck, ShieldX } from 'lucide-react'
import { Spinner, EmptyState, ModalWithAction } from '../components/ui'
import { listDocuments, verifyDocument, fileAbsoluteUrl } from '../services/claimService'
import { formatDateTime } from '../utils/format'

const DOC_LABELS = {
  rc: 'Registration certificate',
  driving_licence: 'Driving licence',
  repair_estimate: 'Repair estimate',
  photos: 'Damage photos',
  fir: 'FIR copy',
  both_keys: 'Both keys',
}

export default function VerificationPage() {
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null) // {doc, decision}
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    listDocuments({ verificationStatus: 'uploaded', limit: 100 })
      .then((data) => setDocuments(data.documents))
      .catch(() => setError('Could not load the verification queue. Is the backend running?'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load])

  async function handleDecide() {
    setBusy(true)
    try {
      await verifyDocument(modal.doc.id, modal.decision, remarks.trim() || null)
      setModal(null)
      load()
    } catch (err) {
      setError(`Update failed: ${err.message}`)
      setModal(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="ops-content">
      <div className="panel">
        <h2>Documents awaiting verification</h2>
        {error && <p className="error-note">{error}</p>}
        {loading && <Spinner label="Loading queue…" />}

        {!loading && documents.length === 0 && (
          <EmptyState icon={FileCheck2} title="Queue is clear">
            <p>Every submitted document has been reviewed. New uploads appear here automatically.</p>
          </EmptyState>
        )}

        {documents.map((doc) => (
          <div key={doc.id} className="doc-row">
            <div className="grow">
              <p className="doc-title">
                <Link to={`/claims/${doc.claim_id}`}>{doc.claim_id}</Link> · {DOC_LABELS[doc.doc_type] ?? doc.doc_type}
              </p>
              <p className="event-meta">{doc.file_name} · uploaded {formatDateTime(doc.uploaded_at)}</p>
            </div>
            <a className="btn btn-small btn-ghost" href={fileAbsoluteUrl(doc.url)} target="_blank" rel="noreferrer">
              <Eye size={13} strokeWidth={2} /> View
            </a>
            <button className="btn btn-small btn-primary" onClick={() => { setModal({ doc, decision: 'verified' }); setRemarks('') }}>
              <ShieldCheck size={13} strokeWidth={2} /> Verify
            </button>
            <button className="btn btn-small btn-danger" onClick={() => { setModal({ doc, decision: 'rejected' }); setRemarks('') }}>
              <ShieldX size={13} strokeWidth={2} /> Reject
            </button>
          </div>
        ))}
      </div>

      {modal && (
        <ModalWithAction
          title={modal.decision === 'verified' ? 'Verify document' : 'Reject document'}
          onClose={() => setModal(null)}
          onAction={handleDecide}
          busy={busy}
          danger={modal.decision === 'rejected'}
          actionLabel={modal.decision === 'verified' ? 'Confirm verification' : 'Confirm rejection'}
        >
          <p style={{ margin: '0 0 0.7rem', color: 'var(--text-2)', fontSize: '0.9rem' }}>
            {DOC_LABELS[modal.doc.doc_type] ?? modal.doc.doc_type} · {modal.doc.claim_id}
          </p>
          <label>
            Remarks {modal.decision === 'rejected' ? '(recommended)' : '(optional)'}
            <textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </label>
        </ModalWithAction>
      )}
    </main>
  )
}
