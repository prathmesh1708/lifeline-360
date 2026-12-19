import mongoose from 'mongoose'

const { Schema } = mongoose

/**
 * One payment schema per service (Mongoose discriminators on `Payment`, keyed
 * by `service`). They share the `payments` collection — so refunds, the
 * webhook, admin reports and the customer's history still query one place —
 * but each carries a `details` snapshot of what was paid for, taken when the
 * payment is created.
 */
const opts = { _id: false }
const party = { id: Schema.Types.ObjectId, name: String }

const SCHEMAS = {
  ambulance: new Schema(
    {
      details: new Schema(
        {
          vehicleType: String,
          vehicleTypeName: String,
          distanceKm: Number,
          breakdown: { base: Number, distance: Number },
          driver: party,
          hospital: { code: String, name: String },
          pickup: String,
        },
        opts
      ),
    },
    opts
  ),
  medicine: new Schema(
    {
      details: new Schema(
        {
          items: [{ _id: false, name: String, qty: Number, price: Number }],
          itemsTotal: Number,
          deliveryFee: Number,
          vendor: party,
        },
        opts
      ),
    },
    opts
  ),
  nursing: new Schema(
    {
      details: new Schema({ serviceName: String, caretaker: party, shiftHours: Number, startDate: Date, days: Number }, opts),
    },
    opts
  ),
  lab: new Schema(
    {
      details: new Schema(
        {
          lab: party,
          tests: [{ _id: false, name: String, price: Number }],
          collectionType: String,
          slotDate: String, // YYYY-MM-DD
          slot: String,
        },
        opts
      ),
    },
    opts
  ),
  doctor: new Schema(
    {
      details: new Schema({ doctor: party, specialty: String, mode: String, date: String, time: String }, opts),
    },
    opts
  ),
  membership: new Schema(
    {
      details: new Schema({ plan: String, planName: String, periodStart: Date, periodEnd: Date }, opts),
    },
    opts
  ),
  // The one-off charge for verifying a customer's Ayushman (PM-JAY) card. The
  // card number is kept partly masked: a payment row is read in admin reports
  // and exports, which is not where a full PM-JAY number belongs.
  ayushman: new Schema(
    {
      details: new Schema({ cardNumberMasked: String, holderName: String, approvedAt: Date }, opts),
    },
    opts
  ),
}

const NAMES = { ambulance: 'AmbulancePayment', medicine: 'MedicinePayment', nursing: 'NursingPayment', lab: 'LabPayment', doctor: 'DoctorPayment', membership: 'MembershipPayment', ayushman: 'AyushmanPayment' }

/** Registers the per-service payment models on the base `Payment` model. */
export function registerPaymentModels(Payment) {
  const models = Object.fromEntries(
    Object.entries(SCHEMAS).map(([service, schema]) => [service, mongoose.models[NAMES[service]] || Payment.discriminator(NAMES[service], schema, service)])
  )
  return { models, modelFor: (service) => models[service] || Payment }
}
