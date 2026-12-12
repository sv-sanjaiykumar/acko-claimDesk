// Step 4 — documents checklist + required damage photos.
// Photos are required: they satisfy the PHOTOS document for the claim.

import { useMemo, useRef } from 'react'
import { docLabel, REQUIRED_DOCS } from '../../utils/docMeta'

export default function DocumentsStep({ form, patchForm, onBack, onNext }) {
  const required = REQUIRED_DOCS[form.claimType] ?? []
  const fileInputRef = useRef(null)

  const photoDocsMissing = useMemo(
    () => required.includes('PHOTOS') && form.photos.length === 0,
    [required, form.photos.length],
  )

  function toggleDoc(doc) {
    const has = form.documents.includes(doc)
    patchForm({
      documents: has ? form.documents.filter((d) => d !== doc) : [...form.documents, doc],
    })
  }

  function addPhotos(files) {
    patchForm({ photos: [...form.photos, ...Array.from(files)].slice(0, 10) })
  }

  function removePhoto(index) {
    patchForm({ photos: form.photos.filter((_, i) => i !== index) })
  }

  return (
    <section className="card">
      <h2>Documents & photos</h2>
      <p className="hint">Tick what you already have. Missing ones can be added later.</p>

      <div className="doc-list">
        {required.map((doc) => {
          const has = doc === 'PHOTOS' ? form.photos.length > 0 : form.documents.includes(doc)
          return (
            <label key={doc} className={'doc-item' + (has ? ' checked' : '')}>
              {doc === 'PHOTOS' ? (
                <span className="doc-status">{has ? '✓ Added below' : '○ Required below'}</span>
              ) : (
                <input type="checkbox" checked={has} onChange={() => toggleDoc(doc)} />
              )}
              <span>{docLabel(doc)}</span>
            </label>
          )
        })}
      </div>

      <div className="photo-upload">
        <h3>Damage photos (required)</h3>
        <p className="hint">Clear photos of the damaged parts help us settle faster.</p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic"
          multiple
          hidden
          onChange={(e) => { addPhotos(e.target.files); e.target.value = '' }}
        />
        <button className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
          + Add photos
        </button>

        {form.photos.length > 0 && (
          <div className="photo-grid">
            {form.photos.map((file, index) => (
              <figure key={index} className="photo-thumb">
                <img src={URL.createObjectURL(file)} alt={`Damage photo ${index + 1}`} />
                <figcaption>
                  <button type="button" className="btn btn-small" onClick={() => removePhoto(index)}>
                    Remove
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        {photoDocsMissing && <p className="warn-note">At least one damage photo is required.</p>}
      </div>

      <div className="button-row">
        <button className="btn btn-ghost" onClick={onBack}>Back</button>
        <button className="btn btn-primary" onClick={onNext} disabled={photoDocsMissing}>
          Continue
        </button>
      </div>
    </section>
  )
}
