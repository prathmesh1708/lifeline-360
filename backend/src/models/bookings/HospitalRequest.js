import mongoose from 'mongoose'

const { Schema, model } = mongoose

/**
 * Admission request to an Ayushman (PM-JAY) empanelled hospital.
 *
 * Only a customer whose Ayushman card an admin has verified can raise one
 * (services/ayushman.service.js). It goes to one registered hospital, which
 * answers from its panel (/hospital); the operations team can see and cancel
 * it from the admin panel.
 *
 * pending → accepted (admission date + department given) | declined
 *         → admitted → completed; or cancelled at any point before admission.
 *
 * Free of charge: PM-JAY treatment is paid by the scheme, so there is no
 * Payment attached (same as a blood request).
 */
export const HOSPITAL_REQUEST_STATUSES = ['pending', 'accepted', 'declined', 'admitted', 'completed', 'cancelled']
export const HOSPITAL_URGENCY = ['Planned', 'Urgent', 'Emergency']

const hospitalRequestSchema = new Schema(
  {
    code: { type: String, required: true, unique: true }, // LL-H-12345
    customer: { type: Schema.Types.ObjectId, ref: 'CustomerAccount', required: true },
    status: { type: String, enum: HOSPITAL_REQUEST_STATUSES, default: 'pending' },
    /** The listing the customer picked, plus a snapshot so the request still reads right if it changes. */
    hospital: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true },
    hospitalSnapshot: { code: String, name: String, area: String, city: String, phone: String, address: String },
    /** The partner that answers in the panel (null once set to a directory row — never offered there). */
    partner: { type: Schema.Types.ObjectId, ref: 'Partner', default: null },
    patient: {
      name: { type: String, required: true },
      age: Number,
      gender: { type: String, default: '' },
      relation: { type: String, default: '' }, // Self, Father, …
    },
    /** The card as it stood when the request was raised, so a later change can't rewrite history. */
    ayushman: {
      number: String,
      holderName: String,
      verified: { type: Boolean, default: false },
      documentId: { type: Schema.Types.ObjectId, ref: 'CustomerDocument' },
    },
    speciality: { type: String, default: '' },
    reason: { type: String, default: '' }, // what the patient needs
    preferredDate: { type: String, default: '' }, // YYYY-MM-DD
    urgency: { type: String, enum: HOSPITAL_URGENCY, default: 'Planned' },
    contactPhone: { type: String, default: '' },
    /** Referral letters, earlier reports (PrivateFile ids). */
    attachments: [{ type: Schema.Types.ObjectId, ref: 'PrivateFile' }],
    /** The hospital's answer: when to come, where, and who to ask for. */
    response: {
      message: String,
      admitDate: String, // YYYY-MM-DD
      department: String,
      contactPerson: String,
      contactPhone: String,
      respondedAt: Date,
    },
    admittedAt: Date,
    dischargedAt: Date,
    declineReason: String,
    cancelReason: String,
    cancelledBy: String,
    timeline: [{ _id: false, status: String, at: { type: Date, default: Date.now }, by: String, note: String }],
  },
  { timestamps: true }
)
hospitalRequestSchema.index({ customer: 1, createdAt: -1 })
hospitalRequestSchema.index({ partner: 1, status: 1, createdAt: -1 })
hospitalRequestSchema.index({ status: 1, urgency: 1, createdAt: 1 })

export default model('HospitalRequest', hospitalRequestSchema)
