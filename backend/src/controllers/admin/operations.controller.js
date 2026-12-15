import DoctorAppointment, {
  APPOINTMENT_STATUSES,
} from '../../models/bookings/DoctorAppointment.js'
import BloodRequest, { BLOOD_STATUSES } from '../../models/bookings/BloodRequest.js'
import HospitalRequest, {
  HOSPITAL_REQUEST_STATUSES,
} from '../../models/bookings/HospitalRequest.js'
import {
  cancelRequest as cancelHospital,
  requestOut as hospitalOut,
} from '../../services/hospitalRequest.service.js'
import {
  appointmentOut,
  cancelAppointment,
  closeAppointment,
} from '../../services/doctor.service.js'
import {
  cancelRequest as cancelBlood,
  markCollected as bloodCollected,
  requestOut as bloodOut,
  respond as bloodRespond,
} from '../../services/blood.service.js'
import LabBooking, { LAB_ACTIVE, LAB_STATUSES } from '../../models/bookings/LabBooking.js'
import Membership from '../../models/finance/Membership.js'
import {
  advance as labAdvance,
  bookingOut as labOut,
  cancelBooking as cancelLab,
} from '../../services/lab.service.js'
import { storePrivateFile } from '../../services/partner.service.js'
import { recordCashPayment } from '../../services/payments.service.js'
import NursingBooking, {
  NURSING_ACTIVE,
  NURSING_STATUSES,
} from '../../models/bookings/NursingBooking.js'
import {
  bookingOut as nursingOut,
  cancelBooking as cancelNursing,
  moderateReview,
  retryBooking as retryNursing,
} from '../../services/nursing.service.js'
import MedicineOrder, {
  MEDICINE_ACTIVE,
  MEDICINE_STATUSES,
} from '../../models/bookings/MedicineOrder.js'
import {
  cancelOrder as cancelMedicine,
  orderOut,
  retryOrder,
} from '../../services/medicine.service.js'
import AmbulanceBooking, {
  ACTIVE_STATUSES,
  AMBULANCE_STATUSES,
} from '../../models/bookings/AmbulanceBooking.js'
import DriverPresence from '../../models/partners/DriverPresence.js'
import { Partner } from '../../models/partners/index.js'
import { CustomerAccount, DriverAccount } from '../../models/auth/accounts.js'
import {
  adminAssign,
  bookingOut,
  cancelBooking,
} from '../../services/dispatch.service.js'
import { audit } from '../../services/audit.service.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex, listMeta, parseListQuery } from '../../utils/pagination.js'

const withCustomer = (q) => q.populate('customer', 'name phone')

/** GET /api/v1/admin/operations/live — active ambulance trips + online drivers for the live board. */
export async function live(req, res) {
  const [bookings, presences] = await Promise.all([
    withCustomer(
      AmbulanceBooking.find({ status: { $in: [...ACTIVE_STATUSES, 'no_driver'] } }).sort({
        createdAt: 1,
      })
    ),
    DriverPresence.find({ online: true }).lean(),
  ])
  const partners = await Partner.find({ _id: { $in: presences.map((p) => p.partner) } })
    .select('displayName details.vehicle status user')
    .lean()
  const users = await DriverAccount.find({ _id: { $in: presences.map((p) => p.user) } })
    .select('phone')
    .lean()
  const byPartner = new Map(partners.map((p) => [String(p._id), p]))
  const phones = new Map(users.map((u) => [String(u._id), u.phone]))
  res.json({
    success: true,
    data: {
      bookings: bookings.map((b) => bookingOut(b, 'admin')),
      drivers: presences.map((p) => {
        const partner = byPartner.get(String(p.partner))
        return {
          user: p.user,
          name: partner?.displayName,
          phone: phones.get(String(p.user)),
          plate: partner?.details?.vehicle?.plate,
          ambulanceType: p.ambulanceType,
          location: p.location,
          locationAt: p.locationAt,
          busyWith: p.busyWith,
          onlineSince: p.onlineSince,
        }
      }),
    },
  })
}

/**
 * GET /api/v1/admin/operations/emergency — the SOS board.
 * Every emergency-button trip that is still running, plus the ones that closed
 * in the last 24 hours, oldest first: the one waiting longest needs help first.
 */
export async function emergency(req, res) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const bookings = await withCustomer(
    AmbulanceBooking.find({
      emergency: true,
      $or: [
        { status: { $in: [...ACTIVE_STATUSES, 'no_driver'] } },
        { createdAt: { $gte: since } },
      ],
    }).sort({ createdAt: 1 })
  )
  const now = Date.now()
  res.json({
    success: true,
    data: bookings.map((b) => {
      const out = bookingOut(b, 'admin')
      const alerted = b.broadcast?.drivers || []
      return {
        ...out,
        waitingSeconds: ['searching', 'no_driver'].includes(b.status)
          ? Math.round((now - b.createdAt) / 1000)
          : null,
        broadcast: {
          alerted: alerted.length,
          declined: alerted.filter((d) => d.response === 'declined').length,
          live: b.broadcast?.expiresAt > new Date(),
          expiresAt: b.broadcast?.expiresAt ?? null,
        },
      }
    }),
  })
}

/** GET /api/v1/admin/bookings/ambulance?status&search&from&to */
export async function list(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt'] })
  const filter = {}
  if (AMBULANCE_STATUSES.includes(req.query.status)) filter.status = req.query.status
  if (req.query.status === 'active') filter.status = { $in: ACTIVE_STATUSES }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    filter.$or = [
      { code: rx },
      { 'patient.name': rx },
      { 'pickup.address': rx },
      { 'hospital.name': rx },
      { 'driverSnapshot.name': rx },
      { 'driverSnapshot.plate': rx },
    ]
  }
  const [items, total] = await Promise.all([
    withCustomer(AmbulanceBooking.find(filter).sort(q.sort).skip(q.skip).limit(q.limit)),
    AmbulanceBooking.countDocuments(filter),
  ])
  res.json({
    success: true,
    data: items.map((b) => bookingOut(b, 'admin')),
    meta: listMeta(q, total),
  })
}

/** GET /api/v1/admin/bookings/ambulance/:id */
export async function getOne(req, res) {
  const b = await withCustomer(AmbulanceBooking.findById(req.params.id)).populate(
    'offers.driver',
    'name phone'
  )
  if (!b) throw new ApiError(404, 'Booking not found')
  res.json({ success: true, data: bookingOut(b, 'admin') })
}

/** POST /api/v1/admin/bookings/ambulance/:id/assign  { driverId } */
export async function assign(req, res) {
  const b = await adminAssign(req.params.id, req.body.driverId)
  await audit(req, {
    action: 'operations.assign',
    entity: 'AmbulanceBooking',
    entityId: b._id,
    meta: { code: b.code, driver: req.body.driverId },
  })
  res.json({ success: true, data: bookingOut(b, 'admin') })
}

/** POST /api/v1/admin/bookings/ambulance/:id/cancel  { reason } */
export async function cancel(req, res) {
  const b = await cancelBooking(req.params.id, { by: 'admin', reason: req.body.reason })
  await audit(req, {
    action: 'operations.cancel',
    entity: 'AmbulanceBooking',
    entityId: b._id,
    meta: { code: b.code, reason: req.body.reason },
  })
  res.json({ success: true, data: bookingOut(b, 'admin') })
}

/* ------------------------------------------------------------ medicine orders (Phase 7) */

/** GET /api/v1/admin/bookings/medicine?status&search */
export async function listMedicine(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt'] })
  const filter = {}
  if (MEDICINE_STATUSES.includes(req.query.status)) filter.status = req.query.status
  if (req.query.status === 'active') filter.status = { $in: MEDICINE_ACTIVE }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    filter.$or = [
      { code: rx },
      { 'items.name': rx },
      { 'address.line': rx },
      { 'vendorSnapshot.name': rx },
    ]
  }
  const [items, total] = await Promise.all([
    withCustomer(MedicineOrder.find(filter).sort(q.sort).skip(q.skip).limit(q.limit)),
    MedicineOrder.countDocuments(filter),
  ])
  res.json({
    success: true,
    data: items.map((o) => orderOut(o, 'admin')),
    meta: listMeta(q, total),
  })
}

export async function getMedicine(req, res) {
  const o = await withCustomer(MedicineOrder.findById(req.params.id))
    .populate('offers.vendor', 'name phone')
    .populate({
      path: 'delivery',
      populate: { path: 'offers.rider', select: 'name phone' },
    })
  if (!o) throw new ApiError(404, 'Order not found')
  res.json({ success: true, data: orderOut(o, 'admin') })
}

export async function cancelMedicineOrder(req, res) {
  const o = await cancelMedicine(req.params.id, { by: 'admin', reason: req.body.reason })
  await audit(req, {
    action: 'operations.medicine_cancel',
    entity: 'MedicineOrder',
    entityId: o._id,
    meta: { code: o.code, reason: req.body.reason },
  })
  res.json({ success: true, data: orderOut(o, 'admin') })
}

export async function retryMedicineOrder(req, res) {
  const o = await retryOrder(req.params.id)
  await audit(req, {
    action: 'operations.medicine_retry',
    entity: 'MedicineOrder',
    entityId: o._id,
    meta: { code: o.code },
  })
  res.json({ success: true, data: orderOut(o, 'admin') })
}

/* ------------------------------------------------------------ nursing bookings (Phase 8) */

/** GET /api/v1/admin/bookings/nursing?status&search */
export async function listNursing(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt', 'startAt'] })
  const filter = {}
  if (NURSING_STATUSES.includes(req.query.status)) filter.status = req.query.status
  if (req.query.status === 'active') filter.status = { $in: NURSING_ACTIVE }
  if (req.query.status === 'reviews') filter['rating.stars'] = { $exists: true }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    filter.$or = [
      { code: rx },
      { 'patient.name': rx },
      { 'service.name': rx },
      { 'address.line': rx },
      { 'caretakerSnapshot.name': rx },
    ]
  }
  const [items, total] = await Promise.all([
    withCustomer(NursingBooking.find(filter).sort(q.sort).skip(q.skip).limit(q.limit)),
    NursingBooking.countDocuments(filter),
  ])
  res.json({
    success: true,
    data: items.map((b) => nursingOut(b, 'admin')),
    meta: listMeta(q, total),
  })
}

export async function getNursing(req, res) {
  const b = await withCustomer(NursingBooking.findById(req.params.id)).populate(
    'offers.caretaker',
    'name phone'
  )
  if (!b) throw new ApiError(404, 'Booking not found')
  res.json({ success: true, data: nursingOut(b, 'admin') })
}

export async function cancelNursingBooking(req, res) {
  const b = await cancelNursing(req.params.id, { by: 'admin', reason: req.body.reason })
  await audit(req, {
    action: 'operations.nursing_cancel',
    entity: 'NursingBooking',
    entityId: b._id,
    meta: { code: b.code, reason: req.body.reason },
  })
  res.json({ success: true, data: nursingOut(b, 'admin') })
}

export async function retryNursingBooking(req, res) {
  const b = await retryNursing(req.params.id)
  await audit(req, {
    action: 'operations.nursing_retry',
    entity: 'NursingBooking',
    entityId: b._id,
    meta: { code: b.code },
  })
  res.json({ success: true, data: nursingOut(b, 'admin') })
}

/** POST /api/v1/admin/bookings/nursing/:id/review { hidden, reason } — review moderation. */
export async function moderateNursingReview(req, res) {
  const b = await moderateReview(req.params.id, req.body)
  await audit(req, {
    action: req.body.hidden ? 'reviews.hide' : 'reviews.show',
    entity: 'NursingBooking',
    entityId: b._id,
    meta: { code: b.code, reason: req.body.reason },
  })
  res.json({ success: true, data: nursingOut(b, 'admin') })
}

/* ------------------------------------------------------------ lab bookings (Phase 9) */

/** GET /api/v1/admin/bookings/lab?status&search&date */
export async function listLab(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt', 'slotDate'] })
  const filter = {}
  if (LAB_STATUSES.includes(req.query.status)) filter.status = req.query.status
  if (req.query.status === 'active') filter.status = { $in: LAB_ACTIVE }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')))
    filter.slotDate = req.query.date
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    filter.$or = [
      { code: rx },
      { 'patient.name': rx },
      { 'items.name': rx },
      { 'address.line': rx },
      { 'agent.name': rx },
    ]
  }
  const [items, total] = await Promise.all([
    withCustomer(LabBooking.find(filter).sort(q.sort).skip(q.skip).limit(q.limit)),
    LabBooking.countDocuments(filter),
  ])
  res.json({
    success: true,
    data: items.map((b) => labOut(b, 'admin')),
    meta: listMeta(q, total),
  })
}

export async function getLab(req, res) {
  const b = await withCustomer(LabBooking.findById(req.params.id))
  if (!b) throw new ApiError(404, 'Booking not found')
  res.json({ success: true, data: labOut(b, 'admin') })
}

const labStep = (action, build, note) => async (req, res) => {
  const b = await labAdvance(
    req.params.id,
    action,
    await build(req),
    typeof note === 'function' ? note(req) : note
  )
  await audit(req, {
    action: `operations.lab_${action}`,
    entity: 'LabBooking',
    entityId: b._id,
    meta: { code: b.code },
  })
  res.json({ success: true, data: labOut(b, 'admin') })
}
export const assignLabAgent = labStep(
  'assign',
  (req) => ({
    agent: { name: req.body.name, phone: req.body.phone, assignedAt: new Date() },
  }),
  (req) => req.body.name
)
export const labCollected = labStep('collected', () => ({ collectedAt: new Date() }))
export const labProcessing = labStep('processing', () => ({}))

/** POST /api/v1/admin/bookings/lab/:id/report (multipart `file`, optional `note`) — the customer can then open it. */
export async function uploadLabReport(req, res) {
  const current = await LabBooking.findById(req.params.id).select('customer').lean()
  if (!current) throw new ApiError(404, 'Booking not found')
  const file = await storePrivateFile(req.file, current.customer, 'lab_report')
  const b = await labAdvance(
    req.params.id,
    'report',
    {
      report: {
        file: file._id,
        note: String(req.body.note || '').slice(0, 300),
        uploadedAt: new Date(),
      },
    },
    'report uploaded'
  )
  await audit(req, {
    action: 'operations.lab_report',
    entity: 'LabBooking',
    entityId: b._id,
    meta: { code: b.code },
  })
  res.json({ success: true, data: labOut(b, 'admin') })
}

/** POST /api/v1/admin/bookings/lab/:id/cash — the agent collected cash. */
export async function labCash(req, res) {
  const b = await LabBooking.findById(req.params.id)
  if (!b) throw new ApiError(404, 'Booking not found')
  if (b.status === 'cancelled') throw new ApiError(409, 'This booking was cancelled')
  await recordCashPayment({
    customerId: b.customer,
    service: 'lab',
    bookingId: b._id,
    bookingCode: b.code,
    amount: b.totals.total,
    collectedBy: req.admin._id,
    collectedByRole: 'admin',
  })
  await audit(req, {
    action: 'operations.lab_cash',
    entity: 'LabBooking',
    entityId: b._id,
    meta: { code: b.code, amount: b.totals.total },
  })
  res.json({
    success: true,
    data: labOut(await withCustomer(LabBooking.findById(b._id)), 'admin'),
  })
}

export async function cancelLabBooking(req, res) {
  const b = await cancelLab(req.params.id, { by: 'admin', reason: req.body.reason })
  await audit(req, {
    action: 'operations.lab_cancel',
    entity: 'LabBooking',
    entityId: b._id,
    meta: { code: b.code, reason: req.body.reason },
  })
  res.json({ success: true, data: labOut(b, 'admin') })
}

/* ------------------------------------------------------------ members (Phase 9) */

/** GET /api/v1/admin/memberships?status&expiring=days&search */
export async function listMemberships(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt', 'validTill'] })
  const filter = { status: { $ne: 'pending' } }
  if (['active', 'expired', 'cancelled'].includes(req.query.status))
    filter.status = req.query.status
  const days = Number(req.query.expiring)
  if (days > 0)
    Object.assign(filter, {
      status: 'active',
      validTill: { $gte: new Date(), $lte: new Date(Date.now() + days * 86400000) },
    })
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    const users = await CustomerAccount.find({ $or: [{ phone: rx }, { name: rx }] })
      .select('_id')
      .limit(50)
      .lean()
    filter.$or = [
      { memberId: rx },
      { 'members.name': rx },
      { customer: { $in: users.map((u) => u._id) } },
    ]
  }
  const [items, total, active] = await Promise.all([
    Membership.find(filter)
      .sort(q.sort)
      .skip(q.skip)
      .limit(q.limit)
      .populate('customer', 'name phone')
      .lean(),
    Membership.countDocuments(filter),
    Membership.countDocuments({ status: 'active', validTill: { $gte: new Date() } }),
  ])
  res.json({
    success: true,
    data: items.map((m) => ({ ...m, id: m._id })),
    meta: { ...listMeta(q, total), active },
  })
}

/** POST /api/v1/admin/memberships/:id/cancel { reason } */
export async function cancelMembership(req, res) {
  const m = await Membership.findOneAndUpdate(
    { _id: req.params.id, status: 'active' },
    { status: 'cancelled', cancelledAt: new Date(), cancelReason: req.body.reason },
    { returnDocument: 'after' }
  )
  if (!m) throw new ApiError(409, 'Only active memberships can be cancelled')
  await audit(req, {
    action: 'memberships.cancel',
    entity: 'Membership',
    entityId: m._id,
    meta: { memberId: m.memberId, reason: req.body.reason },
  })
  res.json({ success: true, data: { ...m.toObject(), id: m._id } })
}

/* ------------------------------------------------------------ doctor appointments & blood (Phase 9) */

export async function listDoctor(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt', 'startAt'] })
  const filter = {}
  if (APPOINTMENT_STATUSES.includes(req.query.status)) filter.status = req.query.status
  if (req.query.status === 'active') filter.status = 'booked'
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')))
    filter.date = req.query.date
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    filter.$or = [{ code: rx }, { 'patient.name': rx }, { 'doctor.name': rx }]
  }
  const [items, total] = await Promise.all([
    withCustomer(DoctorAppointment.find(filter).sort(q.sort).skip(q.skip).limit(q.limit)),
    DoctorAppointment.countDocuments(filter),
  ])
  res.json({
    success: true,
    data: items.map((a) => appointmentOut(a, 'admin')),
    meta: listMeta(q, total),
  })
}
export async function getDoctor(req, res) {
  const a = await withCustomer(DoctorAppointment.findById(req.params.id))
  if (!a) throw new ApiError(404, 'Appointment not found')
  res.json({ success: true, data: appointmentOut(a, 'admin') })
}
export async function closeDoctor(req, res) {
  const a = await closeAppointment(req.params.id, req.body)
  await audit(req, {
    action: `operations.doctor_${req.body.outcome}`,
    entity: 'DoctorAppointment',
    entityId: a._id,
    meta: { code: a.code },
  })
  res.json({ success: true, data: appointmentOut(a, 'admin') })
}
export async function doctorCash(req, res) {
  const a = await DoctorAppointment.findById(req.params.id)
  if (!a) throw new ApiError(404, 'Appointment not found')
  if (a.status === 'cancelled') throw new ApiError(409, 'This appointment was cancelled')
  await recordCashPayment({
    customerId: a.customer,
    service: 'doctor',
    bookingId: a._id,
    bookingCode: a.code,
    amount: a.total,
    collectedBy: req.admin._id,
    collectedByRole: 'admin',
  })
  await audit(req, {
    action: 'operations.doctor_cash',
    entity: 'DoctorAppointment',
    entityId: a._id,
    meta: { code: a.code, amount: a.total },
  })
  res.json({
    success: true,
    data: appointmentOut(await withCustomer(DoctorAppointment.findById(a._id)), 'admin'),
  })
}
export async function cancelDoctor(req, res) {
  const a = await cancelAppointment(req.params.id, {
    by: 'admin',
    reason: req.body.reason,
  })
  await audit(req, {
    action: 'operations.doctor_cancel',
    entity: 'DoctorAppointment',
    entityId: a._id,
    meta: { code: a.code, reason: req.body.reason },
  })
  res.json({ success: true, data: appointmentOut(a, 'admin') })
}

export async function listBlood(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt'] })
  const filter = {}
  if (BLOOD_STATUSES.includes(req.query.status)) filter.status = req.query.status
  if (req.query.status === 'active') filter.status = { $in: ['pending', 'accepted'] }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    filter.$or = [
      { code: rx },
      { patient: rx },
      { hospital: rx },
      { 'bank.name': rx },
      { group: rx },
    ]
  }
  const [items, total] = await Promise.all([
    withCustomer(BloodRequest.find(filter).sort(q.sort).skip(q.skip).limit(q.limit)),
    BloodRequest.countDocuments(filter),
  ])
  res.json({
    success: true,
    data: items.map((r) => bloodOut(r, 'admin')),
    meta: listMeta(q, total),
  })
}
export async function getBlood(req, res) {
  const r = await withCustomer(BloodRequest.findById(req.params.id))
  if (!r) throw new ApiError(404, 'Request not found')
  res.json({ success: true, data: bloodOut(r, 'admin') })
}
export async function respondBlood(req, res) {
  const r = await bloodRespond(req.params.id, req.body)
  await audit(req, {
    action: `operations.blood_${req.body.decision}`,
    entity: 'BloodRequest',
    entityId: r._id,
    meta: { code: r.code, note: req.body.note },
  })
  res.json({ success: true, data: bloodOut(r, 'admin') })
}
export async function collectedBloodAdmin(req, res) {
  const r = await bloodCollected(req.params.id, { by: 'admin' })
  res.json({ success: true, data: bloodOut(r, 'admin') })
}
export async function cancelBloodAdmin(req, res) {
  const r = await cancelBlood(req.params.id, { by: 'admin', reason: req.body.reason })
  await audit(req, {
    action: 'operations.blood_cancel',
    entity: 'BloodRequest',
    entityId: r._id,
    meta: { code: r.code, reason: req.body.reason },
  })
  res.json({ success: true, data: bloodOut(r, 'admin') })
}

/* ------------------------------------------------- hospital admission requests */

/** GET /api/v1/admin/bookings/hospital?status&search — Ayushman admission requests. */
export async function listHospital(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt'] })
  const filter = {}
  if (HOSPITAL_REQUEST_STATUSES.includes(req.query.status))
    filter.status = req.query.status
  if (req.query.status === 'active')
    filter.status = { $in: ['pending', 'accepted', 'admitted'] }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    filter.$or = [
      { code: rx },
      { 'patient.name': rx },
      { 'hospitalSnapshot.name': rx },
      { speciality: rx },
      { 'ayushman.number': rx },
    ]
  }
  const [items, total] = await Promise.all([
    withCustomer(HospitalRequest.find(filter).sort(q.sort).skip(q.skip).limit(q.limit)),
    HospitalRequest.countDocuments(filter),
  ])
  res.json({
    success: true,
    data: items.map((r) => hospitalOut(r, 'admin')),
    meta: listMeta(q, total),
  })
}

export async function getHospital(req, res) {
  const r = await withCustomer(HospitalRequest.findById(req.params.id))
  if (!r) throw new ApiError(404, 'Request not found')
  res.json({ success: true, data: hospitalOut(r, 'admin') })
}

export async function cancelHospitalAdmin(req, res) {
  const r = await cancelHospital(req.params.id, { by: 'admin', reason: req.body.reason })
  await audit(req, {
    action: 'operations.hospital_cancel',
    entity: 'HospitalRequest',
    entityId: r._id,
    meta: { code: r.code, reason: req.body.reason },
  })
  res.json({ success: true, data: hospitalOut(r, 'admin') })
}

/** POST /api/v1/admin/bookings/lab/:id/send-to-lab { code } — after collection, choose the partner lab. */
export async function sendToLab(req, res) {
  const { Lab } = await import('../../models/catalog/index.js')
  const lab = await Lab.findOne({ code: req.body.code, active: true }).lean()
  if (!lab)
    throw ApiError.validation('Please correct the highlighted fields.', {
      code: 'Choose a laboratory',
    })
  const b = await LabBooking.findOneAndUpdate(
    {
      _id: req.params.id,
      status: { $in: ['agent_assigned', 'sample_collected', 'processing'] },
    },
    {
      lab: { code: lab.code, name: lab.name, sentAt: new Date() },
      $push: { timeline: { status: 'sent_to_lab', by: 'admin', note: lab.name } },
    },
    { returnDocument: 'after' }
  )
  if (!b)
    throw new ApiError(409, 'Send the sample to a lab after it has been collected', {
      code: 'STALE',
    })
  await audit(req, {
    action: 'operations.lab_send',
    entity: 'LabBooking',
    entityId: b._id,
    meta: { code: b.code, lab: lab.code },
  })
  res.json({
    success: true,
    data: labOut(await withCustomer(LabBooking.findById(b._id)), 'admin'),
  })
}
