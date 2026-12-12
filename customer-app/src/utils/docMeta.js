// Document metadata shared by the filing wizard and the tracking page.
// Must mirror the backend playbook (constants/playbook.py).

export const REQUIRED_DOCS = {
  accident: ['RC', 'DRIVING_LICENCE', 'REPAIR_ESTIMATE', 'PHOTOS'],
  theft: ['RC', 'DRIVING_LICENCE', 'FIR', 'BOTH_KEYS'],
  flood: ['RC', 'PHOTOS', 'REPAIR_ESTIMATE'],
  glass: ['RC', 'PHOTOS', 'REPAIR_ESTIMATE'],
}

export const DOC_LABELS = {
  RC: 'Registration certificate (RC)',
  DRIVING_LICENCE: 'Driving licence',
  REPAIR_ESTIMATE: 'Repair estimate from the garage',
  PHOTOS: 'Photos of the damage',
  FIR: 'FIR copy (police report)',
  BOTH_KEYS: 'Both car keys',
}

/**
 * Human label for a document type, tolerating both "RC" and "repair_estimate" forms.
 * @param {string} docType
 */
export function docLabel(docType) {
  const upper = docType.toUpperCase()
  return DOC_LABELS[upper] ?? docType.replaceAll('_', ' ')
}
