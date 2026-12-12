import mongoose from 'mongoose'

const { Schema } = mongoose

/**
 * searching  – looking for a driver (offers go out one at a time)
 * accepted   – driver on the way to the pickup
 * arrived    – driver at the pickup
 * on_board   – patient on board, heading to hospital
 * reached    – at the hospital
 * completed  – trip closed by the driver
 * cancelled  – cancelled by the customer or an admin
 * no_driver  – nobody accepted; the customer can try again or an admin can assign
 */
export const AMBULANCE_STATUSES = ['searching', 'accepted', 'arrived', 'on_board', 'reached', 'completed', 'cancelled', 'no_driver']
export const ACTIVE_STATUSES = ['searching', 'accepted', 'arrived', 'on_board', 'reached']
/** The order a driver moves a trip through. */
export const TRIP_FLOW = ['accepted', 'arrived', 'on_board', 'reached', 'completed']

const point = { lat: Number, lng: Number }

const ambulanceBookingSchema = new Schema(
  {
    code: { type: String, required: true, unique: true }, // LL-A-12345
    customer: { type: Schema.Types.ObjectId, ref: 'CustomerAccount', required: true },
    status: { type: String, enum: AMBULANCE_STATUSES, default: 'searching' },
    /** One-tap SOS from the app's emergency button: no form, broadcast to every free driver at once. */
    emergency: { type: Boolean, default: false },
    ambulanceType: { type: String, required: true }, // AmbulanceType.code
    ambulanceTypeName: String,
    patient: {
      name: { type: String, default: '' },
      age: Number,
      gender: { type: String, default: '' },
      condition: { type: String, default: '' },
      phone: { type: String, default: '' }, // contact at the pickup
    },
    pickup: {
      address: { type: String, required: true },
      landmark: { type: String, default: '' },
      location: point,
    },
    hospital: {
      code: String,
      name: { type: String, default: '' },
      address: { type: String, default: '' },
      location: point,
    },
    distanceKm: Number, // pickup → hospital, by road (straight line when maps are off)
    /** Pickup → hospital road route, for the booking preview and the second leg. */
    tripRoute: {
      polyline: String, // Google encoded polyline
      distanceMeters: Number,
      durationSec: Number,
      source: { type: String, enum: ['google', 'estimate'] },
    },
    /** Where the driver is driving right now: to the pickup, then to the hospital. Recomputed on deviation. */
    liveRoute: {
      leg: { type: String, enum: ['to_pickup', 'to_hospital'] },
      polyline: String,
      distanceMeters: Number,
      durationSec: Number,
      source: { type: String, enum: ['google', 'estimate'] },
      computedAt: Date,
    },
    /** Latest ETA to the current target, from the live route. */
    eta: { minutes: Number, distanceKm: Number, at: Date },
    fare: {
      estimate: Number,
      min: Number,
      max: Number,
      final: Number,
      commission: Number,
      commissionPercent: Number,
      driverShare: Number,
      /** Split of the final fare, set when the trip completes (shown on both apps). */
      breakdown: { base: Number, distance: Number },
    },
    /** How the customer chose to pay when booking; they can switch until it's paid. */
    paymentMethod: { type: String, enum: ['online', 'cash'], default: 'cash' },
    /** Set once the customer pays (online or cash to the driver) — Phase 6. */
    payment: {
      status: { type: String, enum: ['due', 'paid'] },
      method: { type: String, enum: ['online', 'cash'] },
      paymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
      amount: Number,
      discount: Number,
    },
    driver: { type: Schema.Types.ObjectId, ref: 'DriverAccount' },
    driverPartner: { type: Schema.Types.ObjectId, ref: 'Partner' },
    driverSnapshot: {
      name: String,
      phone: String,
      plate: String,
      vehicleModel: String,
    },
    driverLocation: { lat: Number, lng: Number, heading: Number, at: Date },
    /**
     * An SOS round: the same request shown to every nearby free driver at once,
     * first accept wins. Ordinary bookings never set this.
     */
    broadcast: {
      startedAt: Date,
      expiresAt: Date,
      /** Set once the round is closed out, so it is never closed twice. */
      endedAt: Date,
      drivers: [
        {
          driver: { type: Schema.Types.ObjectId, ref: 'DriverAccount' },
          distanceKm: Number,
          etaMinutes: Number,
          notifiedAt: Date,
          response: { type: String, enum: ['accepted', 'declined', 'missed'] },
          at: Date,
        },
      ],
    },
    /** Current offer (one driver at a time). */
    offer: {
      driver: { type: Schema.Types.ObjectId, ref: 'DriverAccount' },
      expiresAt: Date,
    },
    /** Every driver asked, and what happened. */
    offers: [
      {
        driver: { type: Schema.Types.ObjectId, ref: 'DriverAccount' },
        distanceKm: Number, // driver → pickup, by road when known
        etaMinutes: Number,
        offeredAt: Date,
        response: { type: String, enum: ['accepted', 'declined', 'timeout', 'withdrawn'] },
        reason: String,
        at: Date,
      },
    ],
    timeline: [{ status: String, at: { type: Date, default: Date.now }, by: String, note: String }],
    cancelReason: { type: String, default: '' },
    cancelledBy: { type: String, enum: ['', 'customer', 'admin', 'system'], default: '' },
    paymentCollected: { type: Boolean, default: false },
    rating: Number,
    source: { type: String, enum: ['app', 'admin', 'sos'], default: 'app' },
  },
  { timestamps: true }
)

ambulanceBookingSchema.index({ status: 1, createdAt: -1 })
ambulanceBookingSchema.index({ customer: 1, createdAt: -1 })
ambulanceBookingSchema.index({ driver: 1, createdAt: -1 })
ambulanceBookingSchema.index({ 'offer.driver': 1, status: 1 })
ambulanceBookingSchema.index({ emergency: 1, status: 1, createdAt: -1 })
ambulanceBookingSchema.index({ 'broadcast.drivers.driver': 1, status: 1 })

export default mongoose.model('AmbulanceBooking', ambulanceBookingSchema)
