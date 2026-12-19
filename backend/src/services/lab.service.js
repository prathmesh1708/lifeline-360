import LabBooking, { LAB_ACTIVE } from '../models/bookings/LabBooking.js'
import { LabSlot, LabTest } from '../models/catalog/index.js'
import { Partner } from '../models/partners/index.js'
import { getSetting } from './settings.service.js'
import { addressLocation } from './maps.service.js'
import { memberDiscount } from './membership.service.js'
import { commissionPercent, recordJobEarning, split } from './ledger.service.js'
import { emitToOps, emitToUser } from '../sockets/index.js'
import { ApiError } from '../utils/ApiError.js'
import { bookingEvent, notify as notifyTemplate } from './notify.service.js'

/**
 * Lab bookings (Phase 9): home sample collection in a chosen slot.
 *
 * Tests come either from Lifeline's own catalogue (the operations team runs
 * those bookings from the admin panel) or from a registered laboratory's
 * catalogue (the lab runs the whole booking from its Laboratory panel at /lab:
 * collector, collection, testing, report). One booking = one lab.
 * Each slot takes up to `lab.slotCapacity` bookings a day (a registered lab
 * sets its own capacity in its profile).
 */

export function bookingOut(b, viewer = 'customer') {
  if (viewer === 'admin') return { ...(b.toObject?.() ?? b), id: b._id }
  return {
    id: b._id,
    code: b.code,
    status: b.status,
    items: b.items,
    patient: b.patient,
    slotDate: b.slotDate,
    slotLabel: b.slotLabel,
    address: b.address,
    paymentMethod: b.paymentMethod,
    totals: b.totals,
    labName: b.labName || '',
    agent: b.agent?.name ? { name: b.agent.name, phone: b.agent.phone } : null,
    collectedAt: b.collectedAt,
    hasReport: Boolean(b.report?.file),
    reportNote: b.report?.note || '',
    reportAt: b.report?.uploadedAt,
    payment: b.payment?.status ? { status: b.payment.status, method: b.payment.method, amount: b.payment.amount } : null,
    cancelReason: b.cancelReason,
    timeline: b.timeline,
    createdAt: b.createdAt,
  }
}

const slotText = (b) => `${b.slotDate}, ${b.slotLabel}`

async function notify(b) {
  bookingEvent('lab', b)
  emitToUser(String(b.customer?._id ?? b.customer), 'lab:update', bookingOut(b))
  emitToOps('ops:lab', { id: String(b._id), code: b.code, status: b.status })
  if (b.labUser) emitToUser(String(b.labUser), 'labpanel:update', { id: String(b._id), code: b.code, status: b.status })
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** A registered lab that may take bookings right now (approved, home collection on). */
async function workingLab(labId) {
  const lab = await Partner.findOne({ _id: labId, role: 'lab' }).lean()
  if (!lab || lab.status !== 'approved') throw ApiError.validation('Please correct the highlighted fields.', { items: 'This laboratory isn’t taking bookings right now' })
  if (lab.details?.homeCollection === false) throw ApiError.validation('Please correct the highlighted fields.', { items: `${lab.displayName} has paused home collection` })
  return lab
}

/** Slots for a day with how many places are left — for one registered lab, or Lifeline's own collections. */
export async function slotsFor(date, labId = null) {
  let capacity = Number(await getSetting('lab.slotCapacity')) || 20
  if (labId) {
    const lab = await Partner.findOne({ _id: labId, role: 'lab' }).select('details.slotCapacity').lean()
    capacity = Number(lab?.details?.slotCapacity) || capacity
  }
  const slots = await LabSlot.find({ active: true }).sort({ sortOrder: 1 }).lean()
  const used = await LabBooking.aggregate([{ $match: { slotDate: date, status: { $ne: 'cancelled' }, labPartner: labId || null } }, { $group: { _id: '$slot', n: { $sum: 1 } } }])
  const count = new Map(used.map((u) => [String(u._id), u.n]))
  return slots.map((s) => ({ id: s.code, label: s.label, capacity, booked: count.get(String(s._id)) || 0, left: Math.max(0, capacity - (count.get(String(s._id)) || 0)) }))
}

/** Prices the chosen tests (catalogue prices) with the member discount and collection fee. */
export async function priceTests(customerId, codes) {
  const tests = await LabTest.find({ code: { $in: [...new Set(codes)] }, active: true }).lean()
  if (tests.length !== new Set(codes).size) throw ApiError.validation('Please correct the highlighted fields.', { items: 'One of these tests is no longer available' })
  if (tests.some((t) => t.homeCollection === false)) throw ApiError.validation('Please correct the highlighted fields.', { items: `${tests.find((t) => t.homeCollection === false).name} needs a visit to the lab` })
  const owners = new Set(tests.map((t) => String(t.lab || '')))
  if (owners.size > 1) throw ApiError.validation('Please correct the highlighted fields.', { items: 'Tests from different labs can’t be booked together — book them separately' })
  const labId = tests[0]?.lab || null
  const lab = labId ? await workingLab(labId) : null
  const items = tests.map((t) => ({ test: t.code, name: t.name, kind: t.kind, price: t.price, mrp: t.mrp, sample: t.sample, preparation: t.preparation }))
  const itemsTotal = items.reduce((s, i) => s + i.price, 0)
  const discount = await memberDiscount(customerId, 'lab', itemsTotal)
  const fee = Number(await getSetting('lab.collectionFee')) || 0
  return {
    items,
    lab: lab ? { id: lab._id, user: lab.user, name: lab.displayName } : null,
    totals: { items: itemsTotal, mrp: items.reduce((s, i) => s + (i.mrp || i.price), 0), memberDiscount: discount, collectionFee: fee, total: itemsTotal - discount + fee },
  }
}

async function newCode() {
  for (let i = 0; i < 10; i++) {
    const code = `LL-L-${Math.floor(10000 + Math.random() * 90000)}`
    if (!(await LabBooking.exists({ code }))) return code
  }
  throw new ApiError(500, 'Could not create a booking code')
}

export async function createBooking(customerId, input) {
  if ((await getSetting('service.lab.enabled')) === false) throw new ApiError(503, 'Lab bookings are paused right now.', { code: 'SERVICE_OFF' })
  if (input.slotDate < today()) throw ApiError.validation('Please correct the highlighted fields.', { slotDate: 'Choose today or a later date' })
  const slot = await LabSlot.findOne({ code: input.slot, active: true }).lean()
  if (!slot) throw ApiError.validation('Please correct the highlighted fields.', { slot: 'Choose a collection slot' })
  const { items, totals, lab } = await priceTests(customerId, input.items)
  const left = (await slotsFor(input.slotDate, lab?.id)).find((s) => s.id === slot.code)?.left ?? 0
  if (left < 1) throw ApiError.validation('Please correct the highlighted fields.', { slot: 'This slot is full — choose another' })
  const b = await LabBooking.create({
    code: await newCode(),
    customer: customerId,
    items,
    patient: input.patient,
    slotDate: input.slotDate,
    slotLabel: slot.label,
    slot: slot._id,
    address: { ...input.address, location: await addressLocation(input.address) },
    paymentMethod: input.paymentMethod,
    totals,
    discountLabShare: Number((await getSetting('membership.labDiscountLabShare')) ?? 50),
    // Nothing to collect (e.g. a 100% member discount): settled already, so no step waits for a payment.
    payment: totals.total > 0 ? undefined : { status: 'paid', amount: 0 },
    labPartner: lab?.id ?? null,
    labUser: lab?.user ?? null,
    labName: lab?.name ?? '',
    timeline: [{ status: 'booked', by: 'customer' }],
  })
  emitToOps('ops:lab', { id: String(b._id), code: b.code, status: b.status })
  if (lab) {
    emitToUser(String(lab.user), 'labpanel:update', { id: String(b._id), code: b.code, status: b.status })
    notifyTemplate(
      'labpanel.new_booking',
      lab.user,
      { code: b.code, tests: items.length === 1 ? items[0].name : `${items.length} tests`, patient: b.patient?.name || 'a patient', slot: slotText(b) },
      { app: 'lab', ref: { type: 'lab', id: String(b._id) }, dedupeKey: `labpanel.new:${b._id}` }
    )
  }
  return b
}

export async function cancelBooking(id, { by, reason = '', customerId, labPartner }) {
  const allowed = by === 'customer' ? ['booked', 'agent_assigned'] : LAB_ACTIVE
  const filter = { _id: id, status: { $in: allowed } }
  if (customerId) filter.customer = customerId
  if (labPartner) filter.labPartner = labPartner
  const b = await LabBooking.findOneAndUpdate(filter, { status: 'cancelled', cancelledBy: by, cancelReason: reason, $push: { timeline: { status: 'cancelled', by, note: reason } } }, { returnDocument: 'after' })
  if (!b) {
    if (!(await LabBooking.exists(customerId ? { _id: id, customer: customerId } : { _id: id }))) throw new ApiError(404, 'Booking not found')
    throw new ApiError(409, by === 'customer' ? 'The sample has been collected — call support to change this booking.' : 'This booking is already closed', { code: 'NOT_CANCELLABLE' })
  }
  await notify(b)
  if (b.labUser && by === 'customer') {
    notifyTemplate('labpanel.cancelled', b.labUser, { code: b.code, slot: slotText(b) }, { app: 'lab', ref: { type: 'lab', id: String(b._id) }, dedupeKey: `labpanel.cancelled:${b._id}` })
  }
  return b
}

/** Staff / lab steps. Each moves forward only from the expected status. */
const NEXT = {
  assign: { from: ['booked', 'agent_assigned'], to: 'agent_assigned' },
  collected: { from: ['agent_assigned'], to: 'sample_collected' },
  processing: { from: ['sample_collected'], to: 'processing' },
  report: { from: ['sample_collected', 'processing', 'report_ready'], to: 'report_ready' },
}

export async function advance(id, action, extra = {}, note, { by = 'admin', labPartner } = {}) {
  const step = NEXT[action]
  const filter = { _id: id, status: { $in: step.from } }
  if (labPartner) filter.labPartner = labPartner
  const b = await LabBooking.findOneAndUpdate(filter, { status: step.to, ...extra, $push: { timeline: { status: step.to, by, note } } }, { returnDocument: 'after' })
  if (!b) {
    if (!(await LabBooking.exists({ _id: id }))) throw new ApiError(404, 'Booking not found')
    throw new ApiError(409, 'This booking is not at that step — refresh', { code: 'STALE' })
  }
  if (step.to === 'report_ready') await recordLabEarning(b)
  await notify(b)
  return b
}

/**
 * Lifeline's cut of a lab booking with a member discount. Commission is taken on
 * the full price, then Lifeline's part of the discount comes off it; the lab
 * bears the rest. Below zero means Lifeline tops the lab up. Bookings from
 * before the split was stored keep the old rule: commission on what was paid.
 */
export function labCommission({ gross, discount = 0, labShare, percent }) {
  if (!discount || labShare == null) return split(gross, percent).commission
  const labPart = Math.round((discount * labShare) / 100)
  return Math.min(split(gross + discount, percent).commission - (discount - labPart), gross)
}

/**
 * Once a registered lab's report is ready, its share goes into the ledger
 * (Payments & payouts). Cash the lab's collector took counts against it.
 * Safe to call again (a replaced report doesn't earn twice).
 */
export async function recordLabEarning(b) {
  if (!b.labUser) return null
  const percent = await commissionPercent('lab', b.labUser)
  const gross = b.totals?.total || 0
  return recordJobEarning({
    user: b.labUser,
    role: 'lab',
    service: 'lab',
    bookingId: b._id,
    bookingCode: b.code,
    gross,
    percent,
    commission: labCommission({ gross, discount: b.totals?.memberDiscount, labShare: b.discountLabShare, percent }),
    cashCollected: b.payment?.status === 'paid' && b.payment?.method === 'cash',
  })
}

/** Move collection to another day / slot (lab or staff), keeping the slot's capacity. */
export async function reschedule(id, { slotDate, slot: slotCode }, { by = 'admin', labPartner } = {}) {
  if (slotDate < today()) throw ApiError.validation('Please correct the highlighted fields.', { slotDate: 'Choose today or a later date' })
  const current = await LabBooking.findOne({ _id: id, ...(labPartner ? { labPartner } : {}) })
  if (!current) throw new ApiError(404, 'Booking not found')
  if (!['booked', 'agent_assigned'].includes(current.status)) throw new ApiError(409, 'Only bookings waiting for collection can be rescheduled', { code: 'NOT_RESCHEDULABLE' })
  const slot = await LabSlot.findOne({ code: slotCode, active: true }).lean()
  if (!slot) throw ApiError.validation('Please correct the highlighted fields.', { slot: 'Choose a collection slot' })
  if (current.slotDate === slotDate && String(current.slot) === String(slot._id)) throw ApiError.validation('Please correct the highlighted fields.', { slot: 'That is the current slot' })
  const left = (await slotsFor(slotDate, current.labPartner)).find((s) => s.id === slot.code)?.left ?? 0
  if (left < 1) throw ApiError.validation('Please correct the highlighted fields.', { slot: 'This slot is full — choose another' })
  const from = slotText(current)
  const b = await LabBooking.findOneAndUpdate(
    { _id: id, status: { $in: ['booked', 'agent_assigned'] } },
    { slotDate, slot: slot._id, slotLabel: slot.label, $push: { rescheduled: { from, to: `${slotDate}, ${slot.label}`, by }, timeline: { status: 'rescheduled', by, note: `${from} → ${slotDate}, ${slot.label}` } } },
    { returnDocument: 'after' }
  )
  if (!b) throw new ApiError(409, 'This booking is not at that step — refresh', { code: 'STALE' })
  await notify(b)
  notifyTemplate('lab.rescheduled', b.customer, { code: b.code, slot: slotText(b) }, { ref: { type: 'lab', id: String(b._id) }, dedupeKey: `lab.rescheduled:${b._id}:${b.rescheduled.length}` })
  return b
}
