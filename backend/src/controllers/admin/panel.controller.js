import LabBooking from '../../models/bookings/LabBooking.js'
import BloodRequest from '../../models/bookings/BloodRequest.js'
import HospitalRequest, { HOSPITAL_REQUEST_STATUSES, HOSPITAL_URGENCY } from '../../models/bookings/HospitalRequest.js'
import { BloodBank, Hospital } from '../../models/catalog/index.js'
import { advance as labAdvance } from '../../services/lab.service.js'
import { markCollected, respond } from '../../services/blood.service.js'
import { advance as hospitalAdvance, respond as hospitalRespondSvc } from '../../services/hospitalRequest.service.js'
import { Partner } from '../../models/partners/index.js'
import { storePrivateFile, sendPrivateFile } from '../../services/partner.service.js'
import { audit } from '../../services/audit.service.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex, listMeta, parseListQuery } from '../../utils/pagination.js'

/**
 * Partner panels (Phase 10): lab and blood-bank staff work inside the admin
 * panel, limited to their own lab / bank (AdminUser.scope). Customers' phone
 * numbers stay hidden except a blood requester's contact, which the bank needs.
 */

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']

export const requireScope = (kind) => (req, res, next) => {
  if (req.admin?.scope?.kind !== kind || !req.admin.scope.code) {
    const who = { lab: 'partner laboratory staff', blood_bank: 'partner blood bank staff', hospital: 'partner hospital staff' }[kind] || 'partner staff'
    return next(new ApiError(403, `This page is for ${who}`, { code: 'NOT_PARTNER_STAFF' }))
  }
  next()
}

/* -------------------------------------------------------------- blood bank */

const bloodView = (r) => ({
  id: r._id,
  code: r.code,
  status: r.status,
  group: r.group,
  component: r.component,
  units: r.units,
  urgency: r.urgency,
  patient: r.patient,
  hospital: r.hospital,
  hasPrescription: r.hasPrescription,
  contactPhone: r.contactPhone,
  reservedUntil: r.reservedUntil,
  bankNote: r.bankNote,
  cancelReason: r.cancelReason,
  timeline: r.timeline,
  createdAt: r.createdAt,
})

async function ownRequest(req) {
  const r = await BloodRequest.findOne({ _id: req.params.id, 'bank.code': req.admin.scope.code })
  if (!r) throw new ApiError(404, 'Request not found')
  return r
}

export async function bloodRequests(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt'] })
  const filter = { 'bank.code': req.admin.scope.code }
  if (['pending', 'accepted', 'declined', 'collected', 'cancelled'].includes(req.query.status)) filter.status = req.query.status
  if (req.query.status === 'active') filter.status = { $in: ['pending', 'accepted'] }
  if (q.search) filter.$or = [{ code: new RegExp(escapeRegex(q.search), 'i') }, { patient: new RegExp(escapeRegex(q.search), 'i') }]
  const [items, total, pending] = await Promise.all([
    BloodRequest.find(filter).sort(req.query.sort ? q.sort : { status: 1, createdAt: -1 }).skip(q.skip).limit(q.limit),
    BloodRequest.countDocuments(filter),
    BloodRequest.countDocuments({ 'bank.code': req.admin.scope.code, status: 'pending' }),
  ])
  res.json({ success: true, data: items.map(bloodView), meta: { ...listMeta(q, total), pending } })
}

export async function bloodRequest(req, res) {
  res.json({ success: true, data: bloodView(await ownRequest(req)) })
}

export async function bloodRespond(req, res) {
  await ownRequest(req)
  const r = await respond(req.params.id, req.body)
  await audit(req, { action: `bloodbank.${req.body.decision}`, entity: 'BloodRequest', entityId: r._id, meta: { code: r.code, bank: req.admin.scope.code } })
  res.json({ success: true, data: bloodView(r) })
}

export async function bloodCollected(req, res) {
  await ownRequest(req)
  const r = await markCollected(req.params.id, { by: 'blood bank' })
  res.json({ success: true, data: bloodView(r) })
}

/** GET /admin/panel/blood/stock */
export async function stock(req, res) {
  const bank = await BloodBank.findOne({ code: req.admin.scope.code })
  if (!bank) throw new ApiError(404, 'Blood bank not found')
  const s = Object.fromEntries(bank.stock || [])
  res.json({ success: true, data: { name: bank.name, area: bank.area, city: bank.city, hours: bank.hours, stock: Object.fromEntries(BLOOD_GROUPS.map((g) => [g, s[g] ?? 0])), updatedAt: bank.updatedAt } })
}

/** PUT /admin/panel/blood/stock { stock: { 'A+': 12, ... } } — what customers see in the app. */
export async function updateStock(req, res) {
  const bank = await BloodBank.findOne({ code: req.admin.scope.code })
  if (!bank) throw new ApiError(404, 'Blood bank not found')
  const before = Object.fromEntries(bank.stock || [])
  for (const g of BLOOD_GROUPS) if (req.body.stock[g] != null) bank.stock.set(g, req.body.stock[g])
  await bank.save()
  await audit(req, { action: 'bloodbank.stock', entity: 'BloodBank', entityId: bank._id, before, after: Object.fromEntries(bank.stock) })
  return stock(req, res)
}

/* -------------------------------------------------------------- hospital */

const hospitalView = (r) => ({
  id: r._id,
  code: r.code,
  status: r.status,
  patient: r.patient,
  ayushman: r.ayushman,
  speciality: r.speciality,
  reason: r.reason,
  preferredDate: r.preferredDate,
  urgency: r.urgency,
  contactPhone: r.contactPhone,
  response: r.response?.respondedAt ? r.response : null,
  declineReason: r.declineReason,
  cancelReason: r.cancelReason,
  admittedAt: r.admittedAt,
  timeline: r.timeline,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
})

/** The hospital this staff login is scoped to, and the partner that owns it. */
async function scopedHospitalPartner(req) {
  const hospital = await Hospital.findOne({ code: req.admin.scope.code })
  if (!hospital) throw new ApiError(404, 'Hospital not found')
  if (!hospital.partner) throw new ApiError(404, 'This hospital does not have a panel account yet')
  const partner = await Partner.findById(hospital.partner).select('_id').lean()
  if (!partner) throw new ApiError(404, 'Hospital not found')
  return { hospital, partner }
}

async function ownAdmission(req) {
  const { partner } = await scopedHospitalPartner(req)
  const r = await HospitalRequest.findOne({ _id: req.params.id, partner: partner._id })
  if (!r) throw new ApiError(404, 'Request not found')
  return { r, partner }
}

export async function hospitalRequests(req, res) {
  const { partner } = await scopedHospitalPartner(req)
  const q = parseListQuery(req.query, { allowedSort: ['createdAt'] })
  const filter = { partner: partner._id }
  if (HOSPITAL_REQUEST_STATUSES.includes(req.query.status)) filter.status = req.query.status
  if (req.query.status === 'active') filter.status = { $in: ['pending', 'accepted', 'admitted'] }
  if (HOSPITAL_URGENCY.includes(req.query.urgency)) filter.urgency = req.query.urgency
  if (q.search) filter.$or = [{ code: new RegExp(escapeRegex(q.search), 'i') }, { 'patient.name': new RegExp(escapeRegex(q.search), 'i') }]
  const [items, total, pending] = await Promise.all([
    HospitalRequest.find(filter).sort(req.query.sort ? q.sort : { status: 1, createdAt: -1 }).skip(q.skip).limit(q.limit),
    HospitalRequest.countDocuments(filter),
    HospitalRequest.countDocuments({ partner: partner._id, status: 'pending' }),
  ])
  res.json({ success: true, data: items.map(hospitalView), meta: { ...listMeta(q, total), pending } })
}

export async function hospitalRequest(req, res) {
  const { r } = await ownAdmission(req)
  res.json({ success: true, data: hospitalView(r) })
}

export async function hospitalRespond(req, res) {
  const { partner } = await ownAdmission(req)
  const r = await hospitalRespondSvc(req.params.id, req.body, 'hospital', partner._id)
  await audit(req, { action: `hospital.${req.body.decision}`, entity: 'HospitalRequest', entityId: r._id, meta: { code: r.code, hospital: req.admin.scope.code } })
  res.json({ success: true, data: hospitalView(r) })
}

export async function hospitalAdmitted(req, res) {
  const { partner } = await ownAdmission(req)
  const r = await hospitalAdvance(req.params.id, 'admitted', { by: 'hospital', partnerId: partner._id })
  res.json({ success: true, data: hospitalView(r) })
}

export async function hospitalCompleted(req, res) {
  const { partner } = await ownAdmission(req)
  const r = await hospitalAdvance(req.params.id, 'completed', { by: 'hospital', partnerId: partner._id })
  res.json({ success: true, data: hospitalView(r) })
}

/** GET /admin/panel/hospital/beds */
export async function beds(req, res) {
  const { hospital } = await scopedHospitalPartner(req)
  res.json({ success: true, data: { name: hospital.name, accepting: hospital.accepting !== false, beds: hospital.beds?.toObject?.() ?? hospital.beds ?? { total: 0, available: 0, icu: 0 } } })
}

/** PUT /admin/panel/hospital/beds { total, available, icu } — what customers see in the app. */
export async function updateBeds(req, res) {
  const { hospital } = await scopedHospitalPartner(req)
  const before = hospital.beds?.toObject?.() ?? hospital.beds
  const { setBeds } = await import('../../services/hospital.service.js')
  await setBeds(hospital, req.body)
  await audit(req, { action: 'hospital.beds', entity: 'Hospital', entityId: hospital._id, before, after: hospital.beds })
  return beds(req, res)
}

/* -------------------------------------------------------------- laboratory */

const labView = (b) => ({
  id: b._id,
  code: b.code,
  status: b.status,
  items: b.items.map((i) => ({ test: i.test, name: i.name, sample: i.sample })),
  patient: { name: b.patient?.name, age: b.patient?.age, gender: b.patient?.gender },
  collectedAt: b.collectedAt,
  sentAt: b.lab?.sentAt,
  report: b.report?.file ? { file: b.report.file, note: b.report.note, uploadedAt: b.report.uploadedAt } : null,
  timeline: b.timeline,
})

async function ownSample(req) {
  const b = await LabBooking.findOne({ _id: req.params.id, 'lab.code': req.admin.scope.code })
  if (!b) throw new ApiError(404, 'Booking not found')
  return b
}

export async function labBookings(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt', 'collectedAt'] })
  const filter = { 'lab.code': req.admin.scope.code, status: { $ne: 'cancelled' } }
  if (['sample_collected', 'processing', 'report_ready'].includes(req.query.status)) filter.status = req.query.status
  if (req.query.status === 'active') filter.status = { $in: ['agent_assigned', 'sample_collected', 'processing'] }
  if (q.search) filter.$or = [{ code: new RegExp(escapeRegex(q.search), 'i') }, { 'patient.name': new RegExp(escapeRegex(q.search), 'i') }]
  const [items, total, waiting] = await Promise.all([
    LabBooking.find(filter).sort(q.sort).skip(q.skip).limit(q.limit),
    LabBooking.countDocuments(filter),
    LabBooking.countDocuments({ 'lab.code': req.admin.scope.code, status: { $in: ['sample_collected', 'processing'] } }),
  ])
  res.json({ success: true, data: items.map(labView), meta: { ...listMeta(q, total), waiting } })
}

export async function labBooking(req, res) {
  res.json({ success: true, data: labView(await ownSample(req)) })
}

export async function labProcessing(req, res) {
  await ownSample(req)
  const b = await labAdvance(req.params.id, 'processing', {}, req.admin.scope.name)
  res.json({ success: true, data: labView(b) })
}

export async function labReport(req, res) {
  const current = await ownSample(req)
  const file = await storePrivateFile(req.file, current.customer, 'lab_report')
  const b = await labAdvance(req.params.id, 'report', { report: { file: file._id, note: String(req.body.note || '').slice(0, 300), uploadedAt: new Date() } }, `report uploaded by ${req.admin.scope.name}`)
  await audit(req, { action: 'lab.report', entity: 'LabBooking', entityId: b._id, meta: { code: b.code, lab: req.admin.scope.code } })
  res.json({ success: true, data: labView(b) })
}

/** GET /admin/panel/lab/bookings/:id/report — the lab can open what it uploaded. */
export async function labReportFile(req, res) {
  const b = await ownSample(req)
  if (!b.report?.file) throw new ApiError(404, 'No report yet')
  await sendPrivateFile(res, b.report.file)
}
