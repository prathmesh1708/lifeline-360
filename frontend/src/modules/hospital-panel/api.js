import { env } from '@/config/env'

/**
 * Hospital panel API client. Hospitals sign in with phone + OTP (app
 * "hospital"), like the mobile apps, so this keeps an access + refresh token
 * pair in localStorage and refreshes once (shared) when the access token expires.
 */

const BASE = env.apiUrl
const SESSION_KEY = 'll.hospital.session.v1'

export class ApiError extends Error {
  constructor(message, status, code, fieldErrors, data) {
    super(message)
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors || {}
    this.data = data
  }
}

let session = (() => {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')
  } catch {
    return null
  }
})()
let refreshing = null
let onExpired = () => {}

export const getSession = () => session
export const setExpiredHandler = (fn) => {
  onExpired = fn
}
export function saveSession(next) {
  session = next
  if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next))
  else localStorage.removeItem(SESSION_KEY)
}

async function raw(method, path, { body, form, token } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  let res
  try {
    res = await fetch(BASE + path, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) })
  } catch {
    throw new ApiError('Can’t reach Lifeline 360. Check your internet connection and try again.', 0, 'NETWORK')
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok || json.success === false) {
    throw new ApiError(json.message || 'Something went wrong. Please try again.', res.status, json.code, json.fieldErrors, json)
  }
  return json
}

async function refresh() {
  if (!session?.refreshToken) return false
  refreshing ??= raw('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } })
    .then((r) => {
      saveSession({ ...session, accessToken: r.data.accessToken, refreshToken: r.data.refreshToken })
      return true
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

/** Signed-in call: retries once after refreshing an expired token. Returns { data, meta }. */
export async function call(method, path, opts = {}) {
  if (!session) throw new ApiError('Please sign in again.', 401, 'NO_SESSION')
  try {
    return await raw(method, path, { ...opts, token: session.accessToken })
  } catch (err) {
    if (err.status !== 401) throw err
    if (await refresh()) return raw(method, path, { ...opts, token: session.accessToken })
    saveSession(null)
    onExpired()
    throw err
  }
}

const data = (p) => p.then((r) => r.data)

export const authApi = {
  sendOtp: (phone) => raw('POST', '/auth/otp/send', { body: { phone, app: 'hospital' } }).then((r) => r.data),
  verifyOtp: (phone, code) => raw('POST', '/auth/otp/verify', { body: { phone, code, app: 'hospital' } }).then((r) => r.data),
  logout: () => (session ? raw('POST', '/auth/logout', { body: { refreshToken: session.refreshToken }, token: session.accessToken }).catch(() => null) : null),
  me: () => data(call('GET', '/auth/me')),
}

/** Registration + KYC: the shared partner endpoints. */
export const partnerApi = {
  me: () => data(call('GET', '/partner/me')),
  saveProfile: (body) => data(call('PUT', '/partner/profile', { body })),
  /** Half-filled registration form (only while registering; the full save above completes it). */
  saveDraft: (body) => data(call('PUT', '/partner/profile/draft', { body })),
  uploadDocument: (type, { file, number, expiryDate }) => {
    const form = new FormData()
    if (file) form.append('file', file, file.name)
    if (number) form.append('number', number)
    if (expiryDate) form.append('expiryDate', expiryDate)
    return data(call('POST', `/partner/documents/${encodeURIComponent(type)}`, { form }))
  },
  submit: () => data(call('POST', '/partner/submit')),
  /** Own uploads, as a blob URL (the endpoint needs the bearer token). */
  fileUrl: async (id) => {
    const res = await fetch(`${BASE}/partner/files/${id}`, { headers: { Authorization: `Bearer ${session?.accessToken}` } })
    if (!res.ok) throw new ApiError('Couldn’t open the file', res.status)
    return URL.createObjectURL(await res.blob())
  },
}

export const hospitalApi = {
  overview: () => data(call('GET', '/hospital/overview')),
  setAccepting: (accepting) => data(call('PUT', '/hospital/availability', { body: { accepting } })),
  beds: () => data(call('GET', '/hospital/beds')),
  saveBeds: (beds) => data(call('PUT', '/hospital/beds', { body: beds })),
  requests: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString()
    return call('GET', `/hospital/requests${qs ? `?${qs}` : ''}`)
  },
  request: (id) => data(call('GET', `/hospital/requests/${id}`)),
  respond: (id, body) => data(call('POST', `/hospital/requests/${id}/respond`, { body })),
  admitted: (id) => data(call('POST', `/hospital/requests/${id}/admitted`)),
  complete: (id) => data(call('POST', `/hospital/requests/${id}/complete`)),
  cancel: (id, reason) => data(call('POST', `/hospital/requests/${id}/cancel`, { body: { reason } })),
  /** A report the patient attached, as a blob URL. */
  attachmentUrl: async (id, fileId) => {
    const res = await fetch(`${BASE}/hospital/requests/${id}/files/${fileId}`, { headers: { Authorization: `Bearer ${session?.accessToken}` } })
    if (!res.ok) throw new ApiError('Couldn’t open the file', res.status)
    return URL.createObjectURL(await res.blob())
  },
}

export const inboxApi = {
  list: (before) => call('GET', `/me/notifications${before ? `?before=${encodeURIComponent(before)}` : ''}`),
  markRead: (ids) => call('POST', '/me/notifications/read', { body: ids ? { ids } : {} }),
}

export const supportApi = {
  tickets: () => data(call('GET', '/me/support/tickets')),
  create: (body) => data(call('POST', '/me/support/tickets', { body })),
}

export const publicApi = {
  bootstrap: () => raw('GET', '/public/bootstrap?app=web').then((r) => r.data),
}
