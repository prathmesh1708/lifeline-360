import HospitalRequest from '../models/bookings/HospitalRequest.js'
import { Hospital } from '../models/catalog/index.js'
import { CustomerAccount } from '../models/auth/accounts.js'
import { CustomerDocument } from '../models/partners/index.js'
import { getSetting } from './settings.service.js'
import { emitToOps, emitToUser } from '../sockets/index.js'
import { ApiError } from '../utils/ApiError.js'
import { notify as notifyTemplate } from './notify.service.js'
import { partnerForHospital } from './hospital.service.js'
import { AYUSHMAN_TYPE } from './ayushman.service.js'

/**
 * Admission requests to Ayushman hospitals (see models/bookings/HospitalRequest.js).
 * The hospital answers from its panel; operations can watch and cancel.
 */

export function requestOut(r, viewer = 'customer') {
  const obj = r.toObject?.() ?? r
  if (viewer === 'admin') return { ...obj, id: obj._id }
  const base = {
    id: obj._id,
    code: obj.code,
    status: obj.status,
    hospital: obj.hospitalSnapshot,
    patient: obj.patient,
    speciality: obj.speciality,
    reason: obj.reason,
    preferredDate: obj.preferredDate,
    urgency: obj.urgency,
    contactPhone: obj.contactPhone,
    attachments: (obj.attachments || []).map(String),
    response: obj.response?.respondedAt ? obj.response : null,
    declineReason: obj.declineReason || '',
    cancelReason: obj.cancelReason || '',
    admittedAt: obj.admittedAt,
    timeline: obj.timeline,
    createdAt: obj.createdAt,
  }
  // The hospital's own panel also sees who the patient is and their card.
  if (viewer === 'hospital') return { ...base, ayushman: obj.ayushman, customerId: obj.customer }
  return { ...base, ayushman: { number: obj.ayushman?.number, verified: obj.ayushman?.verified } }
}

async function fanOut(r) {
  emitToUser(String(r.customer), 'hospital:update', requestOut(r))
  emitToOps('ops:hospital', { id: String(r._id), code: r.code, status: r.status, urgency: r.urgency })
  if (r.partner) {
    const owner = await ownerOfPartner(r.partner)
    if (owner) emitToUser(String(owner), 'hospitalpanel:update', { id: String(r._id), code: r.code, status: r.status, urgency: r.urgency })
    return owner
  }
  return null
}

async function ownerOfPartner(partnerId) {
  const { Partner } = await import('../models/partners/index.js')
  const p = await Partner.findById(partnerId).select('user').lean()
  return p?.user ?? null
}

async function newCode() {
  for (let i = 0; i < 10; i++) {
    const code = `LL-H-${Math.floor(10000 + Math.random() * 90000)}`
    if (!(await HospitalRequest.exists({ code }))) return code
  }
  throw new ApiError(500, 'Could not create a request code')
}

/**
 * Raise a request. The customer's Ayushman card must already be verified —
 * the one gate this whole feature exists for.
 */
export async function createRequest(customerId, hospitalId, input) {
  if ((await getSetting('service.ayushman.enabled')) === false) throw new ApiError(503, 'Hospital requests are paused right now.', { code: 'SERVICE_OFF' })

  const account = await CustomerAccount.findById(customerId).select('ayushman phone name').lean()
  if ((await getSetting('ayushman.requireVerifiedCard')) !== false) {
    if (account?.ayushman?.status !== 'verified') {
      throw new ApiError(403, 'Verify your Ayushman card first — it takes a photo of the card and a short review.', { code: 'AYUSHMAN_NOT_VERIFIED' })
    }
    // Approved, but the verification charge has not been settled. Without this
    // the fee could never be collected, since approval is the only thing the
    // customer is waiting for.
    if (account.ayushman.fee?.status === 'due') {
      // The amount is in the message, and the apps read the charge itself from
      // GET /app/ayushman — ApiError carries only `code` and `fieldErrors`.
      throw new ApiError(402, `Pay the ₹${account.ayushman.fee.amount} card verification charge to start sending admission requests.`, { code: 'AYUSHMAN_FEE_DUE' })
    }
  }

  const hospital = await Hospital.findOne({ _id: hospitalId, active: true }).lean()
  if (!hospital) throw ApiError.validation('Please correct the highlighted fields.', { hospital: 'Choose a hospital' })
  if (!hospital.ayushman) throw new ApiError(409, `${hospital.name} does not accept Ayushman cards.`, { code: 'NOT_EMPANELLED' })
  const partner = await partnerForHospital(hospital._id)
  if (!partner) {
    throw new ApiError(409, `${hospital.name} is not on Lifeline 360 yet — please call them directly.`, { code: 'NOT_REGISTERED' })
  }
  // The listing is what the customer saw, and the panel's switch keeps it in step.
  if (hospital.accepting === false) {
    throw new ApiError(409, `${hospital.name} isn’t taking admission requests right now. Please choose another hospital.`, { code: 'NOT_ACCEPTING' })
  }

  const card = await CustomerDocument.findOne({ user: customerId, type: AYUSHMAN_TYPE }).select('_id number holderName').lean()
  const r = await HospitalRequest.create({
    code: await newCode(),
    customer: customerId,
    hospital: hospital._id,
    hospitalSnapshot: { code: hospital.code, name: hospital.name, area: hospital.area, city: hospital.city, phone: hospital.phone, address: hospital.address },
    partner: partner._id,
    patient: input.patient,
    ayushman: {
      number: account?.ayushman?.number || card?.number || '',
      holderName: account?.ayushman?.holderName || card?.holderName || '',
      verified: account?.ayushman?.status === 'verified',
      documentId: card?._id,
    },
    speciality: input.speciality || '',
    reason: input.reason || '',
    preferredDate: input.preferredDate || '',
    urgency: input.urgency || 'Planned',
    contactPhone: input.contactPhone || account?.phone || '',
    attachments: input.attachments || [],
    timeline: [{ status: 'pending', by: 'customer' }],
  })
  const owner = await fanOut(r)
  if (owner) {
    notifyTemplate(
      'hospital.request_new',
      owner,
      { code: r.code, patient: r.patient?.name || 'A patient', speciality: r.speciality || 'treatment', urgency: r.urgency, date: r.preferredDate || 'as soon as possible' },
      { ref: { type: 'hospital', id: String(r._id) }, dedupeKey: `hospital.request_new:${r._id}` }
    )
  }
  return r
}

/** The hospital (its panel) or an admin for it: accept with details, or decline. */
export async function respond(id, { decision, message, admitDate, department, contactPerson, contactPhone, reason }, by = 'hospital', partnerId = null) {
  const r = await HospitalRequest.findOne({ _id: id, status: 'pending', ...(partnerId ? { partner: partnerId } : {}) })
  if (!r) throw new ApiError(409, 'Only pending requests can be answered', { code: 'STALE' })
  if (decision === 'accept') {
    r.status = 'accepted'
    r.response = { message: message || '', admitDate: admitDate || '', department: department || '', contactPerson: contactPerson || '', contactPhone: contactPhone || r.hospitalSnapshot?.phone || '', respondedAt: new Date() }
  } else {
    r.status = 'declined'
    r.declineReason = reason || ''
    r.response = { message: reason || '', respondedAt: new Date() }
  }
  r.timeline.push({ status: r.status, by, note: decision === 'accept' ? message : reason })
  await r.save()
  await fanOut(r)
  notifyTemplate(
    decision === 'accept' ? 'hospital.request_accepted' : 'hospital.request_declined',
    r.customer,
    { code: r.code, hospital: r.hospitalSnapshot?.name || 'The hospital', date: r.response?.admitDate || 'the agreed date', department: r.response?.department || '', reason: r.declineReason || '' },
    { ref: { type: 'hospital', id: String(r._id) }, dedupeKey: `hospital.${r.status}:${r._id}` }
  )
  return r
}

/** The hospital marks the patient admitted, then discharged/completed. */
export async function advance(id, to, { by = 'hospital', partnerId = null, note = '' } = {}) {
  const from = to === 'admitted' ? 'accepted' : 'admitted'
  const r = await HospitalRequest.findOne({ _id: id, status: from, ...(partnerId ? { partner: partnerId } : {}) })
  if (!r) throw new ApiError(409, to === 'admitted' ? 'Only accepted requests can be marked admitted' : 'Only admitted patients can be completed', { code: 'STALE' })
  r.status = to
  if (to === 'admitted') r.admittedAt = new Date()
  if (to === 'completed') r.dischargedAt = new Date()
  r.timeline.push({ status: to, by, note })
  await r.save()
  await fanOut(r)
  if (to === 'admitted') {
    notifyTemplate('hospital.admitted', r.customer, { code: r.code, hospital: r.hospitalSnapshot?.name || 'The hospital' }, { ref: { type: 'hospital', id: String(r._id) }, dedupeKey: `hospital.admitted:${r._id}` })
  }
  return r
}

/** Customer, hospital or admin, before the patient is admitted. */
export async function cancelRequest(id, { by, reason = '', customerId = null, partnerId = null }) {
  const r = await HospitalRequest.findOne({ _id: id, ...(customerId ? { customer: customerId } : {}), ...(partnerId ? { partner: partnerId } : {}) })
  if (!r) throw new ApiError(404, 'Request not found')
  if (!['pending', 'accepted'].includes(r.status)) throw new ApiError(409, 'This request is already closed', { code: 'NOT_CANCELLABLE' })
  r.status = 'cancelled'
  r.cancelledBy = by
  r.cancelReason = reason
  r.timeline.push({ status: 'cancelled', by, note: reason })
  await r.save()
  const owner = await fanOut(r)
  if (owner && by === 'customer') {
    notifyTemplate('hospital.request_cancelled', owner, { code: r.code, patient: r.patient?.name || 'The patient' }, { ref: { type: 'hospital', id: String(r._id) }, dedupeKey: `hospital.cancelled:${r._id}` })
  }
  return r
}
