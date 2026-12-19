import { callOut, callsFor, endCall, getCall, startCall } from '../services/call.service.js'
import { ApiError } from '../utils/ApiError.js'

const OBJECT_ID = /^[a-f\d]{24}$/i
const callId = (req) => {
  if (!OBJECT_ID.test(req.params.id)) throw new ApiError(404, 'Call not found')
  return req.params.id
}

export async function start(req, res) {
  const call = await startCall({ callerId: req.user._id, callerRole: req.accountRole, ...req.body })
  res.status(201).json({ success: true, data: callOut(call) })
}

export async function get(req, res) {
  res.json({ success: true, data: callOut(await getCall(callId(req), req.user._id, req.accountRole)) })
}

export async function end(req, res) {
  res.json({ success: true, data: callOut(await endCall(callId(req), req.user._id, req.accountRole)) })
}

/** Admin: GET /admin/calls?booking=<id>[,<id>] — a medicine order and its delivery are two ids. */
export async function listForBooking(req, res) {
  const ids = String(req.query.booking || '').split(',').filter((id) => OBJECT_ID.test(id)).slice(0, 5)
  const calls = ids.length ? await callsFor(ids) : []
  res.json({ success: true, data: calls.map((c) => ({ ...callOut(c), failureReason: c.failureReason })) })
}
