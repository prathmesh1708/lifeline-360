import mongoose from 'mongoose'

const { Schema } = mongoose

/**
 * One in-app call between the two people on a job: a customer and the ambulance
 * driver, delivery rider, caretaker or pharmacy looking after them.
 *
 * Nobody is shown anybody's number: the provider rings the caller first, then
 * dials the other person in, and both see the Lifeline 360 number. This row is
 * the record of it, shown in the admin panel and counted by the per-job limit.
 *
 * queued      – asked for, nothing rung yet
 * ringing     – the caller's own phone is ringing
 * connecting  – the caller picked up; the other person's phone is ringing
 * in_progress – both are on the line
 * completed   – they spoke and hung up
 * no_answer / busy / cancelled / failed – they never spoke
 */
export const CALL_STATUSES = ['queued', 'ringing', 'connecting', 'in_progress', 'completed', 'no_answer', 'busy', 'cancelled', 'failed']
export const CALL_LIVE = ['queued', 'ringing', 'connecting', 'in_progress']

/**
 * What a call can be about. For medicines: `medicine` is customer and rider
 * (delivery id), `medicine_order` customer and pharmacy, `medicine_pickup`
 * pharmacy and rider (both by order id).
 */
export const CALL_SERVICES = ['ambulance', 'medicine', 'medicine_order', 'medicine_pickup', 'nursing']

const callSessionSchema = new Schema(
  {
    service: { type: String, enum: CALL_SERVICES, required: true },
    /** The booking, delivery or order the two people are on together. */
    bookingId: { type: Schema.Types.ObjectId, required: true },
    bookingCode: { type: String, default: '' },

    /** Who pressed call and who was rung. Names and roles only, never numbers. */
    caller: { type: Schema.Types.ObjectId, required: true },
    callerRole: { type: String, required: true },
    callerName: { type: String, default: '' },
    callee: { type: Schema.Types.ObjectId, required: true },
    calleeRole: { type: String, required: true },
    calleeName: { type: String, default: '' },

    provider: { type: String, default: 'console' },
    /** The provider's own id for the call, for matching against their logs. */
    providerCallId: { type: String, default: '' },
    status: { type: String, enum: CALL_STATUSES, default: 'queued' },
    /** Why the provider would not place it. Admin only. */
    failureReason: { type: String, default: '' },
    answeredAt: Date,
    endedAt: Date,
    durationSec: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'call_sessions' }
)

callSessionSchema.index({ service: 1, bookingId: 1, createdAt: -1 })
callSessionSchema.index({ caller: 1, createdAt: -1 })

export default mongoose.model('CallSession', callSessionSchema)
