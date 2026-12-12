// Central place for all backend communication.
// Every API call in the app goes through request(), so base URL and error
// handling live in exactly one place. Components never call fetch directly.

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

/**
 * Perform an HTTP request against the backend API.
 * @param {string} path - API path, e.g. "/api/claims"
 * @param {object} [options] - fetch options (method, body, headers, ...)
 * @returns {Promise<any>} parsed JSON response
 * @throws {Error} with a readable message when the response is not ok
 */
export async function request(path, options = {}) {
  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
      ...options,
    })
  } catch {
    // Network-level failure: server down, wrong port, CORS block.
    throw new Error(
      `Backend not reachable at ${API_BASE_URL} — start it with ./venv/bin/uvicorn app.main:app --port 8000`,
    )
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`API error ${response.status}: ${detail || response.statusText}`)
  }

  return response.status === 204 ? null : response.json()
}

export const apiClient = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  /**
   * Multipart upload (e.g. damage photos). Lets the browser set the
   * Content-Type boundary itself, so no JSON header is forced.
   */
  upload: (path, formData) =>
    request(path, { method: 'POST', body: formData, headers: {} }),
}
