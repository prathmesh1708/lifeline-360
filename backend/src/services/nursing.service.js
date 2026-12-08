import crypto from 'node:crypto'
import NursingBooking, { NURSING_ACTIVE, NURSING_HOLDS } from '../models/bookings/NursingBooking.js'
import { Partner } from '../models/partners/index.js'
import { NursingService } from '../models/catalog/index.js'
import { CaretakerAccount } from '../models/auth/accounts.js'
import { getSetting } from './settings.service.js'
import { distanceKm, isPoint, sameCity } from './geo.js'
import { addressLocation } from './maps.service.js'
import { commissionPercent, recordJobEarning, split } from './ledger.service.js'
import { recordCashPayment } from './payments.service.js'
import { emitToOps, emitToUser } from '../sockets/index.js'
import { ApiError } from '../utils/ApiError.js'
import { bookingEvent, notify as push } from './notify.service.js'

/**
 * Nursing / caretaker bookings (Phase 8). Same shape as ambulance and
 * medicine: a booking is offered to ONE caretaker at a time for
 * `ops.caretakerRespondMinutes`; decline / timeout passes it on. Caretakers
 * qualify if they are approved, switched on ("available"), offer the service,
 * have the start time open in their weekly schedule, are not on leave and are
 * not already booked for those hours. The customer's chosen caretaker is asked
 * first; then the nearest. Check-in is checked against the address (geofence)
 * and the shift ends with a 4-digit code from the family.
 */

const timers = new Map()
const clearTimer = (id) => {
  clearTimeout(timers.get(String(id)))
  timers.delete(String(id))
}
const firstName = (n = '') => n.trim().split(/\s+/)[0] || 'Customer'

/* -------------------------------------------------------------- package → duration */

/** Hours per day and number of days, read from the package name ("12-hour day shift", "Monthly plan", "per visit"). */
export function packageDuration(pkg = {}) {
  const text = `${pkg.label || ''} ${pkg.note || ''}`
  const h = text.match(/(\d+)\s*-?\s*hour/i)
  const hours = h ? Math.min(24, Number(h[1])) : /visit|session/i.test(text) ? 2 : 12
  const d = text.match(/(\d+)\s*days?/i)
  const days = d ? Number(d[1]) : /month/i.test(text) ? 30 : /week/i.test(text) ? 7 : 1
  return { hours, days }
}

const DEFAULT_TASKS = [
  ['Check vitals (BP, pulse, temperature)', 'On arrival'],
  ['Medicines on time', 'As prescribed'],
  ['Meals and fluids', 'Through the shift'],
  ['Mobility or exercises', 'As advised'],
  ['Hygiene and comfort', 'Through the shift'],
  ['Update the family', 'End of shift'],
]

/* -------------------------------------------------------------- shapes */

export function bookingOut(b, viewer = 'customer') {
  const base = {
    id: b._id,
    code: b.code,
    status: b.status,
    service: b.service,
    package: b.package,
    hours: b.hours,
    days: b.days,
    startAt: b.startAt,
    endAt: b.endAt,
    careNotes: b.careNotes,
    paymentMethod: b.paymentMethod,
    amount: b.amount,
    payment: b.payment?.status ? { status: b.payment.status, method: b.payment.method, amount: b.payment.amount } : null,
    tasks: b.tasks,
    shiftNotes: b.shiftNotes,
    startedAt: b.startedAt,
    completedAt: b.completedAt,
    cancelReason: b.cancelReason,
    timeline: b.timeline,
    createdAt: b.createdAt,
  }
  if (viewer === 'customer') {
    return {
      ...base,
      patient: b.patient,
      address: b.address,
      caretaker: b.caretaker ? { name: b.caretakerSnapshot?.name, title: b.caretakerSnapshot?.title } : null,
      checkedInAt: b.checkIn?.at,
      completionOtp: ['accepted', 'on_the_way', 'in_progress'].includes(b.status) ? b.completionOtp : undefined,
      rating: b.rating?.stars ? { stars: b.rating.stars, text: b.rating.text } : null,
    }
  }
  if (viewer === 'caretaker') {
    const accepted = !['searching', 'requested'].includes(b.status)
    return {
      ...base,
      patient: { name: b.patient?.name, age: b.patient?.age, gender: b.patient?.gender, condition: b.patient?.condition },
      familyName: firstName(b.customer?.name),
      familyRelation: b.patient?.relation || '',
      // Full address only once accepted.
      address: accepted ? { line: b.address?.line, area: b.address?.area, city: b.address?.city, pincode: b.address?.pincode, location: b.address?.location } : { area: b.address?.area, city: b.address?.city },
      distanceKm: b.offers?.at?.(-1)?.distanceKm ?? null,
      respondBy: b.offer?.expiresAt ?? null,
      payout: b.caretakerShare ?? null,
      checkInDistanceM: b.checkIn?.distanceM ?? null,
      rating: b.rating?.stars && !b.rating.hidden ? { stars: b.rating.stars, text: b.rating.text, at: b.rating.at } : null,
      cashCollected: b.cashCollected,
    }
  }
  return { ...(b.toObject?.() ?? b), id: b._id }
}

const caretakerView = async (b) => bookingOut(await b.populate('customer', 'name'), 'caretaker')

async function notify(b) {
  bookingEvent('nursing', b)
  emitToUser(String(b.customer?._id ?? b.customer), 'nursing:update', bookingOut(b, 'customer'))
  if (b.caretaker) emitToUser(String(b.caretaker), 'caretaker:booking', { id: String(b._id), status: b.status })
  emitToOps('ops:nursing', { id: String(b._id), code: b.code, status: b.status })
}

/* -------------------------------------------------------------- caretakers */

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const slotOf = (hour) => (hour >= 7 && hour < 14 ? 'morning' : hour >= 14 && hour < 20 ? 'afternoon' : 'night')
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Is the start time inside the caretaker's weekly schedule and not a leave day? No schedule saved = any time. */
export function scheduleAllows(partner, startAt) {
  const a = partner.availability || {}
  const d = new Date(startAt)
  if ((a.leaveDates || []).includes(isoDay(d))) return false
  if (!a.schedule || !Object.keys(a.schedule).length) return true
  return (a.schedule[DAY_KEYS[d.getDay()]] || []).includes(slotOf(d.getHours()))
}

const offersService = (p, code) => !p.details?.services?.length || p.details.services.includes(code)

/** Average rating per caretaker (hidden reviews don't count). */
export async function ratingsFor(userIds) {
  const rows = await NursingBooking.aggregate([
    { $match: { caretaker: { $in: userIds }, 'rating.stars': { $gte: 1 }, 'rating.hidden': { $ne: true } } },
    { $group: { _id: '$caretaker', avg: { $avg: '$rating.stars' }, count: { $sum: 1 } } },
  ])
  return new Map(rows.map((r) => [String(r._id), { rating: Math.round(r.avg * 10) / 10, reviews: r.count }]))
}

/** Customer's choice list: approved caretakers who offer this service. */
export async function listCaretakers(serviceCode) {
  const partners = await Partner.find({ role: 'caretaker', status: 'approved' }).lean()
  const list = partners.filter((p) => offersService(p, serviceCode))
  const ratings = await ratingsFor(list.map((p) => p.user))
  return list
    .map((p) => ({
      id: p.user,
      name: p.displayName,
      title: p.details?.title || 'Caretaker',
      experienceYears: p.details?.experienceYears ?? 0,
      languages: p.details?.languages || [],
      skills: p.details?.skills || [],
      city: p.city,
      area: p.area,
      available: Boolean(p.available),
      ...(ratings.get(String(p.user)) || { rating: null, reviews: 0 }),
    }))
    .sort((a, b) => Number(b.available) - Number(a.available) || (b.rating ?? 0) - (a.rating ?? 0))
}

async function candidates(b) {
  const asked = new Set(b.offers.map((o) => String(o.caretaker)))
  const radius = Number(await getSetting('nursing.maxRadiusKm')) || 15
  const partners = await Partner.find({ role: 'caretaker', status: 'approved', available: true }).lean()
  const ids = partners.map((p) => p.user)
  // Busy: a pending offer elsewhere, or a booking overlapping these hours.
  const busy = await NursingBooking.find({
    _id: { $ne: b._id },
    $or: [
      { status: 'requested', 'offer.caretaker': { $in: ids } },
      { status: { $in: NURSING_HOLDS }, caretaker: { $in: ids }, startAt: { $lt: b.endAt }, endAt: { $gt: b.startAt } },
    ],
  })
    .select('caretaker offer')
    .lean()
  const taken = new Set(busy.flatMap((x) => [x.caretaker, x.offer?.caretaker].filter(Boolean).map(String)))
  const here = b.address?.location
  return partners
    .filter((p) => !asked.has(String(p.user)) && !taken.has(String(p.user)) && offersService(p, b.service.code) && scheduleAllows(p, b.startAt))
    .map((p) => {
      const km = distanceKm(here, p.details?.location)
      const near = km != null ? km <= radius : sameCity(b.address?.city, p.city)
      return { partner: p, km, near, preferred: b.preferredCaretaker && String(b.preferredCaretaker) === String(p.user) }
    })
    .filter((c) => c.near || c.preferred)
    .sort((x, y) => Number(y.preferred) - Number(x.preferred) || (x.km ?? Infinity) - (y.km ?? Infinity))
}

/* -------------------------------------------------------------- creating */

async function newCode() {
  for (let i = 0; i < 10; i++) {
    const code = `LL-N-${Math.floor(10000 + Math.random() * 90000)}`
    if (!(await NursingBooking.exists({ code }))) return code
  }
  throw new ApiError(500, 'Could not create a booking code')
}

export async function createBooking(customerId, input) {
  if ((await getSetting('service.nursing.enabled')) === false) throw new ApiError(503, 'Nursing bookings are paused right now.', { code: 'SERVICE_OFF' })
  const svc = await NursingService.findOne({ code: input.service, active: true }).lean()
  if (!svc) throw ApiError.validation('Please correct the highlighted fields.', { service: 'This service is no longer available' })
  const pkg = svc.packages.find((p) => p.code === input.package)
  if (!pkg) throw ApiError.validation('Please correct the highlighted fields.', { package: 'Choose a plan' })
  const startAt = new Date(input.startAt)
  if (startAt.getTime() < Date.now() + 60 * 60000) throw ApiError.validation('Please correct the highlighted fields.', { startAt: 'Choose a start time at least 1 hour from now' })
  if (startAt.getTime() > Date.now() + 30 * 86400000) throw ApiError.validation('Please correct the highlighted fields.', { startAt: 'Bookings open 30 days ahead' })
  const { hours, days } = packageDuration(pkg)
  const endAt = new Date(startAt.getTime() + ((days - 1) * 24 + hours) * 3600000)

  const b = await NursingBooking.create({
    code: await newCode(),
    customer: customerId,
    service: { code: svc.code, name: svc.name },
    package: { code: pkg.code, label: pkg.label, price: pkg.price, note: pkg.note },
    hours,
    days,
    startAt,
    endAt,
    patient: input.patient,
    careNotes: (input.notes || '').split(/\n|;/).map((s) => s.trim()).filter(Boolean).slice(0, 10),
    address: { ...input.address, location: await addressLocation(input.address) },
    paymentMethod: input.paymentMethod,
    amount: pkg.price,
    preferredCaretaker: input.caretakerId || undefined,
    tasks: DEFAULT_TASKS.map(([label, time], i) => ({ id: `t${i + 1}`, label, time })),
    completionOtp: String(crypto.randomInt(1000, 10000)),
    timeline: [{ status: 'searching', by: 'customer' }],
  })
  emitToOps('ops:nursing', { id: String(b._id), code: b.code, status: b.status })
  offerNext(b._id).catch((e) => console.error('[nursing] offer failed', e))
  return b
}

/* -------------------------------------------------------------- offering */

export async function offerNext(bookingId) {
  const b = await NursingBooking.findById(bookingId)
  if (!b || b.status !== 'searching') return
  const [next] = await candidates(b)
  if (!next) {
    const none = await NursingBooking.findOneAndUpdate({ _id: bookingId, status: 'searching' }, { status: 'no_caretaker', $push: { timeline: { status: 'no_caretaker', by: 'system' } } }, { returnDocument: 'after' })
    if (none) await notify(none)
    return
  }
  const minutes = Number(await getSetting('ops.caretakerRespondMinutes')) || 15
  const expiresAt = new Date(Date.now() + minutes * 60000)
  const ct = next.partner.user
  const pct = await commissionPercent('nursing', ct)
  const offered = await NursingBooking.findOneAndUpdate(
    { _id: bookingId, status: 'searching' },
    {
      status: 'requested',
      offer: { caretaker: ct, expiresAt },
      caretakerShare: split(b.amount, pct).share, // what they'd take home (shown on the request)
      $push: { offers: { caretaker: ct, distanceKm: next.km == null ? undefined : Math.round(next.km * 10) / 10, offeredAt: new Date() } },
    },
    { returnDocument: 'after' }
  )
  if (!offered) return
  emitToUser(String(ct), 'caretaker:booking:new', await caretakerView(offered))
  push('caretaker.new_request', ct, { service: offered.service?.name, patient: offered.patient?.name, start: offered.startAt.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), minutes }, { ref: { type: 'nursing', id: String(offered._id) }, dedupeKey: `caretaker.new_request:${offered._id}:${ct}:${offered.offers.length}` })
  emitToOps('ops:nursing', { id: String(offered._id), code: offered.code, status: offered.status })
  clearTimer(bookingId)
  timers.set(String(bookingId), setTimeout(() => endOffer(bookingId, ct, 'timeout').catch(console.error), minutes * 60000 + 500))
}

/** Offer closed without acceptance — pass it on. */
export async function endOffer(bookingId, caretakerId, response, reason = '') {
  const b = await NursingBooking.findOneAndUpdate(
    { _id: bookingId, status: 'requested', 'offer.caretaker': caretakerId },
    {
      status: 'searching',
      $unset: { offer: 1, caretakerShare: 1 },
      $set: { 'offers.$[o].response': response, 'offers.$[o].reason': reason, 'offers.$[o].at': new Date() },
    },
    { arrayFilters: [{ 'o.caretaker': caretakerId, 'o.response': { $exists: false } }], returnDocument: 'after' }
  )
  if (!b) return null
  clearTimer(bookingId)
  emitToUser(String(caretakerId), 'caretaker:booking:gone', { id: String(bookingId), reason: response })
  await offerNext(bookingId)
  return b
}

/* -------------------------------------------------------------- caretaker actions */

async function caretakerBooking(caretakerId, bookingId, statuses) {
  const b = await NursingBooking.findOne({ _id: bookingId, $or: [{ caretaker: caretakerId }, { 'offer.caretaker': caretakerId }] })
  if (!b) throw new ApiError(404, 'Booking not found')
  if (statuses && !statuses.includes(b.status)) throw new ApiError(409, 'This booking has moved on — refresh', { code: 'STALE' })
  return b
}

export async function acceptBooking(caretakerId, bookingId) {
  const b = await caretakerBooking(caretakerId, bookingId, ['requested'])
  if (!b.offer?.expiresAt || b.offer.expiresAt < new Date()) throw new ApiError(409, 'This request is no longer available.', { code: 'OFFER_GONE' })
  const [partner, user, pct] = await Promise.all([
    Partner.findOne({ user: caretakerId, role: 'caretaker' }).lean(),
    CaretakerAccount.findById(caretakerId).select('phone').lean(),
    commissionPercent('nursing', caretakerId),
  ])
  const { commission, share } = split(b.amount, pct)
  const updated = await NursingBooking.findOneAndUpdate(
    { _id: bookingId, status: 'requested', 'offer.caretaker': caretakerId, 'offer.expiresAt': { $gt: new Date() } },
    {
      status: 'accepted',
      caretaker: caretakerId,
      caretakerSnapshot: { name: partner?.displayName, title: partner?.details?.title, phone: user?.phone },
      commission,
      commissionPercent: pct,
      caretakerShare: share,
      $unset: { offer: 1 },
      $set: { 'offers.$[o].response': 'accepted', 'offers.$[o].at': new Date() },
      $push: { timeline: { status: 'accepted', by: 'caretaker' } },
    },
    { arrayFilters: [{ 'o.caretaker': caretakerId, 'o.response': { $exists: false } }], returnDocument: 'after' }
  )
  if (!updated) throw new ApiError(409, 'This request is no longer available.', { code: 'OFFER_GONE' })
  clearTimer(bookingId)
  await notify(updated)
  return updated
}

export async function declineBooking(caretakerId, bookingId, reason) {
  const ok = await endOffer(bookingId, caretakerId, 'declined', reason)
  if (!ok) throw new ApiError(409, 'This request is no longer waiting for you.', { code: 'OFFER_GONE' })
}

async function step(caretakerId, bookingId, from, to, extra = {}, note) {
  await caretakerBooking(caretakerId, bookingId, from)
  const b = await NursingBooking.findOneAndUpdate(
    { _id: bookingId, caretaker: caretakerId, status: { $in: from } },
    { status: to, ...extra, $push: { timeline: { status: to, by: 'caretaker', note } } },
    { returnDocument: 'after' }
  )
  if (!b) throw new ApiError(409, 'This booking has moved on — refresh', { code: 'STALE' })
  await notify(b)
  return b
}

export const startTravel = (caretakerId, bookingId) => step(caretakerId, bookingId, ['accepted'], 'on_the_way')

/** Check in at the address: within `nursing.checkInRadiusM` when both positions are known. */
export async function checkIn(caretakerId, bookingId, { location } = {}) {
  const b = await caretakerBooking(caretakerId, bookingId, ['accepted', 'on_the_way'])
  const radius = Number(await getSetting('nursing.checkInRadiusM')) || 300
  const km = isPoint(location) ? distanceKm(location, b.address?.location) : null
  const meters = km == null ? null : Math.round(km * 1000)
  if (meters != null && meters > radius) {
    throw new ApiError(422, `You’re ${meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`} from the address. Check in within ${radius} m.`, { code: 'TOO_FAR', fieldErrors: { location: 'Too far from the address' } })
  }
  return step(
    caretakerId,
    bookingId,
    ['accepted', 'on_the_way'],
    'in_progress',
    { startedAt: new Date(), checkIn: { at: new Date(), location: isPoint(location) ? location : undefined, distanceM: meters ?? undefined, outsideGeofence: meters == null ? undefined : false } },
    meters == null ? 'location not verified' : `${meters} m from the address`
  )
}

export async function updateShift(caretakerId, bookingId, { taskId, done, notes }) {
  const b = await caretakerBooking(caretakerId, bookingId, ['in_progress'])
  if (taskId) {
    const t = b.tasks.find((x) => x.id === taskId)
    if (!t) throw new ApiError(404, 'Task not found')
    t.done = done ?? !t.done
    t.doneAt = t.done ? new Date() : undefined
  }
  if (notes != null) b.shiftNotes = notes
  await b.save()
  emitToUser(String(b.customer), 'nursing:update', bookingOut(b, 'customer'))
  return b
}

/** End of shift: the family's code, then the caretaker's earning is recorded. */
export async function completeBooking(caretakerId, bookingId, { otp, cashCollected } = {}) {
  const current = await caretakerBooking(caretakerId, bookingId, ['in_progress'])
  if (String(otp || '') !== current.completionOtp) {
    throw ApiError.validation('Please correct the highlighted fields.', { otp: 'That code doesn’t match. Ask the family for the code in their app.' })
  }
  const cash = current.paymentMethod === 'cash' && current.payment?.status !== 'paid' ? cashCollected !== false : false
  const b = await NursingBooking.findOneAndUpdate(
    { _id: bookingId, caretaker: caretakerId, status: 'in_progress' },
    {
      status: 'completed',
      completedAt: new Date(),
      cashCollected: cash,
      payment: current.payment?.status === 'paid' ? current.payment : { status: 'due' },
      $push: { timeline: { status: 'completed', by: 'caretaker' } },
    },
    { returnDocument: 'after' }
  )
  if (!b) throw new ApiError(409, 'This booking has moved on — refresh', { code: 'STALE' })
  await recordJobEarning({ user: caretakerId, role: 'caretaker', service: 'nursing', bookingId: b._id, bookingCode: b.code, gross: b.amount, percent: b.commissionPercent, commission: b.commission, cashCollected: cash })
  if (cash) {
    await recordCashPayment({ customerId: b.customer, service: 'nursing', bookingId: b._id, bookingCode: b.code, amount: b.amount, collectedBy: caretakerId, collectedByRole: 'caretaker' })
    const fresh = await NursingBooking.findById(b._id)
    await notify(fresh)
    return fresh
  }
  await notify(b)
  return b
}

/** Caretaker's on/off switch; switching on picks up anyone waiting. */
export async function setAvailable(userId, available) {
  const p = await Partner.findOneAndUpdate({ user: userId, role: 'caretaker' }, { available }, { returnDocument: 'after' })
  if (!available) {
    const waiting = await NursingBooking.find({ status: 'requested', 'offer.caretaker': userId }).select('_id').lean()
    for (const w of waiting) await endOffer(w._id, userId, 'declined', 'went unavailable')
  } else {
    setImmediate(() => offerWaitingBookings().catch(console.error))
  }
  return p
}

/* -------------------------------------------------------------- customer & admin */

export async function cancelBooking(bookingId, { by, reason = '', customerId }) {
  const allowed = by === 'customer' ? ['searching', 'requested', 'accepted', 'on_the_way', 'no_caretaker'] : NURSING_ACTIVE
  const filter = { _id: bookingId, status: { $in: allowed } }
  if (customerId) filter.customer = customerId
  const before = await NursingBooking.findOne(filter).select('offer caretaker status').lean()
  if (!before) {
    if (!(await NursingBooking.exists(customerId ? { _id: bookingId, customer: customerId } : { _id: bookingId }))) throw new ApiError(404, 'Booking not found')
    throw new ApiError(409, by === 'customer' ? 'The shift has started — call support to change it.' : 'This booking is already closed', { code: 'NOT_CANCELLABLE' })
  }
  const b = await NursingBooking.findOneAndUpdate(
    { _id: bookingId, status: before.status },
    { status: 'cancelled', cancelledBy: by, cancelReason: reason, $unset: { offer: 1 }, $push: { timeline: { status: 'cancelled', by, note: reason } } },
    { returnDocument: 'after' }
  )
  if (!b) throw new ApiError(409, 'The booking changed — refresh and try again', { code: 'STALE' })
  clearTimer(bookingId)
  const ct = before.caretaker || before.offer?.caretaker
  if (ct) emitToUser(String(ct), 'caretaker:booking:gone', { id: String(bookingId), reason })
  await notify(b)
  return b
}

export async function retryBooking(bookingId, filter = {}) {
  const b = await NursingBooking.findOneAndUpdate(
    { _id: bookingId, status: 'no_caretaker', ...filter },
    { status: 'searching', offers: [], $push: { timeline: { status: 'searching', by: filter.customer ? 'customer' : 'admin', note: 'retry' } } },
    { returnDocument: 'after' }
  )
  if (!b) throw new ApiError(409, 'This booking can’t be retried', { code: 'NOT_RETRYABLE' })
  await offerNext(b._id)
  return NursingBooking.findById(b._id)
}

export async function rateBooking(customerId, bookingId, { stars, text }) {
  const b = await NursingBooking.findOneAndUpdate(
    { _id: bookingId, customer: customerId, status: 'completed', 'rating.stars': { $exists: false } },
    { rating: { stars, text: text || '', at: new Date(), hidden: false } },
    { returnDocument: 'after' }
  )
  if (!b) {
    if (!(await NursingBooking.exists({ _id: bookingId, customer: customerId }))) throw new ApiError(404, 'Booking not found')
    throw new ApiError(409, 'You can rate once, after the shift is complete', { code: 'NOT_RATEABLE' })
  }
  if (b.caretaker) emitToUser(String(b.caretaker), 'caretaker:booking', { id: String(b._id), status: b.status })
  return b
}

/** Admin review moderation: hidden reviews don't show to the caretaker or count in ratings. */
export async function moderateReview(bookingId, { hidden, reason }) {
  const b = await NursingBooking.findOneAndUpdate(
    { _id: bookingId, 'rating.stars': { $exists: true } },
    { 'rating.hidden': hidden, 'rating.hiddenReason': hidden ? reason || '' : '' },
    { returnDocument: 'after' }
  )
  if (!b) throw new ApiError(404, 'No review on this booking')
  return b
}

async function offerWaitingBookings() {
  const waiting = await NursingBooking.find({ status: 'searching' }).select('_id').lean()
  for (const w of waiting) await offerNext(w._id)
}

/** On start: restart offer timers, expire overdue offers, re-offer anything waiting. */
export async function recoverNursing() {
  const open = await NursingBooking.find({ status: 'requested' }).select('offer').lean()
  for (const b of open) {
    const ms = new Date(b.offer?.expiresAt).getTime() - Date.now()
    if (!(ms > 0)) await endOffer(b._id, b.offer?.caretaker, 'timeout')
    else timers.set(String(b._id), setTimeout(() => endOffer(b._id, b.offer.caretaker, 'timeout').catch(console.error), ms + 500))
  }
  await offerWaitingBookings()
}
