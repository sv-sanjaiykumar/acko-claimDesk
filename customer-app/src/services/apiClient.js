// Central place for all backend communication.
// Every API call in the app goes through request(), so base URL, auth header
// and error handling live in exactly one place. Components never call fetch.
//
// Auth: the JWT access token (stored by AuthContext) is attached to every
// request automatically. A 401 clears the stale session and returns to the
// login screen.

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

const TOKEN_KEY = 'claimdesk:token'

export function readStoredToken() {
  return localStorage.getItem(TOKEN_KEY) ?? ''
}

export function storeToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

/**
 * Perform an HTTP request against the backend API.
 * @param {string} path - API path, e.g. "/api/claims"
 * @param {object} [options] - fetch options (method, body, headers, ...)
 * @returns {Promise<any>} parsed JSON response
 * @throws {Error} with a readable message when the response is not ok
 */
export async function request(path, options = {}) {
  const token = readStoredToken()
  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {}),
      },
    })
  } catch {
    // Network-level failure: server down, wrong port, CORS block.
    throw new Error(
      `Backend not reachable at ${API_BASE_URL} — start it with ./venv/bin/uvicorn app.main:app --port 8000`,
    )
  }

  if (response.status === 401) {
    // Stale/invalid token: forget the session and let the route guard
    // bounce the user to /login on the next render.
    storeToken('')
    window.dispatchEvent(new Event('claimdesk:unauthorized'))
  }

  if (!response.ok) {
    let message = `${response.status}: ${response.statusText}`
    try {
      const body = await response.json()
      if (typeof body.detail === 'string') message = body.detail
      else if (Array.isArray(body.detail) && body.detail[0]?.msg) message = body.detail[0].msg
    } catch { /* keep the status-line message */ }
    throw new Error(`API error ${message}`)
  }

  return response.status === 204 ? null : response.json()
}

export const apiClient = {
  get: (path, options) => request(path, options),
  post: (path, body, options) =>
    request(path, { method: 'POST', body: JSON.stringify(body), ...options }),
  patch: (path, body, options) =>
    request(path, { method: 'PATCH', body: JSON.stringify(body), ...options }),
  /**
   * Multipart upload (e.g. damage photos). Lets the browser set the
   * Content-Type boundary itself, so no JSON header is forced.
   */
  upload: (path, formData, options) =>
    request(path, { method: 'POST', body: formData, headers: {}, ...options }),
}
