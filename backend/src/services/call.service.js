import AmbulanceBooking, { ACTIVE_STATUSES } from '../models/bookings/AmbulanceBooking.js'
import MedicineDelivery, { DELIVERY_ACTIVE } from '../models/bookings/MedicineDelivery.js'
import MedicineOrder from '../models/bookings/MedicineOrder.js'
import NursingBooking, { NURSING_ACTIVE } from '../models/bookings/NursingBooking.js'
import CallSession, { CALL_LIVE } from '../models/system/CallSession.js'
import { accountModel } from '../models/auth/accounts.js'
import { env, isProduction } from '../config/env.js'
import { emitToUser } from '../sockets/index.js'
import { ApiError } from '../utils/ApiError.js'
import { getSetting } from './settings.service.js'
import { endTwilioCall, placeTwilioCall, twilioVoiceMissing } from './twilioVoice.service.js'

/**
 * In-app calling between the two people on a job. Neither ever learns the
 * other's number, which is why this goes through a provider and not `tel:`.
 *
 * CALL_PROVIDER (same pattern as SMS):
 *   console — logs the call and places nothing. Development and tests only.
 *   twilio  — rings the caller, then bridges the other person in.
 */

const customer = (id) => ({ id, role: 'customer' })

/** Per service: the job's two people, and whether they may still talk about it. */
const SUBJECTS = {
  ambulance: async (id) => {
    const b = await AmbulanceBooking.findById(id).select('code customer driver driverSnapshot.name status').lean()
    return b && { code: b.code, live: ACTIVE_STATUSES.includes(b.status), people: [customer(b.customer), { id: b.driver, role: 'driver', name: b.driverSnapshot?.name }], missing: 'No driver is on this trip yet.' }
  },
  medicine: async (id) => {
    const d = await MedicineDelivery.findById(id).select('code customer rider riderSnapshot.name status').lean()
    return d && { code: d.code, live: DELIVERY_ACTIVE.includes(d.status), people: [customer(d.customer), { id: d.rider, role: 'medicine_delivery', name: d.riderSnapshot?.name }], missing: 'No rider has taken this delivery yet.' }
  },
  medicine_pickup: async (orderId) => {
    const d = await MedicineDelivery.findOne({ order: orderId }).select('code vendor pickup.name rider riderSnapshot.name status').lean()
    return d && { code: d.code, live: DELIVERY_ACTIVE.includes(d.status), people: [{ id: d.vendor, role: 'vendor', name: d.pickup?.name }, { id: d.rider, role: 'medicine_delivery', name: d.riderSnapshot?.name }], missing: 'No rider has taken this delivery yet.' }
  },
  medicine_order: async (id) => {
    const o = await MedicineOrder.findById(id).select('code customer vendor vendorSnapshot.name status').lean()
    // Only a pharmacy that has accepted: an offer it may still decline is not a reason to ring anyone.
    const accepted = ['quote_sent', 'packing', 'ready', 'picked_up'].includes(o?.status)
    return o && { code: o.code, live: accepted, people: [customer(o.customer), { id: o.vendor, role: 'vendor', name: o.vendorSnapshot?.name }], missing: 'No pharmacy has accepted this order yet.' }
  },
  nursing: async (id) => {
    const b = await NursingBooking.findById(id).select('code customer caretaker caretakerSnapshot.name status').lean()
    return b && { code: b.code, live: NURSING_ACTIVE.includes(b.status), people: [customer(b.customer), { id: b.caretaker, role: 'caretaker', name: b.caretakerSnapshot?.name }], missing: 'No caretaker has taken this booking yet.' }
  },
}

const contact = (id, role) => accountModel(role).findById(id).select('phone name status').lean()

/** A call nobody reported the end of (a lost callback) stops counting as live after this. */
const STALE_MS = 60 * 60 * 1000

const ENDED = ['completed', 'no_answer', 'busy', 'cancelled', 'failed']

/** What the apps and admin panel are shown. Never a phone number. */
export const callOut = (c) => ({
  id: String(c._id),
  service: c.service,
  bookingId: String(c.bookingId),
  bookingCode: c.bookingCode,
  status: c.status,
  callerName: c.callerName,
  callerRole: c.callerRole,
  calleeName: c.calleeName,
  calleeRole: c.calleeRole,
  /** No real phone rang: CALL_PROVIDER=console. The apps say so on screen. */
  simulated: c.provider === 'console',
  durationSec: c.durationSec,
  answeredAt: c.answeredAt || null,
  endedAt: c.endedAt || null,
  createdAt: c.createdAt,
})

/** Connects the signed-in person to the other person on one of their jobs. */
export async function startCall({ callerId, callerRole, service, bookingId }) {
  if (!(await getSetting('calls.enabled'))) {
    throw new ApiError(503, 'In-app calling is switched off right now.', { code: 'CALLS_OFF' })
  }
  const provider = env.calls.provider
  if ((isProduction && provider === 'console') || (provider === 'twilio' && twilioVoiceMissing().length)) {
    console.error(`[calls] cannot place calls: CALL_PROVIDER=${provider}${provider === 'twilio' ? `, missing ${twilioVoiceMissing().join(', ')}` : ''}`)
    throw new ApiError(503, 'Calling is not available right now.', { code: 'CALLS_NOT_CONFIGURED' })
  }

  const job = await SUBJECTS[service](bookingId)
  const me = job?.people.find((p) => p.id && String(p.id) === String(callerId) && p.role === callerRole)
  // Not this person's job (or their other login's): say nothing about it.
  if (!me) throw new ApiError(404, 'Booking not found')
  const other = job.people.find((p) => p !== me)
  if (!job.live && other.id) throw new ApiError(409, 'You can only call while the booking is active.', { code: 'JOB_CLOSED' })
  if (!other.id) throw new ApiError(409, job.missing, { code: 'NO_COUNTERPARTY' })

  // Tapping call twice must not ring everyone twice.
  const running = await CallSession.findOne({ service, bookingId, status: { $in: CALL_LIVE }, createdAt: { $gt: new Date(Date.now() - STALE_MS) } })
  if (running) {
    if (String(running.caller) === String(callerId) && running.callerRole === callerRole) return running
    throw new ApiError(409, 'They are calling you right now. Please answer your phone.', { code: 'CALL_IN_PROGRESS' })
  }

  const limit = Number(await getSetting('calls.perJobLimit')) || 0
  if (limit) {
    const used = await CallSession.countDocuments({ service, bookingId, caller: callerId, callerRole, status: { $ne: 'failed' } })
    if (used >= limit) {
      throw new ApiError(429, `You have already called ${limit} times about this booking. Contact support if you still need help.`, { code: 'CALL_LIMIT' })
    }
  }

  const [from, to] = await Promise.all([contact(callerId, callerRole), contact(other.id, other.role)])
  if (!from?.phone || !to?.phone || to.status !== 'active') {
    throw new ApiError(409, 'They cannot be called right now.', { code: 'NOT_REACHABLE' })
  }

  const call = await CallSession.create({
    service,
    bookingId,
    bookingCode: job.code,
    caller: callerId,
    callerRole,
    callerName: me.name || from.name || '',
    callee: other.id,
    calleeRole: other.role,
    calleeName: other.name || to.name || '',
    provider,
  })

  if (provider !== 'twilio') {
    console.log(`[calls:console] ${call.bookingCode}: ${callerRole} → ${other.role} (no real call placed)`)
    call.status = 'completed'
    call.endedAt = new Date()
    await call.save()
    return call
  }
  try {
    const sid = await placeTwilioCall({ from: from.phone, to: to.phone, sessionId: String(call._id) })
    // Only the id: a callback may already have moved the status on.
    return await CallSession.findByIdAndUpdate(call._id, { providerCallId: sid }, { returnDocument: 'after' })
  } catch (err) {
    console.error(`[calls] ${call.bookingCode}: ${err.message}`)
    await CallSession.updateOne({ _id: call._id }, { status: 'failed', failureReason: err.message, endedAt: new Date() })
    throw new ApiError(502, 'The call could not be connected. Please try again.', { code: 'CALL_FAILED' })
  }
}

const mine = (id, userId, role) => ({ _id: id, $or: [{ caller: userId, callerRole: role }, { callee: userId, calleeRole: role }] })

export async function getCall(id, userId, role) {
  const call = await CallSession.findOne(mine(id, userId, role))
  if (!call) throw new ApiError(404, 'Call not found')
  return call
}

/** Either person hangs up from the app. */
export async function endCall(id, userId, role) {
  const call = await getCall(id, userId, role)
  if (!CALL_LIVE.includes(call.status)) return call
  if (call.provider === 'twilio' && call.providerCallId) {
    try {
      await endTwilioCall(call.providerCallId)
    } catch (err) {
      console.error(`[calls] hang up ${call.bookingCode}: ${err.message}`)
      throw new ApiError(502, 'Could not end the call from here. Please hang up on your phone.', { code: 'CALL_FAILED' })
    }
  }
  return (await moveTo(call._id, call.answeredAt ? 'completed' : 'cancelled')) || getCall(id, userId, role)
}

/** Statuses each step may follow, so late or repeated callbacks cannot move a call backwards. */
const BEFORE = {
  ringing: ['queued'],
  connecting: ['queued', 'ringing'],
  in_progress: ['queued', 'ringing', 'connecting'],
}

async function moveTo(id, status, durationSec) {
  const set = { status }
  if (status === 'in_progress') set.answeredAt = new Date()
  if (ENDED.includes(status)) set.endedAt = new Date()
  if (durationSec) set.durationSec = durationSec
  const call = await CallSession.findOneAndUpdate({ _id: id, status: { $in: BEFORE[status] || CALL_LIVE } }, set, { returnDocument: 'after' })
  if (call) {
    const out = callOut(call)
    emitToUser(String(call.caller), 'call:update', out)
    emitToUser(String(call.callee), 'call:update', out)
  }
  return call
}

const UNANSWERED = { busy: 'busy', 'no-answer': 'no_answer', failed: 'failed', canceled: 'cancelled' }

/** One signed Twilio callback about one leg of a call. */
export async function recordTwilioStatus({ sessionId, leg, status, durationSec }) {
  const call = await CallSession.findOne({ _id: sessionId, provider: 'twilio' })
  if (!call) return null
  const seconds = Math.max(0, Number(durationSec) || 0)
  if (UNANSWERED[status]) return moveTo(call._id, UNANSWERED[status])
  if (leg === 'callee') {
    if (status === 'ringing') return moveTo(call._id, 'connecting')
    if (status === 'in-progress') return moveTo(call._id, 'in_progress')
    if (status === 'completed') {
      const ended = await moveTo(call._id, 'completed', seconds)
      // The caller's leg may have closed the call first; keep the time they actually spoke.
      if (!ended && seconds) await CallSession.updateOne({ _id: call._id, status: 'completed' }, { durationSec: seconds })
      return ended
    }
    return null
  }
  if (status === 'ringing') return moveTo(call._id, 'ringing')
  if (status === 'in-progress') return moveTo(call._id, 'connecting')
  // The caller hung up: they spoke only if the other person had answered.
  if (status === 'completed') return moveTo(call._id, call.answeredAt ? 'completed' : 'no_answer')
  return null
}

/** Admin: every call about these jobs, newest first. */
export const callsFor = (ids) => CallSession.find({ bookingId: { $in: ids } }).sort({ createdAt: -1 }).limit(100).lean()
