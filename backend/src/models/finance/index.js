import mongoose from 'mongoose'
import { registerPaymentModels } from './payments.js'
import { ACCOUNT_MODEL_NAMES, refByRoleField } from '../auth/accounts.js'

const { Schema } = mongoose

/**
 * Money (Phase 6). All amounts are whole rupees (₹), matching the catalogue and
 * fares; convert to paise only at the payment gateway.
 */

export const SERVICES = [
  'ambulance',
  'medicine',
  'nursing',
  'lab',
  'doctor',
  'membership',
]

/**
 * What a customer payment can be for. The Ayushman card verification charge is
 * a platform fee with no partner behind it, so it is payable but deliberately
 * not in SERVICES: no commission rule, no coupon and no home-screen banner can
 * point at it.
 */
export const PAYMENT_SERVICES = [...SERVICES, 'ayushman']

/**
 * What a commission rule can be set on. A medicine delivery rider earns the
 * delivery fee, which the platform may take a cut of — a separate rate from
 * the pharmacy's cut on the medicines, so Admin → Pricing & commission can set
 * the two independently. Payments and ledger entries still file a rider's
 * delivery under `medicine`; only the rule is its own key.
 */
export const COMMISSION_SERVICES = [...SERVICES, 'medicine_delivery']

/** One customer payment for one booking/order — online (gateway) or cash collected by the partner. */
const paymentSchema = new Schema(
  {
    customer: { type: Schema.Types.ObjectId, ref: 'CustomerAccount', required: true },
    service: { type: String, enum: PAYMENT_SERVICES, required: true },
    bookingId: { type: Schema.Types.ObjectId, required: true },
    bookingCode: String,
    method: { type: String, enum: ['online', 'cash'], required: true },
    provider: { type: String, enum: ['razorpay', 'mock', 'cash'], required: true },
    status: {
      type: String,
      enum: ['created', 'paid', 'failed', 'refunded', 'partially_refunded'],
      default: 'created',
    },
    amount: { type: Number, required: true }, // charged, after discount
    grossAmount: Number, // before discount
    discount: { type: Number, default: 0 },
    couponCode: String,
    providerOrderId: { type: String, index: true },
    providerPaymentId: String,
    paidAt: Date,
    refunds: [
      {
        amount: Number,
        reason: String,
        providerRefundId: String,
        at: { type: Date, default: Date.now },
        by: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
      },
    ],
    refundedAmount: { type: Number, default: 0 },
    failureReason: String,
    /** Cash: the partner login that took it (driver, delivery rider, vendor, caretaker, lab) — whose balance it counts against. */
    collectedBy: {
      type: Schema.Types.ObjectId,
      ref: (doc) =>
        doc?.collectedByRole === 'admin'
          ? 'AdminUser'
          : refByRoleField('collectedByRole')(doc),
    },
    collectedByRole: {
      type: String,
      enum: ['driver', 'medicine_delivery', 'vendor', 'caretaker', 'lab', 'admin'],
    },
  },
  // `service` doubles as the discriminator key: each service has its own payment
  // schema (see ./payments.js) but all live in the one `payments` collection.
  { timestamps: true, discriminatorKey: 'service' }
)
paymentSchema.index({ service: 1, bookingId: 1, status: 1 })
paymentSchema.index({ createdAt: -1 })
export const Payment = mongoose.model('Payment', paymentSchema)
const registered = registerPaymentModels(Payment)
/** Per-service payment models (AmbulancePayment, LabPayment, …) — same collection, own `details`. */
export const PAYMENT_MODELS = registered.models
export const paymentModelFor = registered.modelFor

/**
 * A partner's money movements. Balance = sum of `amount`:
 *   earning        +  their share of a completed job
 *   cash_collected −  cash the customer paid them directly (they already hold it)
 *   payout         −  money we sent to their bank
 *   adjustment     ±  manual correction by finance (always with a note)
 * A positive balance is owed to the partner; negative means they owe the platform.
 */
const ledgerEntrySchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: refByRoleField('role'), required: true }, // the partner's login account (by `role`)
    role: {
      type: String,
      enum: ['driver', 'medicine_delivery', 'vendor', 'caretaker', 'lab', 'blood_bank'],
      required: true,
    },
    kind: {
      type: String,
      enum: ['earning', 'cash_collected', 'payout', 'adjustment'],
      required: true,
    },
    amount: { type: Number, required: true },
    service: { type: String, enum: [...SERVICES, ''], default: '' },
    bookingId: Schema.Types.ObjectId,
    bookingCode: String,
    gross: Number, // job value before commission
    commission: Number,
    commissionPercent: Number,
    payout: { type: Schema.Types.ObjectId, ref: 'Payout' },
    note: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
  },
  { timestamps: true }
)
ledgerEntrySchema.index({ user: 1, createdAt: -1 })
// A job can only earn once (protects against double completion).
ledgerEntrySchema.index(
  { bookingId: 1, kind: 1 },
  {
    unique: true,
    partialFilterExpression: { kind: { $in: ['earning', 'cash_collected'] } },
  }
)
export const LedgerEntry = mongoose.model('LedgerEntry', ledgerEntrySchema)

/** A commission override's partner lives in the login collection of the service's partner role. */
const SERVICE_PARTNER_ROLE = {
  ambulance: 'driver',
  medicine: 'vendor',
  medicine_delivery: 'medicine_delivery',
  nursing: 'caretaker',
  lab: 'lab',
}
function commissionPartnerRef(doc) {
  return (
    ACCOUNT_MODEL_NAMES[SERVICE_PARTNER_ROLE[(doc ?? this)?.service]] ||
    ACCOUNT_MODEL_NAMES.driver
  )
}

/** Platform commission per service, optionally overridden for one partner. */
const commissionRuleSchema = new Schema(
  {
    service: { type: String, enum: COMMISSION_SERVICES, required: true },
    partner: { type: Schema.Types.ObjectId, ref: commissionPartnerRef, default: null }, // null = default for the service
    percent: { type: Number, required: true, min: 0, max: 100 },
    note: { type: String, default: '' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
)
commissionRuleSchema.index({ service: 1, partner: 1 }, { unique: true })
export const CommissionRule = mongoose.model('CommissionRule', commissionRuleSchema)

/** Money sent to a partner's bank. Marked paid by finance with the bank reference (UTR). */
const payoutSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: refByRoleField('role'), required: true },
    role: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['pending', 'paid', 'cancelled'], default: 'pending' },
    bank: { holder: String, bankName: String, ifsc: String, last4: String },
    reference: { type: String, default: '' }, // UTR / transaction id
    note: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    paidAt: Date,
  },
  { timestamps: true }
)
payoutSchema.index({ user: 1, createdAt: -1 })
export const Payout = mongoose.model('Payout', payoutSchema)

/** Discount codes managed in Admin → Offers & coupons. */
const couponSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: '' },
    type: { type: String, enum: ['percent', 'flat'], required: true },
    value: { type: Number, required: true, min: 0 },
    maxDiscount: { type: Number, default: 0 }, // 0 = no cap (percent only)
    minAmount: { type: Number, default: 0 },
    services: { type: [String], default: [] }, // empty = all services
    validFrom: Date,
    validTo: Date,
    usageLimit: { type: Number, default: 0 }, // 0 = unlimited
    perUserLimit: { type: Number, default: 1 },
    usedCount: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
)
export const Coupon = mongoose.model('Coupon', couponSchema)

const couponRedemptionSchema = new Schema(
  {
    coupon: { type: Schema.Types.ObjectId, ref: 'Coupon', required: true },
    code: String,
    customer: { type: Schema.Types.ObjectId, ref: 'CustomerAccount', required: true },
    payment: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
      required: true,
      unique: true,
    },
    discount: Number,
  },
  { timestamps: true }
)
couponRedemptionSchema.index({ coupon: 1, customer: 1 })
export const CouponRedemption = mongoose.model('CouponRedemption', couponRedemptionSchema)
