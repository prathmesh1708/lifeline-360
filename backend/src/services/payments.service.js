import AmbulanceBooking from '../models/bookings/AmbulanceBooking.js'
import MedicineOrder from '../models/bookings/MedicineOrder.js'
import NursingBooking from '../models/bookings/NursingBooking.js'
import LabBooking from '../models/bookings/LabBooking.js'
import DoctorAppointment from '../models/bookings/DoctorAppointment.js'
import Membership from '../models/finance/Membership.js'
import { CustomerAccount } from '../models/auth/accounts.js'
import { activateMembership } from './membership.service.js'
import { notify } from './notify.service.js'
import { Coupon, CouponRedemption, Payment, paymentModelFor } from '../models/finance/index.js'
import { createOrder, providerName, refund, verifyCheckout } from './paymentProvider.js'
import { emitToBooking, emitToOps, emitToUser } from '../sockets/index.js'
import { ApiError } from '../utils/ApiError.js'

/**
 * Customer payments (Phase 6). Each service registers how to find a payable
 * booking and how to mark it paid; ambulance is the first. Later phases
 * (medicine, nursing, lab, membership) add theirs to PAYABLES.
 */
/** What each service's payment records about the thing paid for (its `details`). */
export const snapshot = {
  ambulance: (b) => ({
    vehicleType: b.ambulanceType,
    vehicleTypeName: b.ambulanceTypeName,
    distanceKm: b.distanceKm,
    breakdown: b.fare?.breakdown,
    driver: b.driver ? { id: b.driver, name: b.driverSnapshot?.name } : undefined,
    hospital: { code: b.hospital?.code, name: b.hospital?.name },
    pickup: b.pickup?.address,
  }),
  medicine: (o) => ({
    items: (o.items || []).filter((i) => !i.unavailable).map((i) => ({ name: i.name, qty: i.qty, price: i.price })),
    itemsTotal: o.totals?.items,
    deliveryFee: o.totals?.deliveryFee,
    vendor: o.vendor ? { id: o.vendor, name: o.vendorSnapshot?.name } : undefined,
  }),
  nursing: (b) => ({ serviceName: b.service?.name, caretaker: b.caretaker ? { id: b.caretaker, name: b.caretakerSnapshot?.name } : undefined, shiftHours: b.hours, startDate: b.startAt, days: b.days }),
  lab: (b) => ({
    lab: b.labUser ? { id: b.labUser, name: b.labName } : b.lab?.name ? { name: b.lab.name } : undefined,
    tests: (b.items || []).map((i) => ({ name: i.name, price: i.price })),
    collectionType: 'home',
    slotDate: b.slotDate,
    slot: b.slotLabel,
  }),
  doctor: (a) => ({ doctor: { name: a.doctor?.name }, specialty: a.doctor?.role, mode: a.mode, date: a.date, time: a.time }),
  membership: (m) => ({ plan: m.plan?.code, planName: m.plan?.name }),
  // Only the last four digits: a payment row is read in reports and exports.
  ayushman: (a) => ({
    cardNumberMasked: a.number ? `••••${String(a.number).slice(-4)}` : '',
    holderName: a.holderName || '',
    approvedAt: a.verifiedAt || null,
  }),
}

const PAYABLES = {
  ambulance: {
    async load(bookingId, customerId) {
      const b = await AmbulanceBooking.findOne({ _id: bookingId, customer: customerId })
      if (!b) throw new ApiError(404, 'Booking not found')
      if (b.status !== 'completed') throw new ApiError(409, 'You can pay once the trip is complete', { code: 'NOT_PAYABLE' })
      return { code: b.code, amount: b.fare?.final ?? b.fare?.estimate, paid: b.payment?.status === 'paid', details: snapshot.ambulance(b) }
    },
    async markPaid(bookingId, payment) {
      const b = await AmbulanceBooking.findByIdAndUpdate(
        bookingId,
        { payment: { status: 'paid', method: payment.method, paymentId: payment._id, amount: payment.amount, discount: payment.discount } },
        { returnDocument: 'after' }
      )
      if (b) {
        emitToUser(String(b.customer), 'booking:paid', { id: String(b._id), code: b.code })
        emitToBooking(String(b._id), 'booking:paid', { id: String(b._id) })
        // The driver's trip summary flips from "awaiting customer" to paid.
        if (b.driver) emitToUser(String(b.driver), 'trip:paid', { id: String(b._id), code: b.code, method: payment.method, amount: payment.amount })
      }
    },
  },
}

// Medicine: pay online after delivery (cash on delivery is recorded by the pharmacy).
PAYABLES.medicine = {
  async load(orderId, customerId) {
    const o = await MedicineOrder.findOne({ _id: orderId, customer: customerId })
    if (!o) throw new ApiError(404, 'Order not found')
    if (o.status !== 'delivered') throw new ApiError(409, 'You can pay once the order is delivered', { code: 'NOT_PAYABLE' })
    return { code: o.code, amount: o.totals?.total, paid: o.payment?.status === 'paid', details: snapshot.medicine(o) }
  },
  async markPaid(orderId, payment) {
    const o = await MedicineOrder.findByIdAndUpdate(
      orderId,
      { payment: { status: 'paid', method: payment.method, paymentId: payment._id, amount: payment.amount, discount: payment.discount } },
      { returnDocument: 'after' }
    )
    if (o) emitToUser(String(o.customer), 'order:paid', { id: String(o._id), code: o.code })
  },
}

// Nursing: pay online once the shift is complete (cash is recorded by the caretaker).
PAYABLES.nursing = {
  async load(bookingId, customerId) {
    const b = await NursingBooking.findOne({ _id: bookingId, customer: customerId })
    if (!b) throw new ApiError(404, 'Booking not found')
    if (b.status !== 'completed') throw new ApiError(409, 'You can pay once the shift is complete', { code: 'NOT_PAYABLE' })
    return { code: b.code, amount: b.amount, paid: b.payment?.status === 'paid', details: snapshot.nursing(b) }
  },
  async markPaid(bookingId, payment) {
    const b = await NursingBooking.findByIdAndUpdate(
      bookingId,
      { payment: { status: 'paid', method: payment.method, paymentId: payment._id, amount: payment.amount, discount: payment.discount } },
      { returnDocument: 'after' }
    )
    if (b) emitToUser(String(b.customer), 'nursing:paid', { id: String(b._id), code: b.code })
  },
}

// Lab: pay any time after booking (or cash at collection, recorded by staff).
PAYABLES.lab = {
  async load(bookingId, customerId) {
    const b = await LabBooking.findOne({ _id: bookingId, customer: customerId })
    if (!b) throw new ApiError(404, 'Booking not found')
    if (b.status === 'cancelled') throw new ApiError(409, 'This booking was cancelled', { code: 'NOT_PAYABLE' })
    return { code: b.code, amount: b.totals?.total, paid: b.payment?.status === 'paid', details: snapshot.lab(b) }
  },
  async markPaid(bookingId, payment) {
    const b = await LabBooking.findByIdAndUpdate(bookingId, { payment: { status: 'paid', method: payment.method, paymentId: payment._id, amount: payment.amount, discount: payment.discount } }, { returnDocument: 'after' })
    if (b) emitToUser(String(b.customer), 'lab:paid', { id: String(b._id), code: b.code })
    // A registered lab sees the payment in its panel (cash it recorded itself needs no notice).
    if (b?.labUser) {
      emitToUser(String(b.labUser), 'labpanel:update', { id: String(b._id), code: b.code, status: b.status })
      if (payment.method === 'online') notify('labpanel.paid', b.labUser, { code: b.code, amount: `₹${Number(payment.amount).toLocaleString('en-IN')}` }, { app: 'lab', ref: { type: 'lab', id: String(b._id) }, dedupeKey: `labpanel.paid:${b._id}` })
    }
  },
}

// Doctor: pay any time after booking (video consults must be paid before the room opens).
PAYABLES.doctor = {
  async load(id, customerId) {
    const a = await DoctorAppointment.findOne({ _id: id, customer: customerId })
    if (!a) throw new ApiError(404, 'Appointment not found')
    if (a.status === 'cancelled') throw new ApiError(409, 'This appointment was cancelled', { code: 'NOT_PAYABLE' })
    return { code: a.code, amount: a.total, paid: a.payment?.status === 'paid', details: snapshot.doctor(a) }
  },
  async markPaid(id, payment) {
    const a = await DoctorAppointment.findByIdAndUpdate(id, { payment: { status: 'paid', method: payment.method, paymentId: payment._id, amount: payment.amount, discount: payment.discount } }, { returnDocument: 'after' })
    if (a) emitToUser(String(a.customer), 'doctor:paid', { id: String(a._id), code: a.code })
  },
}

// Membership: paying activates (or renews) it.
PAYABLES.membership = {
  async load(id, customerId) {
    const m = await Membership.findOne({ _id: id, customer: customerId })
    if (!m) throw new ApiError(404, 'Membership not found')
    if (m.status !== 'pending') return { code: m.memberId, amount: m.plan.price, paid: true }
    return { code: m.memberId, amount: m.plan.price, paid: false, details: snapshot.membership(m) }
  },
  markPaid: (id, payment) => activateMembership(id, payment),
}

/**
 * The one-off Ayushman card verification charge. There is no booking behind it,
 * so the customer's own id stands in as the `bookingId` — one card, one charge.
 */
PAYABLES.ayushman = {
  async load(id, customerId) {
    if (String(id) !== String(customerId)) throw new ApiError(404, 'Card not found')
    const account = await CustomerAccount.findById(customerId).select('ayushman').lean()
    const a = account?.ayushman
    if (!a || a.status !== 'verified') throw new ApiError(409, 'Your card has not been approved yet', { code: 'NOT_PAYABLE' })
    const fee = a.fee || {}
    if (fee.status !== 'due' && fee.status !== 'paid') throw new ApiError(409, 'There is nothing to pay for this card', { code: 'NOT_PAYABLE' })
    return {
      code: `AYU-${String(customerId).slice(-6).toUpperCase()}`,
      amount: fee.amount || 0,
      paid: fee.status === 'paid',
      details: snapshot.ayushman(a),
    }
  },
  async markPaid(id, payment) {
    await CustomerAccount.updateOne(
      { _id: id },
      { $set: { 'ayushman.fee.status': 'paid', 'ayushman.fee.paidAt': new Date(), 'ayushman.fee.paymentId': payment._id } }
    )
    emitToUser(String(id), 'ayushman:fee_paid', { amount: payment.amount })
  },
}

const payable = (service) => {
  const p = PAYABLES[service]
  if (!p) throw ApiError.validation('Please correct the highlighted fields.', { service: 'Payments for this service arrive in a later phase' })
  return p
}

/* ------------------------------------------------------------ coupons */

/** Works out a coupon's discount for this customer and amount, or explains why it can't be used. */
export async function evaluateCoupon(code, { customerId, service, amount }) {
  if (!code) return { coupon: null, discount: 0 }
  const fail = (msg) => {
    throw ApiError.validation('Please correct the highlighted fields.', { couponCode: msg })
  }
  const coupon = await Coupon.findOne({ code: String(code).trim().toUpperCase(), active: true }).lean()
  const now = new Date()
  if (!coupon) fail('This code isn’t valid')
  if (coupon.validFrom && coupon.validFrom > now) fail('This code isn’t active yet')
  if (coupon.validTo && coupon.validTo < now) fail('This code has expired')
  if (coupon.services.length && !coupon.services.includes(service)) fail('This code doesn’t apply to this service')
  if (amount < coupon.minAmount) fail(`This code needs a bill of at least ₹${coupon.minAmount}`)
  if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) fail('This code has been fully used')
  if (coupon.perUserLimit && (await CouponRedemption.countDocuments({ coupon: coupon._id, customer: customerId })) >= coupon.perUserLimit) fail('You’ve already used this code')
  let discount = coupon.type === 'flat' ? coupon.value : Math.floor((amount * coupon.value) / 100)
  if (coupon.type === 'percent' && coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount)
  discount = Math.min(discount, amount - 1) // always charge at least ₹1 online
  return { coupon, discount: Math.max(0, discount) }
}

/* ------------------------------------------------------------ paying */

/** What the customer will pay (with an optional coupon) — shown before paying. */
export async function quote({ customerId, service, bookingId, couponCode }) {
  const item = await payable(service).load(bookingId, customerId)
  if (item.paid) throw new ApiError(409, 'This booking is already paid', { code: 'ALREADY_PAID' })
  const { coupon, discount } = await evaluateCoupon(couponCode, { customerId, service, amount: item.amount })
  return { bookingCode: item.code, gross: item.amount, discount, amount: item.amount - discount, couponCode: coupon?.code ?? null, coupon, details: item.details }
}

/** Creates the gateway order and a `created` payment. The app opens checkout with the result. */
export async function startPayment({ customerId, service, bookingId, couponCode }) {
  const q = await quote({ customerId, service, bookingId, couponCode })
  if (!(q.amount > 0)) throw new ApiError(409, 'There is nothing to pay for this booking', { code: 'NOTHING_TO_PAY' })
  const order = await createOrder({ amount: q.amount, receipt: q.bookingCode, notes: { service, bookingId: String(bookingId) } })
  const payment = await paymentModelFor(service).create({
    customer: customerId,
    service,
    bookingId,
    bookingCode: q.bookingCode,
    method: 'online',
    provider: order.provider,
    amount: q.amount,
    grossAmount: q.gross,
    discount: q.discount,
    couponCode: q.couponCode ?? undefined,
    providerOrderId: order.orderId,
    details: q.details,
  })
  return { paymentId: payment._id, ...order, amount: q.amount, gross: q.gross, discount: q.discount, bookingCode: q.bookingCode }
}

/** Marks a payment paid exactly once (from the app's confirmation or the webhook, whichever is first). */
export async function settlePayment(payment, providerPaymentId) {
  const paid = await Payment.findOneAndUpdate(
    { _id: payment._id, status: 'created' },
    { status: 'paid', providerPaymentId, paidAt: new Date() },
    { returnDocument: 'after' }
  )
  if (!paid) return Payment.findById(payment._id) // already settled
  // Two checkouts for the same booking (double tap, two phones) can both be paid:
  // keep the first, refund this one in full automatically.
  const earlier = await Payment.findOne({ _id: { $ne: paid._id }, service: paid.service, bookingId: paid.bookingId, status: { $in: ['paid', 'partially_refunded'] }, paidAt: { $lte: paid.paidAt } })
  if (earlier && paid.method !== 'cash') {
    try {
      const r = await refund({ provider: paid.provider, providerPaymentId, amount: paid.amount, notes: { reason: 'duplicate payment' } })
      const refunded = await Payment.findByIdAndUpdate(
        paid._id,
        { status: 'refunded', refundedAmount: paid.amount, $push: { refunds: { amount: paid.amount, reason: 'Duplicate payment — refunded automatically', providerRefundId: r.id } } },
        { returnDocument: 'after' }
      )
      emitToOps('ops:payment', { id: String(paid._id), service: paid.service, amount: paid.amount, duplicateRefunded: true })
      return refunded
    } catch (err) {
      // Couldn't refund automatically: leave it paid and flag it for staff (Payments page).
      console.error('[payments] duplicate refund failed', err.message)
      await Payment.updateOne({ _id: paid._id }, { failureReason: `Duplicate of ${earlier._id} — refund manually` })
      return Payment.findById(paid._id)
    }
  }
  if (paid.couponCode) {
    const coupon = await Coupon.findOneAndUpdate({ code: paid.couponCode }, { $inc: { usedCount: 1 } })
    if (coupon) await CouponRedemption.create({ coupon: coupon._id, code: coupon.code, customer: paid.customer, payment: paid._id, discount: paid.discount }).catch(() => {})
  }
  await payable(paid.service).markPaid(paid.bookingId, paid)
  if (paid.service !== 'membership') notify('payment.received', paid.customer, { amount: `₹${paid.amount.toLocaleString('en-IN')}`, code: paid.bookingCode }, { ref: { type: paid.service, id: String(paid.bookingId) }, dedupeKey: `payment.received:${paid._id}` })
  emitToOps('ops:payment', { id: String(paid._id), service: paid.service, amount: paid.amount })
  return paid
}

/** The app's confirmation after checkout: verify the signature, then settle. */
export async function confirmPayment({ customerId, paymentId, providerPaymentId, signature }) {
  const payment = await Payment.findOne({ _id: paymentId, customer: customerId })
  if (!payment) throw new ApiError(404, 'Payment not found')
  if (payment.status === 'paid') return payment
  if (payment.status !== 'created') throw new ApiError(409, 'This payment can’t be completed', { code: 'PAYMENT_CLOSED' })
  if (!verifyCheckout({ orderId: payment.providerOrderId, paymentId: providerPaymentId, signature })) {
    await Payment.updateOne({ _id: payment._id, status: 'created' }, { failureReason: 'Signature check failed' })
    throw new ApiError(400, 'We couldn’t verify this payment. If money was taken it will be confirmed automatically or refunded.', { code: 'PAYMENT_UNVERIFIED' })
  }
  return settlePayment(payment, providerPaymentId)
}

/** Driver/partner says the customer paid them cash: record it as a paid cash payment. */
export async function recordCashPayment({ customerId, service, bookingId, bookingCode, amount, collectedBy, collectedByRole, details }) {
  const existing = await Payment.findOne({ service, bookingId, status: 'paid' })
  if (existing) return existing
  const payment = await paymentModelFor(service).create({
    customer: customerId,
    service,
    bookingId,
    bookingCode,
    method: 'cash',
    provider: 'cash',
    status: 'paid',
    amount,
    grossAmount: amount,
    paidAt: new Date(),
    collectedBy,
    collectedByRole,
    details: details ?? (await PAYABLES[service]?.load(bookingId, customerId).catch(() => null))?.details,
  })
  await payable(service).markPaid(bookingId, payment)
  return payment
}

/** Admin refund (online payments only). Partial refunds allowed up to what's left. */
export async function refundPayment(paymentId, { amount, reason, adminId }) {
  const payment = await Payment.findById(paymentId)
  if (!payment) throw new ApiError(404, 'Payment not found')
  if (!['paid', 'partially_refunded'].includes(payment.status)) throw new ApiError(409, 'Only paid payments can be refunded', { code: 'NOT_REFUNDABLE' })
  if (payment.method === 'cash') throw new ApiError(400, 'Cash payments are refunded outside the app', { code: 'CASH_REFUND' })
  const left = payment.amount - payment.refundedAmount
  const value = amount ?? left
  if (value < 1 || value > left) throw ApiError.validation('Please correct the highlighted fields.', { amount: `Refund between ₹1 and ₹${left}` })
  const r = await refund({ provider: payment.provider, providerPaymentId: payment.providerPaymentId, amount: value, notes: { reason } })
  // Conditional on the amount we read, so two refunds at once can't over-refund.
  const updated = await Payment.findOneAndUpdate(
    { _id: payment._id, refundedAmount: payment.refundedAmount },
    {
      $inc: { refundedAmount: value },
      $push: { refunds: { amount: value, reason, providerRefundId: r.id, by: adminId } },
      status: value === left ? 'refunded' : 'partially_refunded',
    },
    { returnDocument: 'after' }
  )
  if (!updated) throw new ApiError(409, 'The payment changed — refresh and try again', { code: 'STALE' })
  return updated
}

export const paymentsMode = () => providerName()
