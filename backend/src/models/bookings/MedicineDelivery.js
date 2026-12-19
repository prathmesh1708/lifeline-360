import mongoose from 'mongoose'

const { Schema } = mongoose

/**
 * One rider's delivery of one medicine order (Phase 16).
 *
 * Kept in its own collection rather than inside the order because it is its
 * own booking: it has a rider, a pickup, a drop, its own offer history and
 * its own times. The order points at it (`MedicineOrder.delivery`); an order
 * with no delivery document was delivered by the pharmacy itself.
 *
 * searching  – looking for a rider (nobody asked yet)
 * offered    – on one rider's screen; they must accept before `offer.expiresAt`
 * assigned   – a rider took it and is going to the pharmacy
 * picked_up  – the rider has the medicines and is going to the customer
 * delivered  – handed over against the customer's 4-digit code
 * no_rider   – nobody was available; the pharmacy delivers it itself
 * cancelled  – the order was cancelled underneath it
 */
export const DELIVERY_STATUSES = [
  'searching',
  'offered',
  'assigned',
  'picked_up',
  'delivered',
  'no_rider',
  'cancelled',
]
/** Statuses where a rider is still expected to do something. */
export const DELIVERY_ACTIVE = ['searching', 'offered', 'assigned', 'picked_up']

const point = { lat: Number, lng: Number }

const offerSchema = new Schema(
  {
    rider: { type: Schema.Types.ObjectId, ref: 'MedicineDeliveryAccount' },
    distanceKm: Number,
    etaMinutes: Number,
    offeredAt: Date,
    response: { type: String, enum: ['accepted', 'declined', 'timeout', 'withdrawn'] },
    reason: String,
    at: Date,
  },
  { _id: false }
)

const medicineDeliverySchema = new Schema(
  {
    code: { type: String, required: true, unique: true }, // LL-D-12345
    /** The order being delivered. One order has at most one delivery. */
    order: {
      type: Schema.Types.ObjectId,
      ref: 'MedicineOrder',
      required: true,
      unique: true,
    },
    customer: { type: Schema.Types.ObjectId, ref: 'CustomerAccount', required: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'VendorAccount', required: true },
    rider: { type: Schema.Types.ObjectId, ref: 'MedicineDeliveryAccount', default: null },
    /**
     * Shown to the customer while the delivery is live. Never carries a phone
     * number. `photo` is the PrivateFile an admin approved, sent as a signed link.
     */
    riderSnapshot: {
      name: String,
      vehicle: String,
      plate: String,
      photo: { type: Schema.Types.ObjectId, ref: 'PrivateFile' },
    },
    status: { type: String, enum: DELIVERY_STATUSES, default: 'searching' },
    /** The pharmacy. The rider needs its phone; the customer never sees it. */
    pickup: { name: String, area: String, line: String, phone: String, location: point },
    drop: { line: String, area: String, city: String, pincode: String, location: point },
    paymentMethod: { type: String, enum: ['cod', 'online'], default: 'cod' },
    /** What the rider collects at the door: 0 when the order is already paid. */
    collectAmount: { type: Number, default: 0 },
    /**
     * What the rider's earning is worked out from: the order's delivery fee, or
     * the admin's `medicine.riderPayWhenFree` when delivery was free. Fixed when
     * the job is created.
     */
    deliveryFee: { type: Number, default: 0 },
    /**
     * Lifeline's cut of the delivery fee, from Admin → Pricing & commission
     * (`medicine_delivery`). Taken when the job is created and again when a
     * rider accepts, so the figure the rider agreed to is the one they are
     * paid, even if an admin changes the rate mid-job.
     */
    commissionPercent: { type: Number, default: 0 },
    cashCollected: { type: Boolean, default: false },
    /** The offer currently on a rider's screen. */
    offer: {
      rider: { type: Schema.Types.ObjectId, ref: 'MedicineDeliveryAccount' },
      expiresAt: Date,
    },
    offers: { type: [offerSchema], default: [] },
    /** When each stage happened — read directly by reports, without walking the timeline. */
    times: {
      offeredAt: Date,
      assignedAt: Date,
      pickedUpAt: Date,
      deliveredAt: Date,
      noRiderAt: Date,
    },
    timeline: [
      { status: String, at: { type: Date, default: Date.now }, by: String, note: String },
    ],
  },
  { timestamps: true, collection: 'medicine_deliveries' }
)

medicineDeliverySchema.index({ rider: 1, status: 1 })
medicineDeliverySchema.index({ 'offer.rider': 1, status: 1 })
medicineDeliverySchema.index({ status: 1, createdAt: -1 })
medicineDeliverySchema.index({ customer: 1, createdAt: -1 })

export default mongoose.model('MedicineDelivery', medicineDeliverySchema)
