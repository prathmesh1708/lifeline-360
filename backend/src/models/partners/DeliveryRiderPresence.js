import mongoose from 'mongoose'

/**
 * A medicine delivery rider's live state: online or not, last GPS fix, current
 * delivery. One document per rider, updated many times a minute while online.
 *
 * Separate from DriverPresence because that one belongs to an ambulance driver:
 * its `user` points at driver_logins and its `busyWith` at an AmbulanceBooking.
 * Keeping them apart is what stops a rider being offered a trip, or a driver a
 * delivery.
 */
const deliveryRiderPresenceSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MedicineDeliveryAccount',
      required: true,
      unique: true,
    },
    partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true },
    online: { type: Boolean, default: false },
    location: { lat: Number, lng: Number, heading: Number, accuracy: Number },
    locationAt: Date,
    /** Set while the rider has an offer on screen or a delivery in progress. */
    busyWith: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MedicineDelivery',
      default: null,
    },
    onlineSince: Date,
  },
  { timestamps: true }
)

deliveryRiderPresenceSchema.index({ online: 1, busyWith: 1 })

export default mongoose.model('DeliveryRiderPresence', deliveryRiderPresenceSchema)
