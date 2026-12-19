import { api, unwrap } from './apiClient'

/** One object per admin section. Later phases add theirs here. */

export const authApi = {
  login: (body) => unwrap(api.post('/auth/login', body)),
  verifyTwoFactor: (body) => unwrap(api.post('/auth/2fa/verify', body)),
  logout: () => unwrap(api.post('/auth/logout')),
  me: () => unwrap(api.get('/auth/me')),
  updateMe: (body) => unwrap(api.patch('/auth/me', body)),
  changePassword: (body) => unwrap(api.post('/auth/change-password', body)),
  forgotPassword: (body) => unwrap(api.post('/auth/forgot-password', body)),
  resetPassword: (body) => unwrap(api.post('/auth/reset-password', body)),
  setupTwoFactor: () => unwrap(api.post('/auth/2fa/setup')),
  enableTwoFactor: (body) => unwrap(api.post('/auth/2fa/enable', body)),
  disableTwoFactor: (body) => unwrap(api.post('/auth/2fa/disable', body)),
}

export const dashboardApi = {
  summary: () => unwrap(api.get('/dashboard')),
}

export const staffApi = {
  list: (params) => unwrap(api.get('/staff', { params })),
  create: (body) => unwrap(api.post('/staff', body)),
  update: (id, body) => unwrap(api.patch(`/staff/${id}`, body)),
  remove: (id) => unwrap(api.delete(`/staff/${id}`)),
}

export const rolesApi = {
  permissions: () => unwrap(api.get('/roles/permissions')),
  list: () => unwrap(api.get('/roles')),
  create: (body) => unwrap(api.post('/roles', body)),
  update: (id, body) => unwrap(api.put(`/roles/${id}`, body)),
  remove: (id) => unwrap(api.delete(`/roles/${id}`)),
}

export const usersApi = {
  list: (params) => unwrap(api.get('/users', { params })),
  setStatus: (id, body) => unwrap(api.patch(`/users/${id}/status`, body)),
}

export const auditApi = {
  list: (params) => unwrap(api.get('/audit-logs', { params })),
}

/* ------------------------------------------------------------ Phase 2 */

export const settingsApi = {
  get: () => unwrap(api.get('/settings')),
  update: (values) => unwrap(api.patch('/settings', { values })),
}

/** Web settings ('web') and App settings ('apps'). */
export const contentApi = {
  get: (module) => unwrap(api.get('/content', { params: { module } })),
  update: (values) => unwrap(api.patch('/content', { values })),
}

/** Same shape for every content resource: zones, banners, faqs, legal-pages. */
const resource = (path) => ({
  list: (params) => unwrap(api.get(path, { params })),
  create: (body) => unwrap(api.post(path, body)),
  update: (id, body) => unwrap(api.put(`${path}/${id}`, body)),
  remove: (id) => unwrap(api.delete(`${path}/${id}`)),
})

export const zonesApi = resource('/zones')
export const bannersApi = { ...resource('/banners'), options: () => unwrap(api.get('/banner-options')) }
export const faqsApi = resource('/faqs')
export const legalApi = resource('/legal-pages')

export const mediaApi = {
  list: (params) => unwrap(api.get('/media', { params })),
  remove: (id) => unwrap(api.delete(`/media/${id}`)),
  upload: (file) => {
    const body = new FormData()
    body.append('file', file)
    return unwrap(api.post('/media', body))
  },
}

export const enquiriesApi = {
  list: (params) => unwrap(api.get('/enquiries', { params })),
  update: (id, body) => unwrap(api.patch(`/enquiries/${id}`, body)),
}

/* ------------------------------------------------------------ Phase 3 */

/** Catalogue lists by key: doctors, medicines, lab-tests, hospitals, … (see backend config/catalogRegistry.js). */
export const catalogApi = (key) => resource(`/catalog/${key}`)
export const catalogMediaApi = {
  upload: (file) => {
    const body = new FormData()
    body.append('file', file)
    return unwrap(api.post('/catalog-media', body))
  },
}

/* ------------------------------------------------------------ Phase 4 */

export const partnersApi = {
  list: (params) => unwrap(api.get('/partners', { params })),
  get: (id) => unwrap(api.get(`/partners/${id}`)),
  review: (id, body) => unwrap(api.post(`/partners/${id}/review`, body)),
  reviewDocument: (id, type, body) => unwrap(api.post(`/partners/${id}/documents/${type}/review`, body)),
  /** KYC files are served same-origin with the admin cookie. */
  fileUrl: (fileId) => `${api.defaults.baseURL}/files/${fileId}`,
}
export const kycDocTypesApi = resource('/kyc-doc-types')

/** Customers' Ayushman (PM-JAY) cards, reviewed in the KYC queue. */
export const ayushmanApi = {
  list: (params) => unwrap(api.get('/ayushman', { params })),
  get: (id) => unwrap(api.get(`/ayushman/${id}`)),
  review: (id, body) => unwrap(api.post(`/ayushman/${id}/review`, body)),
  /** The card image is served same-origin with the admin cookie. */
  fileUrl: (fileId) => `${api.defaults.baseURL}/files/${fileId}`,
}

/* ------------------------------------------------------------ Phase 5 */

export const operationsApi = {
  live: () => unwrap(api.get('/operations/live')),
  /** SOS trips from the User app's emergency button: live ones first, plus the last 24 h. */
  emergency: () => unwrap(api.get('/operations/emergency')),
  list: (params) => unwrap(api.get('/bookings/ambulance', { params })),
  get: (id) => unwrap(api.get(`/bookings/ambulance/${id}`)),
  assign: (id, driverId) => unwrap(api.post(`/bookings/ambulance/${id}/assign`, { driverId })),
  cancel: (id, reason) => unwrap(api.post(`/bookings/ambulance/${id}/cancel`, { reason })),
}

/* ------------------------------------------------------------ Phase 7 */

/** In-app calls about a booking (one id, or several joined with commas). */
export const callsApi = {
  forBooking: (ids) => unwrap(api.get('/calls', { params: { booking: ids } })),
}

export const medicineOrdersApi = {
  list: (params) => unwrap(api.get('/bookings/medicine', { params })),
  get: (id) => unwrap(api.get(`/bookings/medicine/${id}`)),
  cancel: (id, reason) => unwrap(api.post(`/bookings/medicine/${id}/cancel`, { reason })),
  retry: (id) => unwrap(api.post(`/bookings/medicine/${id}/retry`)),
}

/* ------------------------------------------------------------ Phase 8 */

export const nursingBookingsApi = {
  list: (params) => unwrap(api.get('/bookings/nursing', { params })),
  get: (id) => unwrap(api.get(`/bookings/nursing/${id}`)),
  cancel: (id, reason) => unwrap(api.post(`/bookings/nursing/${id}/cancel`, { reason })),
  retry: (id) => unwrap(api.post(`/bookings/nursing/${id}/retry`)),
  moderate: (id, body) => unwrap(api.post(`/bookings/nursing/${id}/review`, body)),
}

/* ------------------------------------------------------------ Phase 9 */

export const labBookingsApi = {
  list: (params) => unwrap(api.get('/bookings/lab', { params })),
  get: (id) => unwrap(api.get(`/bookings/lab/${id}`)),
  assign: (id, body) => unwrap(api.post(`/bookings/lab/${id}/assign`, body)),
  collected: (id) => unwrap(api.post(`/bookings/lab/${id}/collected`)),
  processing: (id) => unwrap(api.post(`/bookings/lab/${id}/processing`)),
  uploadReport: (id, file, note) => {
    const body = new FormData()
    body.append('file', file)
    if (note) body.append('note', note)
    return unwrap(api.post(`/bookings/lab/${id}/report`, body))
  },
  cash: (id) => unwrap(api.post(`/bookings/lab/${id}/cash`)),
  cancel: (id, reason) => unwrap(api.post(`/bookings/lab/${id}/cancel`, { reason })),
  sendToLab: (id, code) => unwrap(api.post(`/bookings/lab/${id}/send-to-lab`, { code })),
}
export const doctorAppointmentsApi = {
  list: (params) => unwrap(api.get('/bookings/doctor', { params })),
  get: (id) => unwrap(api.get(`/bookings/doctor/${id}`)),
  close: (id, body) => unwrap(api.post(`/bookings/doctor/${id}/close`, body)),
  cash: (id) => unwrap(api.post(`/bookings/doctor/${id}/cash`)),
  cancel: (id, reason) => unwrap(api.post(`/bookings/doctor/${id}/cancel`, { reason })),
}
export const bloodRequestsApi = {
  list: (params) => unwrap(api.get('/bookings/blood', { params })),
  get: (id) => unwrap(api.get(`/bookings/blood/${id}`)),
  respond: (id, body) => unwrap(api.post(`/bookings/blood/${id}/respond`, body)),
  collected: (id) => unwrap(api.post(`/bookings/blood/${id}/collected`)),
  cancel: (id, reason) => unwrap(api.post(`/bookings/blood/${id}/cancel`, { reason })),
}
export const hospitalRequestsApi = {
  list: (params) => unwrap(api.get('/bookings/hospital', { params })),
  get: (id) => unwrap(api.get(`/bookings/hospital/${id}`)),
  cancel: (id, reason) => unwrap(api.post(`/bookings/hospital/${id}/cancel`, { reason })),
}
export const membershipsApi = {
  list: (params) => unwrap(api.get('/memberships', { params })),
  cancel: (id, reason) => unwrap(api.post(`/memberships/${id}/cancel`, { reason })),
}

/* ------------------------------------------------------------ Phase 10 */

const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString()
export const notificationsApi = {
  templates: () => unwrap(api.get('/notification-templates')),
  updateTemplate: (key, body) => unwrap(api.put(`/notification-templates/${key}`, body)),
  resetTemplate: (key) => unwrap(api.delete(`/notification-templates/${key}`)),
  campaigns: (params) => unwrap(api.get('/campaigns', { params })),
  preview: (body) => unwrap(api.post('/campaigns/preview', body)),
  send: (body) => unwrap(api.post('/campaigns', body)),
}
export const supportApi = {
  list: (params) => unwrap(api.get('/support/tickets', { params })),
  get: (id) => unwrap(api.get(`/support/tickets/${id}`)),
  reply: (id, body) => unwrap(api.post(`/support/tickets/${id}/reply`, body)),
  update: (id, body) => unwrap(api.patch(`/support/tickets/${id}`, body)),
}
export const reportsApi = {
  summary: (params) => unwrap(api.get('/reports/summary', { params })),
  /** Same-origin link; the admin cookie authorises the download. */
  exportUrl: (dataset, params) => `${api.defaults.baseURL}/reports/export/${dataset}?${qs(params)}`,
}
/** Partner panels (lab / blood bank / hospital staff). */
export const panelApi = {
  bloodRequests: (params) => unwrap(api.get('/panel/blood/requests', { params })),
  bloodRequest: (id) => unwrap(api.get(`/panel/blood/requests/${id}`)),
  bloodRespond: (id, body) => unwrap(api.post(`/panel/blood/requests/${id}/respond`, body)),
  bloodCollected: (id) => unwrap(api.post(`/panel/blood/requests/${id}/collected`)),
  stock: () => unwrap(api.get('/panel/blood/stock')),
  updateStock: (body) => unwrap(api.put('/panel/blood/stock', body)),
  labBookings: (params) => unwrap(api.get('/panel/lab/bookings', { params })),
  labBooking: (id) => unwrap(api.get(`/panel/lab/bookings/${id}`)),
  labProcessing: (id) => unwrap(api.post(`/panel/lab/bookings/${id}/processing`)),
  labReport: (id, file, note) => {
    const body = new FormData()
    body.append('file', file)
    if (note) body.append('note', note)
    return unwrap(api.post(`/panel/lab/bookings/${id}/report`, body))
  },
  labReportUrl: (id) => `${api.defaults.baseURL}/panel/lab/bookings/${id}/report`,
  hospitalRequests: (params) => unwrap(api.get('/panel/hospital/requests', { params })),
  hospitalRequest: (id) => unwrap(api.get(`/panel/hospital/requests/${id}`)),
  hospitalRespond: (id, body) => unwrap(api.post(`/panel/hospital/requests/${id}/respond`, body)),
  hospitalAdmitted: (id) => unwrap(api.post(`/panel/hospital/requests/${id}/admitted`)),
  hospitalCompleted: (id) => unwrap(api.post(`/panel/hospital/requests/${id}/complete`)),
  beds: () => unwrap(api.get('/panel/hospital/beds')),
  updateBeds: (body) => unwrap(api.put('/panel/hospital/beds', body)),
}

/* ------------------------------------------------------------ Phase 6 */

export const commissionApi = {
  list: () => unwrap(api.get('/commission-rules')),
  create: (body) => unwrap(api.post('/commission-rules', body)),
  update: (id, body) => unwrap(api.put(`/commission-rules/${id}`, body)),
  remove: (id) => unwrap(api.delete(`/commission-rules/${id}`)),
}
export const paymentsApi = {
  list: (params) => unwrap(api.get('/payments', { params })),
  refund: (id, body) => unwrap(api.post(`/payments/${id}/refund`, body)),
  balances: (params) => unwrap(api.get('/balances', { params })),
  ledger: (userId) => unwrap(api.get(`/balances/${userId}`)),
  adjust: (userId, body) => unwrap(api.post(`/balances/${userId}/adjust`, body)),
  payouts: (params) => unwrap(api.get('/payouts', { params })),
  createPayout: (body) => unwrap(api.post('/payouts', body)),
  markPaid: (id, reference) => unwrap(api.post(`/payouts/${id}/paid`, { reference })),
  cancelPayout: (id) => unwrap(api.post(`/payouts/${id}/cancel`)),
}
export const couponsApi = {
  ...resource('/coupons'),
  redemptions: (id) => unwrap(api.get(`/coupons/${id}/redemptions`)),
}
