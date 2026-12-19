import crypto from 'node:crypto'
import DoctorAppointment from '../models/bookings/DoctorAppointment.js'
import { Doctor } from '../models/catalog/index.js'
import { getSetting } from './settings.service.js'
import { memberDiscount } from './membership.service.js'
import { emitToOps, emitToUser } from '../sockets/index.js'
import { ApiError } from '../utils/ApiError.js'
import { bookingEvent } from './notify.service.js'

/**
 * Doctor consultations (Phase 9). Slots come from each doctor's consulting
 * days and hours in the catalogue (Admin → Catalogue → Doctors). Times are the
 * server's local time (set TZ=Asia/Kolkata on the server). Video consults get a
 * room on `doctor.videoBaseUrl`, shown to the customer shortly before the start
 * once paid.
 */

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const at = (date, hhmm) => {
  const [y, m, d] = date.split('-').map(Number)
  const [h, mi] = hhmm.split(':').map(Number)
  return new Date(y, m - 1, d, h, mi, 0, 0)
}

/** Every slot start ("HH:mm") on a date for this doctor, from their hours. */
function slotTimes(doc, date) {
  // Doctors saved before Phase 9 have no schedule yet: use the catalogue defaults.
  const days = doc.consultDays ?? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  if (!days.includes(DAY_KEYS[at(date, '00:00').getDay()])) return []
  const step = doc.slotMinutes || 15
  const out = []
  for (const range of String(doc.consultHours || '10:00-13:00, 17:00-20:00').split(',')) {
    const [from, to] = range.split('-').map((s) => s.trim())
    if (!from || !to) continue
    for (let t = at(date, from); t.getTime() + step * 60000 <= at(date, to).getTime(); t = new Date(t.getTime() + step * 60000)) out.push(`${pad(t.getHours())}:${pad(t.getMinutes())}`)
  }
  return out
}

/** Slots for a doctor on a date, grouped as the app shows them, with taken/past marked. */
export async function slotsFor(doctorCode, date) {
  const doc = await Doctor.findOne({ code: doctorCode, active: true }).lean()
  if (!doc) throw new ApiError(404, 'Doctor not found')
  const lead = Number((await getSetting('doctor.minLeadMinutes')) ?? 30) * 60000
  const taken = new Set((await DoctorAppointment.find({ 'doctor.code': doc.code, date, holdsSlot: true }).select('time').lean()).map((a) => a.time))
  const slots = slotTimes(doc, date).map((time) => ({ time, taken: taken.has(time) || at(date, time).getTime() < Date.now() + lead }))
  const group = (from, to) => slots.filter((s) => s.time >= from && s.time < to)
  return {
    doctor: { code: doc.code, name: doc.name, feeClinic: doc.feeClinic, feeVideo: doc.feeVideo, offersVideo: doc.offersVideo !== false, slotMinutes: doc.slotMinutes || 15 },
    groups: [
      { name: 'Morning', slots: group('00:00', '12:00') },
      { name: 'Afternoon', slots: group('12:00', '17:00') },
      { name: 'Evening', slots: group('17:00', '24:00') },
    ].filter((g) => g.slots.length),
  }
}

export function appointmentOut(a, viewer = 'customer') {
  if (viewer === 'admin') return { ...(a.toObject?.() ?? a), id: a._id }
  const showRoom = a.mode === 'video' && a.status === 'booked' && a.payment?.status === 'paid' && a.startAt.getTime() - Date.now() < 15 * 60000
  return {
    id: a._id,
    code: a.code,
    status: a.status,
    doctor: a.doctor,
    mode: a.mode,
    date: a.date,
    time: a.time,
    startAt: a.startAt,
    minutes: a.minutes,
    patient: a.patient,
    fee: a.fee,
    memberDiscount: a.memberDiscount,
    total: a.total,
    paymentMethod: a.paymentMethod,
    payment: a.payment?.status ? { status: a.payment.status, method: a.payment.method, amount: a.payment.amount } : null,
    videoUrl: showRoom ? a.videoRoom : undefined,
    videoOpensAt: a.mode === 'video' ? new Date(a.startAt.getTime() - 15 * 60000) : undefined,
    doctorNotes: a.doctorNotes || '',
    cancelReason: a.cancelReason,
    timeline: a.timeline,
    createdAt: a.createdAt,
  }
}

async function newCode() {
  for (let i = 0; i < 10; i++) {
    const code = `LL-D-${Math.floor(10000 + Math.random() * 90000)}`
    if (!(await DoctorAppointment.exists({ code }))) return code
  }
  throw new ApiError(500, 'Could not create a booking code')
}

export async function bookAppointment(customerId, input) {
  if ((await getSetting('service.doctor.enabled')) === false) throw new ApiError(503, 'Doctor bookings are paused right now.', { code: 'SERVICE_OFF' })
  const doc = await Doctor.findOne({ code: input.doctor, active: true }).lean()
  if (!doc) throw ApiError.validation('Please correct the highlighted fields.', { doctor: 'This doctor is no longer available' })
  if (input.mode === 'video' && doc.offersVideo === false) throw ApiError.validation('Please correct the highlighted fields.', { mode: 'This doctor sees patients in the clinic only' })
  const { groups } = await slotsFor(doc.code, input.date)
  const slot = groups.flatMap((g) => g.slots).find((s) => s.time === input.time)
  if (!slot || slot.taken) throw ApiError.validation('Please correct the highlighted fields.', { time: 'That time isn’t available — choose another slot' })
  const fee = input.mode === 'video' ? doc.feeVideo : doc.feeClinic
  const discount = await memberDiscount(customerId, 'doctor', fee)
  const startAt = at(input.date, input.time)
  try {
    const a = await DoctorAppointment.create({
      code: await newCode(),
      customer: customerId,
      doctor: { code: doc.code, name: doc.name, role: doc.role, clinic: doc.clinic, area: doc.area, city: doc.city },
      mode: input.mode,
      date: input.date,
      time: input.time,
      startAt,
      minutes: doc.slotMinutes || 15,
      patient: input.patient,
      fee,
      memberDiscount: discount,
      total: fee - discount,
      // Free consultation: settled already, so the video room opens without a payment.
      payment: fee - discount > 0 ? undefined : { status: 'paid', amount: 0 },
      // Video consults are paid in the app; clinic visits can be paid at the clinic.
      paymentMethod: input.mode === 'video' ? 'online' : input.paymentMethod,
      videoRoom: input.mode === 'video' ? `${String((await getSetting('doctor.videoBaseUrl')) || 'https://meet.jit.si/').replace(/\/?$/, '/')}lifeline360-${crypto.randomBytes(9).toString('base64url')}` : undefined,
      timeline: [{ status: 'booked', by: 'customer' }],
    })
    emitToOps('ops:doctor', { id: String(a._id), code: a.code, status: a.status })
    bookingEvent('doctor', a)
    return a
  } catch (err) {
    if (err.code === 11000 && err.keyPattern?.['doctor.code']) throw ApiError.validation('Please correct the highlighted fields.', { time: 'Someone just booked that time — choose another slot' })
    throw err
  }
}

/** Customer: up to `doctor.cancelBeforeMinutes` before the start. Admin: any booked appointment. */
export async function cancelAppointment(id, { by, reason = '', customerId }) {
  const a = await DoctorAppointment.findOne(customerId ? { _id: id, customer: customerId } : { _id: id })
  if (!a) throw new ApiError(404, 'Appointment not found')
  if (a.status !== 'booked') throw new ApiError(409, 'This appointment is already closed', { code: 'NOT_CANCELLABLE' })
  if (by === 'customer') {
    const before = Number((await getSetting('doctor.cancelBeforeMinutes')) ?? 60) * 60000
    if (a.startAt.getTime() - Date.now() < before) throw new ApiError(409, `Appointments can be cancelled up to ${before / 60000} minutes before the start. Call support for help.`, { code: 'TOO_LATE' })
  }
  a.status = 'cancelled'
  a.holdsSlot = false
  a.cancelledBy = by
  a.cancelReason = reason
  a.timeline.push({ status: 'cancelled', by, note: reason })
  await a.save()
  emitToUser(String(a.customer), 'doctor:update', appointmentOut(a))
  bookingEvent('doctor', a)
  return a
}

/** Admin: after the consultation. */
export async function closeAppointment(id, { outcome, notes }) {
  const a = await DoctorAppointment.findOneAndUpdate(
    { _id: id, status: 'booked' },
    { status: outcome, doctorNotes: notes || '', $push: { timeline: { status: outcome, by: 'admin', note: notes } } },
    { returnDocument: 'after' }
  )
  if (!a) throw new ApiError(409, 'Only booked appointments can be closed', { code: 'STALE' })
  emitToUser(String(a.customer), 'doctor:update', appointmentOut(a))
  bookingEvent('doctor', a)
  return a
}

export { ymd }
