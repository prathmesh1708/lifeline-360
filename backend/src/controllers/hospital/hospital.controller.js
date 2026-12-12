import HospitalRequest, { HOSPITAL_REQUEST_STATUSES, HOSPITAL_URGENCY } from '../../models/bookings/HospitalRequest.js'
import { CustomerAccount } from '../../models/auth/accounts.js'
import { Hospital } from '../../models/catalog/index.js'
import { Partner } from '../../models/partners/index.js'
import { advance, cancelRequest, respond } from '../../services/hospitalRequest.service.js'
import { ensureListing, setBeds } from '../../services/hospital.service.js'
import { sendPrivateFile } from '../../services/partner.service.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex, listMeta, parseListQuery } from '../../utils/pagination.js'

/**
 * Hospital panel (/hospital on the web), mounted at /api/v1/hospital.
 * Registration and KYC use the shared partner endpoints (/api/v1/partner/*);
 * everything here needs an approved hospital and only ever touches its own
 * listing and the admission requests sent to it.
 */

/** Loads the signed-in hospital: req.partner + req.hospital. Refuses until KYC is approved. */
export async function loadHospital(req, res, next) {
  const partner = await Partner.findOne({ user: req.user._id, role: 'hospital' })
  if (!partner) throw new ApiError(403, 'Register your hospital first', { code: 'NOT_REGISTERED' })
  if (partner.status !== 'approved') {
    throw new ApiError(403, partner.status === 'suspended' ? 'Your hospital is suspended. Contact Lifeline 360 support.' : 'Your hospital is not verified yet', { code: 'NOT_APPROVED', status: partner.status })
  }
  // Approved before listings were linked (or the listing was deleted by an admin): create it now.
  let hospital = partner.details?.hospitalCode ? await Hospital.findOne({ code: partner.details.hospitalCode }) : null
  if (!hospital) hospital = await ensureListing(partner)
  req.partner = partner
  req.hospital = hospital
  next()
}

const hospitalOut = (h) => ({
  code: h.code,
  name: h.name,
  area: h.area,
  city: h.city,
  state: h.state,
  address: h.address,
  phone: h.phone,
  emergencyPhone: h.emergencyPhone,
  specialities: h.specialities || [],
  emergency24x7: Boolean(h.emergency24x7),
  ayushman: Boolean(h.ayushman),
  ayushmanCode: h.ayushmanCode || '',
  accepting: h.accepting !== false,
  beds: { total: h.beds?.total ?? 0, available: h.beds?.available ?? 0, icu: h.beds?.icu ?? 0, updatedAt: h.beds?.updatedAt ?? null },
})

/** A request as the hospital sees it: who the patient is and how to reach them. */
function requestView(r, requester) {
  return {
    id: r._id,
    code: r.code,
    status: r.status,
    patient: r.patient,
    ayushman: r.ayushman,
    speciality: r.speciality,
    reason: r.reason,
    preferredDate: r.preferredDate,
    urgency: r.urgency,
    contactPhone: r.contactPhone,
    attachments: (r.attachments || []).map(String),
    requester: requester ? { name: requester.name || '', phone: requester.phone } : undefined,
    response: r.response?.respondedAt ? r.response : null,
    declineReason: r.declineReason,
    cancelReason: r.cancelReason,
    cancelledBy: r.cancelledBy,
    admittedAt: r.admittedAt,
    dischargedAt: r.dischargedAt,
    timeline: r.timeline,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }
}

async function ownRequest(req) {
  const r = await HospitalRequest.findOne({ _id: req.params.id, partner: req.partner._id })
  if (!r) throw new ApiError(404, 'Request not found')
  return r
}

async function withRequester(r) {
  return requestView(r, await CustomerAccount.findById(r.customer).select('name phone').lean())
}

const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/* -------------------------------------------------------------- dashboard */

/** GET /hospital/overview — the dashboard in one call. */
export async function overview(req, res) {
  const partnerId = req.partner._id
  const today = startOfDay()
  const weekAgo = new Date(today.getTime() - 6 * 86400000)
  const [byStatus, todayRows, pendingList, week] = await Promise.all([
    HospitalRequest.aggregate([{ $match: { partner: partnerId } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    HospitalRequest.aggregate([{ $match: { partner: partnerId, updatedAt: { $gte: today } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    HospitalRequest.find({ partner: partnerId, status: 'pending' }).sort({ createdAt: 1 }).limit(50).lean(),
    HospitalRequest.aggregate([
      { $match: { partner: partnerId, createdAt: { $gte: weekAgo } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: '+05:30' } }, n: { $sum: 1 } } },
    ]),
  ])
  const counts = Object.fromEntries(HOSPITAL_REQUEST_STATUSES.map((s) => [s, 0]))
  for (const row of byStatus) counts[row._id] = row.n
  const todayBy = Object.fromEntries(todayRows.map((r) => [r._id, r.n]))
  const rank = { Emergency: 0, Urgent: 1, Planned: 2 }
  pendingList.sort((a, b) => rank[a.urgency] - rank[b.urgency] || a.createdAt - b.createdAt)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekAgo.getTime() + i * 86400000)
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d)
    return { date: key, requests: week.find((w) => w._id === key)?.n || 0 }
  })
  res.json({
    success: true,
    data: {
      hospital: hospitalOut(req.hospital),
      counts,
      today: { accepted: todayBy.accepted || 0, declined: todayBy.declined || 0, admitted: todayBy.admitted || 0, completed: todayBy.completed || 0 },
      pending: pendingList.slice(0, 6).map((r) => requestView(r)),
      pendingByUrgency: Object.fromEntries(HOSPITAL_URGENCY.map((u) => [u, pendingList.filter((r) => r.urgency === u).length])),
      week: days,
    },
  })
}

/** PUT /hospital/availability { accepting } — the "taking admission requests" switch customers see. */
export async function setAvailability(req, res) {
  req.hospital.accepting = req.body.accepting
  await req.hospital.save()
  res.json({ success: true, data: hospitalOut(req.hospital) })
}

/* -------------------------------------------------------------- beds */

export async function getBeds(req, res) {
  res.json({ success: true, data: hospitalOut(req.hospital) })
}

/** PUT /hospital/beds { total, available, icu } — self-declared, like blood stock. */
export async function updateBeds(req, res) {
  res.json({ success: true, data: hospitalOut(await setBeds(req.hospital, req.body)) })
}

/* -------------------------------------------------------------- requests */

const LIST_STATUS = {
  pending: ['pending'],
  active: ['pending', 'accepted', 'admitted'],
  accepted: ['accepted'],
  admitted: ['admitted'],
  history: ['completed', 'declined', 'cancelled'],
  completed: ['completed'],
  declined: ['declined'],
  cancelled: ['cancelled'],
}

/** GET /hospital/requests?status&urgency&search&page — most urgent first, then oldest. */
export async function listRequests(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt'] })
  const match = { partner: req.partner._id }
  if (LIST_STATUS[req.query.status]) match.status = { $in: LIST_STATUS[req.query.status] }
  if (HOSPITAL_URGENCY.includes(req.query.urgency)) match.urgency = req.query.urgency
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    match.$or = [{ code: rx }, { 'patient.name': rx }, { speciality: rx }, { contactPhone: rx }, { 'ayushman.number': rx }]
  }
  const history = req.query.status === 'history' || ['completed', 'declined', 'cancelled'].includes(req.query.status)
  const sort = history ? { updatedAt: -1 } : { statusRank: 1, urgencyRank: 1, createdAt: 1 }
  const [items, total, pending] = await Promise.all([
    HospitalRequest.aggregate([
      { $match: match },
      {
        $addFields: {
          statusRank: { $indexOfArray: [['pending', 'accepted', 'admitted', 'completed', 'declined', 'cancelled'], '$status'] },
          urgencyRank: { $indexOfArray: [HOSPITAL_URGENCY, '$urgency'] },
        },
      },
      { $sort: sort },
      { $skip: q.skip },
      { $limit: q.limit },
    ]),
    HospitalRequest.countDocuments(match),
    HospitalRequest.countDocuments({ partner: req.partner._id, status: 'pending' }),
  ])
  const users = await CustomerAccount.find({ _id: { $in: items.map((r) => r.customer) } }).select('name phone').lean()
  const byId = new Map(users.map((u) => [String(u._id), u]))
  res.json({ success: true, data: items.map((r) => requestView(r, byId.get(String(r.customer)))), meta: { ...listMeta(q, total), pending } })
}

export async function getRequest(req, res) {
  res.json({ success: true, data: await withRequester(await ownRequest(req)) })
}

/** POST /hospital/requests/:id/respond { decision: accept|decline, admitDate, department, … } */
export async function respondRequest(req, res) {
  await ownRequest(req)
  const r = await respond(req.params.id, req.body, 'hospital', req.partner._id)
  res.json({ success: true, data: await withRequester(r) })
}

/** POST /hospital/requests/:id/admitted — the patient came in. */
export async function admitted(req, res) {
  const r = await advance(req.params.id, 'admitted', { by: 'hospital', partnerId: req.partner._id, note: req.body?.note || '' })
  res.json({ success: true, data: await withRequester(r) })
}

/** POST /hospital/requests/:id/complete — treatment finished / discharged. */
export async function complete(req, res) {
  const r = await advance(req.params.id, 'completed', { by: 'hospital', partnerId: req.partner._id, note: req.body?.note || '' })
  res.json({ success: true, data: await withRequester(r) })
}

/** POST /hospital/requests/:id/cancel { reason } — the hospital withdraws an answer it can't keep. */
export async function cancel(req, res) {
  const r = await cancelRequest(req.params.id, { by: 'hospital', reason: req.body?.reason || '', partnerId: req.partner._id })
  res.json({ success: true, data: await withRequester(r) })
}

/** GET /hospital/requests/:id/files/:fileId — a report the patient attached. */
export async function requestFile(req, res) {
  const r = await ownRequest(req)
  if (!r.attachments?.some((a) => String(a) === req.params.fileId)) throw new ApiError(404, 'File not found')
  await sendPrivateFile(res, req.params.fileId)
}
