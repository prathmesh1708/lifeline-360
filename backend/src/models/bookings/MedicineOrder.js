import mongoose from 'mongoose'

const { Schema } = mongoose

/**
 * searching   – looking for a pharmacy (offered to one at a time)
 * new         – offered to a pharmacy; it must accept before `offer.expiresAt`
 * quote_sent  – the pharmacy changed items/prices (prescription or stock); waiting for the customer
 * packing     – accepted (and quote approved, if any); being packed
 * ready       – packed, waiting to go out (a rider may be being looked for)
 * picked_up   – a Lifeline rider has the medicines and is on the way
 * delivered   – handed to the customer (completes the order)
 * cancelled   – by the customer (before packing) or an admin
 * no_vendor   – no pharmacy could take it
 */
export const MEDICINE_STATUSES = [
  'searching',
  'new',
  'quote_sent',
  'packing',
  'ready',
  'picked_up',
  'delivered',
  'cancelled',
  'no_vendor',
]
export const MEDICINE_ACTIVE = [
  'searching',
  'new',
  'quote_sent',
  'packing',
  'ready',
  'picked_up',
]

const itemSchema = new Schema(
  {
    medicine: { type: String, required: true }, // Medicine.code
    name: String,
    pack: String,
    rx: Boolean,
    qty: { type: Number, required: true, min: 1 },
    mrp: Number,
    price: Number, // per unit, as charged
    unavailable: { type: Boolean, default: false },
    substitute: { type: String, default: '' },
  },
  { _id: false }
)

const point = { lat: Number, lng: Number }

const medicineOrderSchema = new Schema(
  {
    code: { type: String, required: true, unique: true }, // LL-M-12345
    customer: { type: Schema.Types.ObjectId, ref: 'CustomerAccount', required: true },
    status: { type: String, enum: MEDICINE_STATUSES, default: 'searching' },
    /** Why routing found no pharmacy: no_open_store | out_of_range | not_stocked | all_declined. */
    noVendorReason: { type: String, default: '' },
    // A prescription-only order starts empty; the pharmacy fills it in from the photo.
    items: {
      type: [itemSchema],
      validate: {
        validator(v) {
          return v.length > 0 || Boolean(this.prescription?.file)
        },
        message: 'Add medicines or upload a prescription',
      },
    },
    prescription: {
      file: { type: Schema.Types.ObjectId, ref: 'PrivateFile' },
      note: String,
      /** Read off the photo by AI and matched to the catalogue. Suggestions only: the pharmacist confirms. */
      extractionStatus: { type: String, enum: ['pending', 'done', 'failed', 'off'] },
      doctor: String,
      extracted: [
        {
          _id: false,
          text: String, // as written
          strength: String,
          dosage: String,
          days: Number,
          qty: Number, // suggested
          confidence: Number, // 0..1, of the match
          status: { type: String, enum: ['matched', 'suggested', 'unmatched'] },
          medicine: String, // Medicine.code when matched / best suggestion
          name: String, // its catalogue name and pack, for display
          pack: String,
          alternatives: [String], // other Medicine.codes
        },
      ],
    },
    needsPrescription: { type: Boolean, default: false },
    address: {
      label: String,
      line: { type: String, required: true },
      area: String,
      city: String,
      pincode: String,
      location: point,
    },
    paymentMethod: { type: String, enum: ['cod', 'online'], default: 'cod' },
    /** 4-digit code the customer gives the delivery person; the pharmacy enters it to mark delivered. */
    deliveryOtp: String,
    /** Delivery charge and free-delivery limit when the order was placed; later admin changes don't touch it. */
    deliveryTerms: { fee: Number, freeAbove: Number },
    totals: {
      items: Number, // sum of available items
      deliveryFee: Number,
      total: Number,
      commission: Number,
      commissionPercent: Number,
      vendorShare: Number,
    },
    vendor: { type: Schema.Types.ObjectId, ref: 'VendorAccount' },
    /**
     * The Lifeline rider's delivery (models/bookings/MedicineDelivery.js).
     * Unset means the pharmacy delivered it with its own rider, as it did
     * before delivery riders existed.
     */
    delivery: { type: Schema.Types.ObjectId, ref: 'MedicineDelivery', default: null },
    vendorSnapshot: { name: String, area: String, phone: String },
    offer: {
      vendor: { type: Schema.Types.ObjectId, ref: 'VendorAccount' },
      expiresAt: Date,
    },
    offers: [
      {
        vendor: { type: Schema.Types.ObjectId, ref: 'VendorAccount' },
        distanceKm: Number,
        itemsInStock: Number,
        offeredAt: Date,
        response: {
          type: String,
          enum: ['accepted', 'rejected', 'timeout', 'withdrawn'],
        },
        reason: String,
        at: Date,
      },
    ],
    quoteSentAt: Date,
    readyAt: Date,
    deliveredAt: Date,
    cashCollected: { type: Boolean, default: false },
    payment: {
      status: { type: String, enum: ['due', 'paid'] },
      method: { type: String, enum: ['online', 'cash'] },
      paymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
      amount: Number,
      discount: Number,
    },
    timeline: [
      { status: String, at: { type: Date, default: Date.now }, by: String, note: String },
    ],
    cancelReason: { type: String, default: '' },
    cancelledBy: { type: String, default: '' },
  },
  { timestamps: true }
)
medicineOrderSchema.index({ status: 1, createdAt: -1 })
medicineOrderSchema.index({ customer: 1, createdAt: -1 })
medicineOrderSchema.index({ vendor: 1, status: 1 })
medicineOrderSchema.index({ 'offer.vendor': 1, status: 1 })
medicineOrderSchema.index({ 'prescription.file': 1 })

export default mongoose.model('MedicineOrder', medicineOrderSchema)
