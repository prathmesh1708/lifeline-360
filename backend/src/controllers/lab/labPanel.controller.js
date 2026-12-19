import crypto from 'node:crypto'
import mongoose from 'mongoose'
import LabBooking from '../../models/bookings/LabBooking.js'
import { CustomerAccount } from '../../models/auth/accounts.js'
import { LabSlot, LabTest, LabTestCategory } from '../../models/catalog/index.js'
import { LedgerEntry } from '../../models/finance/index.js'
import { getOrCreatePartner, sendPrivateFile, storePrivateFile } from '../../services/partner.service.js'
import { advance, bookingOut, cancelBooking, recordLabEarning, reschedule as rescheduleBooking, slotsFor } from '../../services/lab.service.js'
import { recordCashPayment } from '../../services/payments.service.js'
import { balanceOf, commissionPercent } from '../../services/ledger.service.js'
import { getSetting } from '../../services/settings.service.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex, listMeta, parseListQuery } from '../../utils/pagination.js'

/**
 * Laboratory panel (/api/v1/lab, web panel at /lab). A registered lab signs in
 * with phone + OTP, completes KYC through the shared /partner routes, and once
 * approved runs its own catalogue and every home-collection booking for it:
 * collector → sample collected → processing → report. Everything is limited to
 * the signed-in lab's own tests and bookings.
 */

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))

/** Loads the signed-in lab (req.lab). Must be signed in from the Laboratory panel. */
export async function loadLab(req, res, next) {
  if (req.clientApp !== 'lab') throw new ApiError(403, 'Sign in to the Laboratory panel', { code: 'WRONG_APP' })
  req.lab = await getOrCreatePartner(req.user, 'lab')
  if (req.lab.status === 'suspended') throw new ApiError(403, 'Your laboratory is suspended. Contact Lifeline 360 support.', { code: 'SUSPENDED' })
  next()
}

/** Bookings work only once the lab is verified. */
export function requireApproved(req, res, next) {
  if (req.lab.status !== 'approved') throw new ApiError(403, 'Your laboratory is not verified yet. Finish KYC and wait for approval.', { code: 'NOT_APPROVED' })
  next()
}

/* --------------------------------------------------------------- views */

const collectorsOf = (lab) => (Array.isArray(lab.details?.collectors) ? lab.details.collectors : [])

function bookingView(b, customer) {
  const out = bookingOut(b)
  return {
    ...out,
    customer: customer ? { name: customer.name || 'Customer', phone: customer.phone } : undefined,
    collectorId: b.collectorId || '',
    hasReport: Boolean(b.report?.file),
    reportFileName: undefined,
    rescheduled: b.rescheduled || [],
    cancelledBy: b.cancelledBy,
    updatedAt: b.updatedAt,
  }
}

async function withCustomers(list) {
  const ids = [...new Set(list.map((b) => String(b.customer)))]
  const users = await CustomerAccount.find({ _id: { $in: ids } }).select('name phone').lean()
  const byId = new Map(users.map((u) => [String(u._id), u]))
  return list.map((b) => bookingView(b, byId.get(String(b.customer))))
}

async function ownBooking(req) {
  const b = await LabBooking.findOne({ _id: req.params.id, labPartner: req.lab._id })
  if (!b) throw new ApiError(404, 'Booking not found')
  return b
}

const one = async (b) => (await withCustomers([b]))[0]

/* --------------------------------------------------------------- dashboard */

/** GET /lab/dashboard */
export async function dashboard(req, res) {
  const lab = req.lab
  const day = todayIso()
  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const own = { labPartner: lab._id }
  const [byStatus, todays, recent, tests, monthReports, balance, monthEarned] = await Promise.all([
    LabBooking.aggregate([{ $match: own }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    LabBooking.find({ ...own, slotDate: day, status: { $ne: 'cancelled' } }).sort({ slotLabel: 1 }).lean(),
    LabBooking.find(own).sort({ createdAt: -1 }).limit(6).lean(),
    LabTest.aggregate([{ $match: { lab: lab._id } }, { $group: { _id: '$kind', n: { $sum: 1 }, live: { $sum: { $cond: ['$active', 1, 0] } } } }]),
    LabBooking.countDocuments({ ...own, status: 'report_ready', 'report.uploadedAt': { $gte: monthStart } }),
    balanceOf(lab.user),
    LedgerEntry.aggregate([{ $match: { user: lab.user, kind: 'earning', createdAt: { $gte: monthStart } } }, { $group: { _id: null, share: { $sum: '$amount' }, gross: { $sum: '$gross' } } }]),
  ])
  const counts = Object.fromEntries(byStatus.map((s) => [s._id, s.n]))
  const t = Object.fromEntries(tests.map((x) => [x._id, x]))
  res.json({
    success: true,
    data: {
      status: lab.status,
      name: lab.displayName,
      counts: {
        booked: counts.booked || 0,
        agent_assigned: counts.agent_assigned || 0,
        sample_collected: counts.sample_collected || 0,
        processing: counts.processing || 0,
        report_ready: counts.report_ready || 0,
        cancelled: counts.cancelled || 0,
        total: Object.values(counts).reduce((s, n) => s + n, 0),
      },
      today: { date: day, total: todays.length, unassigned: todays.filter((b) => b.status === 'booked').length, collected: todays.filter((b) => !['booked', 'agent_assigned'].includes(b.status)).length },
      todaySchedule: await withCustomers(todays),
      recent: await withCustomers(recent),
      catalogue: { tests: t.test?.n || 0, packages: t.package?.n || 0, live: (t.test?.live || 0) + (t.package?.live || 0) },
      month: { reports: monthReports, gross: monthEarned[0]?.gross || 0, earned: monthEarned[0]?.share || 0 },
      balance,
      collectors: collectorsOf(lab).filter((c) => c.active !== false).length,
    },
  })
}

/* --------------------------------------------------------------- catalogue */

/** GET /lab/categories — admin-managed groups the lab files its tests under. */
export async function categories(req, res) {
  const list = await LabTestCategory.find({ active: true }).sort({ sortOrder: 1, name: 1 }).lean()
  res.json({ success: true, data: list.map((c) => ({ id: c.code, name: c.name, description: c.description })) })
}

const testView = (t) => ({
  id: t._id,
  code: t.code,
  name: t.name,
  kind: t.kind,
  category: t.category || '',
  price: t.price,
  mrp: t.mrp,
  testsCount: t.testsCount,
  turnaround: t.turnaround,
  sample: t.sample,
  preparation: t.preparation,
  includes: t.includes || [],
  homeCollection: t.homeCollection !== false,
  active: t.active !== false,
  updatedAt: t.updatedAt,
})

/** GET /lab/tests?kind&category&search&status=live|hidden */
export async function tests(req, res) {
  const filter = { lab: req.lab._id }
  if (['test', 'package'].includes(req.query.kind)) filter.kind = req.query.kind
  if (req.query.category) filter.category = String(req.query.category)
  if (req.query.status === 'live') filter.active = true
  if (req.query.status === 'hidden') filter.active = false
  const search = String(req.query.search || '').trim().slice(0, 80)
  if (search) filter.name = new RegExp(escapeRegex(search), 'i')
  const list = await LabTest.find(filter).sort({ kind: 1, sortOrder: 1, name: 1 }).lean()
  res.json({ success: true, data: list.map(testView) })
}

async function checkCategory(code) {
  if (code && !(await LabTestCategory.exists({ code, active: true }))) throw ApiError.validation('Please correct the highlighted fields.', { category: 'Choose a category from the list' })
}

const newTestCode = (lab) => `lb${String(lab._id).slice(-5)}-${crypto.randomBytes(3).toString('hex')}`

/** POST /lab/tests */
export async function createTest(req, res) {
  await checkCategory(req.body.category)
  if (await LabTest.exists({ lab: req.lab._id, name: new RegExp(`^${escapeRegex(req.body.name)}$`, 'i'), kind: req.body.kind })) {
    throw ApiError.validation('Please correct the highlighted fields.', { name: 'You already list a test with this name' })
  }
  const body = { ...req.body, testsCount: req.body.kind === 'package' ? Math.max(req.body.testsCount, req.body.includes.length) : 1 }
  const t = await LabTest.create({ ...body, code: newTestCode(req.lab), lab: req.lab._id, labName: req.lab.displayName })
  res.status(201).json({ success: true, data: testView(t) })
}

async function ownTest(req) {
  const t = await LabTest.findOne({ _id: req.params.id, lab: req.lab._id })
  if (!t) throw new ApiError(404, 'Test not found')
  return t
}

/** PUT /lab/tests/:id */
export async function updateTest(req, res) {
  const t = await ownTest(req)
  await checkCategory(req.body.category)
  t.set({ ...req.body, testsCount: req.body.kind === 'package' ? Math.max(req.body.testsCount, req.body.includes.length) : 1, labName: req.lab.displayName })
  await t.save()
  res.json({ success: true, data: testView(t) })
}

/** PATCH /lab/tests/:id { active } — show / hide for customers. */
export async function setTestActive(req, res) {
  const t = await ownTest(req)
  t.active = req.body.active
  await t.save()
  res.json({ success: true, data: testView(t) })
}

/** DELETE /lab/tests/:id — past bookings keep their own copy of the test. */
export async function deleteTest(req, res) {
  const t = await ownTest(req)
  await t.deleteOne()
  res.json({ success: true, message: 'Removed' })
}

/* --------------------------------------------------------------- collectors */

/** GET /lab/collectors — the lab's phlebotomists, with today's workload. */
export async function collectors(req, res) {
  const day = String(req.query.date && isDate(req.query.date) ? req.query.date : todayIso())
  const load = await LabBooking.aggregate([{ $match: { labPartner: req.lab._id, slotDate: day, status: { $ne: 'cancelled' }, collectorId: { $ne: '' } } }, { $group: { _id: '$collectorId', n: { $sum: 1 } } }])
  const n = new Map(load.map((l) => [l._id, l.n]))
  res.json({ success: true, data: collectorsOf(req.lab).map((c) => ({ ...c, bookingsOnDay: n.get(c.id) || 0 })) })
}

async function saveCollectors(lab, list) {
  lab.details = { ...(lab.details || {}), collectors: list }
  lab.markModified('details')
  await lab.save()
}

export async function addCollector(req, res) {
  const list = collectorsOf(req.lab)
  if (list.length >= 100) throw new ApiError(400, 'You can add up to 100 collectors')
  if (list.some((c) => c.phone === req.body.phone)) throw ApiError.validation('Please correct the highlighted fields.', { phone: 'A collector with this number is already listed' })
  const c = { id: crypto.randomBytes(4).toString('hex'), ...req.body, createdAt: new Date() }
  await saveCollectors(req.lab, [...list, c])
  res.status(201).json({ success: true, data: c })
}

export async function updateCollector(req, res) {
  const list = collectorsOf(req.lab)
  const i = list.findIndex((c) => c.id === req.params.id)
  if (i < 0) throw new ApiError(404, 'Collector not found')
  if (list.some((c, j) => j !== i && c.phone === req.body.phone)) throw ApiError.validation('Please correct the highlighted fields.', { phone: 'A collector with this number is already listed' })
  const next = [...list]
  next[i] = { ...list[i], ...req.body }
  await saveCollectors(req.lab, next)
  // Bookings already assigned show the new name / number too.
  await LabBooking.updateMany({ labPartner: req.lab._id, collectorId: req.params.id, status: 'agent_assigned' }, { 'agent.name': next[i].name, 'agent.phone': next[i].phone })
  res.json({ success: true, data: next[i] })
}

export async function removeCollector(req, res) {
  const list = collectorsOf(req.lab)
  if (!list.some((c) => c.id === req.params.id)) throw new ApiError(404, 'Collector not found')
  if (await LabBooking.exists({ labPartner: req.lab._id, collectorId: req.params.id, status: 'agent_assigned' })) {
    throw new ApiError(409, 'This collector has collections waiting — reassign them first', { code: 'HAS_BOOKINGS' })
  }
  await saveCollectors(req.lab, list.filter((c) => c.id !== req.params.id))
  res.json({ success: true, message: 'Removed' })
}

/* --------------------------------------------------------------- schedule */

/** GET /lab/slots?date — the collection slots with places left (for rescheduling). */
export async function slots(req, res) {
  const date = isDate(req.query.date) ? String(req.query.date) : todayIso()
  res.json({ success: true, data: await slotsFor(date, req.lab._id) })
}

/** GET /lab/schedule?date — one day's collections, slot by slot. */
export async function schedule(req, res) {
  const date = isDate(req.query.date) ? String(req.query.date) : todayIso()
  const [slotList, bookings] = await Promise.all([
    slotsFor(date, req.lab._id),
    LabBooking.find({ labPartner: req.lab._id, slotDate: date, status: { $ne: 'cancelled' } }).sort({ createdAt: 1 }).lean(),
  ])
  const views = await withCustomers(bookings)
  const slotDocs = await LabSlot.find({ code: { $in: slotList.map((s) => s.id) } }).select('code').lean()
  const codeOf = new Map(slotDocs.map((s) => [String(s._id), s.code]))
  const bySlot = new Map()
  bookings.forEach((b, i) => {
    const key = codeOf.get(String(b.slot)) || b.slotLabel
    if (!bySlot.has(key)) bySlot.set(key, [])
    bySlot.get(key).push(views[i])
  })
  // Week strip: bookings per day for the 7 days from `date`.
  const days = [...Array(7)].map((_, i) => {
    const d = new Date(`${date}T00:00:00`)
    d.setDate(d.getDate() + i)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })
  const perDay = await LabBooking.aggregate([{ $match: { labPartner: req.lab._id, slotDate: { $in: days }, status: { $ne: 'cancelled' } } }, { $group: { _id: '$slotDate', n: { $sum: 1 } } }])
  const dayCount = new Map(perDay.map((d) => [d._id, d.n]))
  res.json({
    success: true,
    data: {
      date,
      week: days.map((d) => ({ date: d, bookings: dayCount.get(d) || 0 })),
      slots: slotList.map((s) => ({ ...s, bookings: bySlot.get(s.id) || [] })),
      collectors: collectorsOf(req.lab).filter((c) => c.active !== false),
    },
  })
}

/* --------------------------------------------------------------- bookings */

const STATUS_FILTERS = {
  new: ['booked'],
  to_collect: ['agent_assigned'],
  in_lab: ['sample_collected', 'processing'],
  completed: ['report_ready'],
  cancelled: ['cancelled'],
  active: ['booked', 'agent_assigned', 'sample_collected', 'processing'],
}

/** GET /lab/bookings?status&date&search&page */
export async function bookings(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt', 'slotDate'] })
  const filter = { labPartner: req.lab._id }
  if (STATUS_FILTERS[req.query.status]) filter.status = { $in: STATUS_FILTERS[req.query.status] }
  else if (['booked', 'agent_assigned', 'sample_collected', 'processing', 'report_ready', 'cancelled'].includes(req.query.status)) filter.status = req.query.status
  if (isDate(req.query.date)) filter.slotDate = String(req.query.date)
  if (req.query.payment === 'due') filter['payment.status'] = { $ne: 'paid' }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    const users = await CustomerAccount.find({ $or: [{ name: rx }, { phone: rx }] }).select('_id').limit(50).lean()
    filter.$or = [{ code: rx }, { 'patient.name': rx }, { customer: { $in: users.map((u) => u._id) } }]
  }
  const own = { labPartner: req.lab._id }
  const [items, total, counts] = await Promise.all([
    LabBooking.find(filter).sort(q.sort).skip(q.skip).limit(q.limit).lean(),
    LabBooking.countDocuments(filter),
    LabBooking.aggregate([{ $match: own }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ])
  const c = Object.fromEntries(counts.map((x) => [x._id, x.n]))
  const tabCounts = Object.fromEntries(Object.entries(STATUS_FILTERS).map(([k, st]) => [k, st.reduce((s, x) => s + (c[x] || 0), 0)]))
  res.json({ success: true, data: await withCustomers(items), meta: { ...listMeta(q, total), counts: tabCounts } })
}

export async function booking(req, res) {
  res.json({ success: true, data: await one(await ownBooking(req)) })
}

const by = (req) => `lab:${req.lab.displayName || 'laboratory'}`

/** POST /lab/bookings/:id/assign { collectorId } */
export async function assign(req, res) {
  await ownBooking(req)
  const c = collectorsOf(req.lab).find((x) => x.id === req.body.collectorId && x.active !== false)
  if (!c) throw ApiError.validation('Please correct the highlighted fields.', { collectorId: 'Choose an active collector' })
  const b = await advance(req.params.id, 'assign', { collectorId: c.id, agent: { name: c.name, phone: c.phone, assignedAt: new Date() } }, c.name, { by: by(req), labPartner: req.lab._id })
  res.json({ success: true, data: await one(b) })
}

export async function collected(req, res) {
  await ownBooking(req)
  const b = await advance(req.params.id, 'collected', { collectedAt: new Date() }, undefined, { by: by(req), labPartner: req.lab._id })
  res.json({ success: true, data: await one(b) })
}

export async function processing(req, res) {
  await ownBooking(req)
  const b = await advance(req.params.id, 'processing', {}, undefined, { by: by(req), labPartner: req.lab._id })
  res.json({ success: true, data: await one(b) })
}

/** POST /lab/bookings/:id/cash — the collector took cash from the customer. */
export async function cash(req, res) {
  const b = await ownBooking(req)
  if (b.status === 'cancelled') throw new ApiError(409, 'This booking was cancelled')
  if (b.payment?.status === 'paid') throw new ApiError(409, 'This booking is already paid', { code: 'ALREADY_PAID' })
  if (['booked'].includes(b.status)) throw new ApiError(409, 'Record cash when the collector visits', { code: 'NOT_YET' })
  await recordCashPayment({ customerId: b.customer, service: 'lab', bookingId: b._id, bookingCode: b.code, amount: b.totals.total, collectedBy: b.labUser ?? req.user._id, collectedByRole: 'lab' })
  const fresh = await LabBooking.findById(b._id)
  // A report already uploaded before the cash was recorded: settle the ledger now.
  if (fresh.status === 'report_ready') await recordLabEarning(fresh)
  res.json({ success: true, data: await one(fresh) })
}

/** POST /lab/bookings/:id/report (multipart `file`, optional `note`). Re-uploading replaces the report. */
export async function report(req, res) {
  const current = await ownBooking(req)
  if (!['sample_collected', 'processing', 'report_ready'].includes(current.status)) throw new ApiError(409, 'Upload the report after the sample is collected', { code: 'STALE' })
  if (current.paymentMethod === 'cash' && current.payment?.status !== 'paid') {
    throw new ApiError(409, 'Record the cash payment before releasing the report', { code: 'CASH_DUE' })
  }
  const file = await storePrivateFile(req.file, current.customer, 'lab_report')
  const replaced = current.report?.file
  const note = String(req.body?.note || '').slice(0, 300)
  const b = await advance(req.params.id, 'report', { report: { file: file._id, note, uploadedAt: new Date() } }, replaced ? 'report replaced' : 'report uploaded', { by: by(req), labPartner: req.lab._id })
  if (replaced) await mongoose.model('PrivateFile').deleteOne({ _id: replaced })
  res.json({ success: true, data: await one(b) })
}

/** GET /lab/bookings/:id/report — the lab opens the report it uploaded. */
export async function reportFile(req, res) {
  const b = await ownBooking(req)
  if (!b.report?.file) throw new ApiError(404, 'No report yet')
  await sendPrivateFile(res, b.report.file)
}

export async function reschedule(req, res) {
  await ownBooking(req)
  const b = await rescheduleBooking(req.params.id, req.body, { by: by(req), labPartner: req.lab._id })
  res.json({ success: true, data: await one(b) })
}

export async function cancel(req, res) {
  const current = await ownBooking(req)
  if (!['booked', 'agent_assigned'].includes(current.status)) throw new ApiError(409, 'Samples already collected can’t be cancelled here — contact Lifeline support', { code: 'NOT_CANCELLABLE' })
  const b = await cancelBooking(req.params.id, { by: by(req), reason: req.body.reason, labPartner: req.lab._id })
  res.json({ success: true, data: await one(b) })
}

/* --------------------------------------------------------------- reports */

/** GET /lab/reports?status=pending|ready&search — digital report desk. */
export async function reports(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt'] })
  const filter = { labPartner: req.lab._id }
  filter.status = req.query.status === 'ready' ? 'report_ready' : req.query.status === 'pending' ? { $in: ['sample_collected', 'processing'] } : { $in: ['sample_collected', 'processing', 'report_ready'] }
  if (q.search) filter.$or = [{ code: new RegExp(escapeRegex(q.search), 'i') }, { 'patient.name': new RegExp(escapeRegex(q.search), 'i') }]
  const [items, total, pending, ready] = await Promise.all([
    LabBooking.find(filter).sort({ 'report.uploadedAt': -1, collectedAt: -1 }).skip(q.skip).limit(q.limit).lean(),
    LabBooking.countDocuments(filter),
    LabBooking.countDocuments({ labPartner: req.lab._id, status: { $in: ['sample_collected', 'processing'] } }),
    LabBooking.countDocuments({ labPartner: req.lab._id, status: 'report_ready' }),
  ])
  res.json({ success: true, data: await withCustomers(items), meta: { ...listMeta(q, total), pending, ready } })
}

/* --------------------------------------------------------------- patients */

/** GET /lab/patients?search — customers who booked this lab, with their patients and history. */
export async function patients(req, res) {
  const search = String(req.query.search || '').trim().slice(0, 80)
  const rows = await LabBooking.aggregate([
    { $match: { labPartner: req.lab._id } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$customer',
        bookings: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ['$status', 'report_ready'] }, 1, 0] } },
        spent: { $sum: { $cond: [{ $eq: ['$payment.status', 'paid'] }, '$totals.total', 0] } },
        lastAt: { $first: '$createdAt' },
        lastCode: { $first: '$code' },
        lastId: { $first: '$_id' },
        city: { $first: '$address.city' },
        area: { $first: '$address.area' },
        patients: { $addToSet: { name: '$patient.name', age: '$patient.age', gender: '$patient.gender', relation: '$patient.relation' } },
      },
    },
    { $sort: { lastAt: -1 } },
    { $limit: 500 },
  ])
  const users = await CustomerAccount.find({ _id: { $in: rows.map((r) => r._id) } }).select('name phone').lean()
  const byId = new Map(users.map((u) => [String(u._id), u]))
  let data = rows.map((r) => ({ id: r._id, name: byId.get(String(r._id))?.name || 'Customer', phone: byId.get(String(r._id))?.phone || '', ...r, _id: undefined }))
  if (search) {
    const s = search.toLowerCase()
    data = data.filter((r) => r.name.toLowerCase().includes(s) || r.phone.includes(s) || r.patients.some((p) => (p.name || '').toLowerCase().includes(s)))
  }
  res.json({ success: true, data })
}

/* --------------------------------------------------------------- money */

/** GET /lab/transactions — booking payments + the lab's ledger (earnings, cash held, payouts). */
export async function transactions(req, res) {
  const labUser = req.lab.user
  const [entries, sums, paymentsList, due, percent, balance] = await Promise.all([
    LedgerEntry.find({ user: labUser }).sort({ createdAt: -1 }).limit(200).lean(),
    LedgerEntry.aggregate([{ $match: { user: labUser } }, { $group: { _id: '$kind', amount: { $sum: '$amount' }, gross: { $sum: '$gross' }, commission: { $sum: '$commission' } } }]),
    LabBooking.find({ labPartner: req.lab._id, 'payment.status': 'paid' }).sort({ updatedAt: -1 }).limit(200).select('code patient totals payment slotDate status updatedAt').lean(),
    LabBooking.aggregate([{ $match: { labPartner: req.lab._id, status: { $ne: 'cancelled' }, 'payment.status': { $ne: 'paid' } } }, { $group: { _id: '$paymentMethod', n: { $sum: 1 }, amount: { $sum: '$totals.total' } } }]),
    commissionPercent('lab', labUser),
    balanceOf(labUser),
  ])
  const k = Object.fromEntries(sums.map((s) => [s._id, s]))
  const paid = paymentsList.map((b) => ({ id: b._id, code: b.code, patient: b.patient?.name, amount: b.payment?.amount ?? b.totals?.total, method: b.payment?.method, slotDate: b.slotDate, status: b.status, at: b.updatedAt }))
  res.json({
    success: true,
    data: {
      commissionPercent: percent,
      /** This lab's part of member discounts on new bookings (Admin → Pricing & commission). */
      discountLabShare: Number((await getSetting('membership.labDiscountLabShare')) ?? 50),
      balance,
      summary: {
        gross: k.earning?.gross || 0,
        commission: k.earning?.commission || 0,
        earned: k.earning?.amount || 0,
        cashHeld: -(k.cash_collected?.amount || 0),
        paidOut: -(k.payout?.amount || 0),
        adjustments: k.adjustment?.amount || 0,
        collectedOnline: paid.filter((p) => p.method === 'online').reduce((s, p) => s + (p.amount || 0), 0),
        collectedCash: paid.filter((p) => p.method === 'cash').reduce((s, p) => s + (p.amount || 0), 0),
        dueCash: due.find((d) => d._id === 'cash')?.amount || 0,
        dueOnline: due.find((d) => d._id === 'online')?.amount || 0,
      },
      payments: paid,
      ledger: entries.map((e) => ({ id: e._id, kind: e.kind, amount: e.amount, gross: e.gross, commission: e.commission, bookingCode: e.bookingCode, note: e.note, at: e.createdAt })),
    },
  })
}
