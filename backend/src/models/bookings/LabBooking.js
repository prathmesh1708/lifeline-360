import mongoose from 'mongoose'

const { Schema, model } = mongoose

/**
 * Lab test booking with home sample collection (Phase 9). Run by the Lifeline
 * operations team until labs get their own panel:
 * booked → agent_assigned → sample_collected → processing → report_ready, or cancelled.
 */
export const LAB_STATUSES = ['booked', 'agent_assigned', 'sample_collected', 'processing', 'report_ready', 'cancelled']
export const LAB_ACTIVE = ['booked', 'agent_assigned', 'sample_collected', 'processing']

const labBookingSchema = new Schema(
  {
    code: { type: String, required: true, unique: true }, // LL-L-12345
    customer: { type: Schema.Types.ObjectId, ref: 'CustomerAccount', required: true },
    status: { type: String, enum: LAB_STATUSES, default: 'booked' },
    items: [{ _id: false, test: String, name: String, kind: String, price: Number, mrp: Number, sample: String, preparation: String }],
    patient: { name: String, age: Number, gender: String, relation: String },
    slotDate: { type: String, required: true }, // YYYY-MM-DD
    slotLabel: { type: String, required: true },
    slot: { type: Schema.Types.ObjectId, ref: 'LabSlot' },
    address: { label: String, line: { type: String, required: true }, area: String, city: String, pincode: String, location: { lat: Number, lng: Number } },
    paymentMethod: { type: String, enum: ['online', 'cash'], default: 'online' },
    totals: { items: Number, mrp: Number, memberDiscount: Number, collectionFee: Number, total: Number },
    /** Lab's part (%) of the member discount when booked; a later admin change doesn't touch it. */
    discountLabShare: Number,
    agent: { name: String, phone: String, assignedAt: Date },
    collectedAt: Date,
    /** The registered lab whose tests were booked (Laboratory panel); it runs collection, testing and the report. Null = Lifeline operations run it. */
    labPartner: { type: Schema.Types.ObjectId, ref: 'Partner', default: null },
    labUser: { type: Schema.Types.ObjectId, ref: 'LabAccount', default: null },
    labName: { type: String, default: '' },
    /** Collector from the lab's own team (Partner.details.collectors[].id). */
    collectorId: { type: String, default: '' },
    rescheduled: [{ _id: false, from: String, to: String, at: { type: Date, default: Date.now }, by: String }],
    /** Partner lab processing the sample (Phase 10); its staff see the booking in their panel. */
    lab: { code: String, name: String, sentAt: Date },
    report: { file: { type: Schema.Types.ObjectId, ref: 'PrivateFile' }, note: String, uploadedAt: Date },
    payment: { status: { type: String, enum: ['due', 'paid'], default: 'due' }, method: { type: String, enum: ['online', 'cash'] }, paymentId: Schema.Types.ObjectId, amount: Number, discount: Number },
    cancelReason: String,
    cancelledBy: String,
    timeline: [{ _id: false, status: String, at: { type: Date, default: Date.now }, by: String, note: String }],
  },
  { timestamps: true }
)
labBookingSchema.index({ customer: 1, createdAt: -1 })
labBookingSchema.index({ slotDate: 1, slot: 1, status: 1 })
labBookingSchema.index({ status: 1, createdAt: -1 })
labBookingSchema.index({ 'lab.code': 1, status: 1, createdAt: -1 })
labBookingSchema.index({ labPartner: 1, status: 1, slotDate: 1 })
labBookingSchema.index({ labPartner: 1, createdAt: -1 })

export default model('LabBooking', labBookingSchema)
