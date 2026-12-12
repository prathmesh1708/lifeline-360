import AmbulanceBooking from '../../models/bookings/AmbulanceBooking.js'
import MedicineOrder from '../../models/bookings/MedicineOrder.js'
import NursingBooking from '../../models/bookings/NursingBooking.js'
import LabBooking from '../../models/bookings/LabBooking.js'
import DoctorAppointment from '../../models/bookings/DoctorAppointment.js'
import BloodRequest from '../../models/bookings/BloodRequest.js'
import HospitalRequest from '../../models/bookings/HospitalRequest.js'
import { LedgerEntry, Payment, Payout } from '../../models/finance/index.js'
import Membership from '../../models/finance/Membership.js'
import { CustomerAccount } from '../../models/auth/accounts.js'
import { Partner } from '../../models/partners/index.js'
import SupportTicket from '../../models/notifications/SupportTicket.js'
import { audit } from '../../services/audit.service.js'
import { ApiError } from '../../utils/ApiError.js'

/**
 * Reports (Phase 10): one summary for a date range, and CSV exports.
 * Dates are whole days in the server's time zone; `to` is inclusive.
 */

const DONE = { ambulance: 'completed', medicine: 'delivered', nursing: 'completed', lab: 'report_ready', doctor: 'completed', blood: 'collected', hospital: 'completed' }
const MODELS = { ambulance: AmbulanceBooking, medicine: MedicineOrder, nursing: NursingBooking, lab: LabBooking, doctor: DoctorAppointment, blood: BloodRequest, hospital: HospitalRequest }

function range(req) {
  const day = (s, end) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return null
    const [y, m, d] = s.split('-').map(Number)
    return end ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(y, m - 1, d)
  }
  const to = day(req.query.to, true) || new Date()
  const from = day(req.query.from) || new Date(to.getTime() - 29 * 86400000)
  from.setHours(0, 0, 0, 0)
  if (from > to) throw ApiError.validation('Please correct the highlighted fields.', { from: 'Start date must be before the end date' })
  if (to - from > 400 * 86400000) throw ApiError.validation('Please correct the highlighted fields.', { from: 'Choose up to about a year at a time' })
  return { from, to }
}

/** GET /admin/reports/summary?from&to */
export async function summary(req, res) {
  const { from, to } = range(req)
  const inRange = { $gte: from, $lte: to }
  const [payments, refunds, commission, payouts, bookings, newCustomers, newPartners, activeMembers, tickets, daily] = await Promise.all([
    Payment.aggregate([{ $match: { status: { $in: ['paid', 'partially_refunded', 'refunded'] }, paidAt: inRange } }, { $group: { _id: { service: '$service', method: '$method' }, amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    Payment.aggregate([{ $match: { 'refunds.at': inRange } }, { $unwind: '$refunds' }, { $match: { 'refunds.at': inRange } }, { $group: { _id: null, amount: { $sum: '$refunds.amount' } } }]),
    LedgerEntry.aggregate([{ $match: { kind: 'earning', createdAt: inRange } }, { $group: { _id: '$service', commission: { $sum: '$commission' }, partnerShare: { $sum: '$amount' }, jobs: { $sum: 1 } } }]),
    Payout.aggregate([{ $match: { status: 'paid', paidAt: inRange } }, { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    Promise.all(
      Object.entries(MODELS).map(async ([service, M]) => {
        const rows = await M.aggregate([{ $match: { createdAt: inRange } }, { $group: { _id: '$status', n: { $sum: 1 } } }])
        const by = Object.fromEntries(rows.map((r) => [r._id, r.n]))
        const total = rows.reduce((s, r) => s + r.n, 0)
        return { service, total, completed: by[DONE[service]] || 0, cancelled: by.cancelled || 0, byStatus: by }
      })
    ),
    CustomerAccount.countDocuments({ createdAt: inRange }),
    Partner.aggregate([{ $match: { approvedAt: inRange, status: 'approved' } }, { $group: { _id: '$role', n: { $sum: 1 } } }]),
    Membership.countDocuments({ status: 'active', validTill: { $gte: new Date() } }),
    SupportTicket.aggregate([{ $match: { createdAt: inRange } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Payment.aggregate([
      { $match: { status: { $in: ['paid', 'partially_refunded', 'refunded'] }, paidAt: inRange } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }, amount: { $sum: '$amount' } } },
      { $sort: { _id: 1 } },
    ]),
  ])
  const byService = {}
  for (const p of payments) {
    const s = (byService[p._id.service] ??= { service: p._id.service, collected: 0, online: 0, cash: 0, payments: 0 })
    s.collected += p.amount
    s[p._id.method === 'cash' ? 'cash' : 'online'] += p.amount
    s.payments += p.count
  }
  for (const c of commission) Object.assign((byService[c._id] ??= { service: c._id, collected: 0, online: 0, cash: 0, payments: 0 }), { commission: c.commission, partnerShare: c.partnerShare, jobs: c.jobs })
  const collected = payments.reduce((s, p) => s + p.amount, 0)
  res.json({
    success: true,
    data: {
      from,
      to,
      totals: {
        collected,
        online: payments.filter((p) => p._id.method !== 'cash').reduce((s, p) => s + p.amount, 0),
        cash: payments.filter((p) => p._id.method === 'cash').reduce((s, p) => s + p.amount, 0),
        refunds: refunds[0]?.amount || 0,
        commission: commission.reduce((s, c) => s + c.commission, 0),
        payouts: payouts[0]?.amount || 0,
        newCustomers,
        newPartners: Object.fromEntries(newPartners.map((p) => [p._id, p.n])),
        activeMembers,
        tickets: Object.fromEntries(tickets.map((t) => [t._id, t.n])),
      },
      money: Object.values(byService).sort((a, b) => b.collected - a.collected),
      bookings,
      daily: daily.map((d) => ({ date: d._id, amount: d.amount })),
    },
  })
}

/* -------------------------------------------------------------- CSV exports */

const cell = (v) => {
  if (v == null) return ''
  const s = v instanceof Date ? v.toISOString() : String(v)
  // Quote, double inner quotes; prefix formula-looking cells so spreadsheets don't run them.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
}

const bookingCols = {
  ambulance: [['Code', 'code'], ['Status', 'status'], ['Created', 'createdAt'], ['Customer phone', 'customer.phone'], ['Type', 'ambulanceTypeName'], ['Pickup', 'pickup.address'], ['Hospital', 'hospital.name'], ['Driver', 'driverSnapshot.name'], ['Fare', (b) => b.fare?.final ?? b.fare?.estimate], ['Commission', 'fare.commission'], ['Paid', 'payment.status']],
  medicine: [['Code', 'code'], ['Status', 'status'], ['Created', 'createdAt'], ['Customer phone', 'customer.phone'], ['Pharmacy', 'vendorSnapshot.name'], ['Items', (o) => o.items?.filter((i) => !i.unavailable).map((i) => `${i.name} x${i.qty}`).join('; ')], ['City', 'address.city'], ['Total', 'totals.total'], ['Commission', 'totals.commission'], ['Payment method', 'paymentMethod'], ['Paid', 'payment.status']],
  nursing: [['Code', 'code'], ['Status', 'status'], ['Created', 'createdAt'], ['Customer phone', 'customer.phone'], ['Service', 'service.name'], ['Plan', 'package.label'], ['Starts', 'startAt'], ['Caretaker', 'caretakerSnapshot.name'], ['Amount', 'amount'], ['Commission', 'commission'], ['Rating', 'rating.stars'], ['Paid', 'payment.status']],
  lab: [['Code', 'code'], ['Status', 'status'], ['Created', 'createdAt'], ['Customer phone', 'customer.phone'], ['Tests', (b) => b.items?.map((i) => i.name).join('; ')], ['Slot', (b) => `${b.slotDate} ${b.slotLabel}`], ['Agent', 'agent.name'], ['Total', 'totals.total'], ['Member discount', 'totals.memberDiscount'], ['Paid', 'payment.status']],
  doctor: [['Code', 'code'], ['Status', 'status'], ['Created', 'createdAt'], ['Customer phone', 'customer.phone'], ['Doctor', 'doctor.name'], ['Mode', 'mode'], ['Starts', 'startAt'], ['Fee', 'fee'], ['Member discount', 'memberDiscount'], ['Total', 'total'], ['Paid', 'payment.status']],
  hospital: [['Code', 'code'], ['Status', 'status'], ['Created', 'createdAt'], ['Customer phone', 'customer.phone'], ['Patient', 'patient.name'], ['Hospital', 'hospitalSnapshot.name'], ['City', 'hospitalSnapshot.city'], ['Speciality', 'speciality'], ['Urgency', 'urgency'], ['Ayushman number', 'ayushman.number'], ['Admit date', 'response.admitDate'], ['Admitted', 'admittedAt']],
  blood: [['Code', 'code'], ['Status', 'status'], ['Created', 'createdAt'], ['Customer phone', 'customer.phone'], ['Group', 'group'], ['Component', 'component'], ['Units', 'units'], ['Urgency', 'urgency'], ['Bank', 'bank.name'], ['Hospital', 'hospital']],
}

const DATASETS = {
  payments: { model: Payment, dateField: 'createdAt', populate: ['customer', 'phone'], cols: [['Booking', 'bookingCode'], ['Service', 'service'], ['Status', 'status'], ['Method', 'method'], ['Provider', 'provider'], ['Amount', 'amount'], ['Discount', 'discount'], ['Coupon', 'couponCode'], ['Refunded', 'refundedAmount'], ['Customer phone', 'customer.phone'], ['Paid at', 'paidAt'], ['Created', 'createdAt']] },
  ledger: { model: LedgerEntry, dateField: 'createdAt', populate: ['user', 'name phone'], cols: [['Date', 'createdAt'], ['Partner', 'user.name'], ['Phone', 'user.phone'], ['Role', 'role'], ['Kind', 'kind'], ['Amount', 'amount'], ['Service', 'service'], ['Booking', 'bookingCode'], ['Gross', 'gross'], ['Commission', 'commission'], ['Note', 'note']] },
  payouts: { model: Payout, dateField: 'createdAt', populate: ['user', 'name phone'], cols: [['Requested', 'createdAt'], ['Partner', 'user.name'], ['Phone', 'user.phone'], ['Role', 'role'], ['Amount', 'amount'], ['Status', 'status'], ['Reference', 'reference'], ['Paid at', 'paidAt']] },
  customers: { model: CustomerAccount, dateField: 'createdAt', cols: [['Joined', 'createdAt'], ['Name', 'name'], ['Phone', 'phone'], ['Status', 'status']] },
  ...Object.fromEntries(Object.entries(MODELS).map(([s, model]) => [`bookings-${s}`, { model, dateField: 'createdAt', populate: ['customer', 'phone'], cols: bookingCols[s] }])),
}

const get = (obj, path) => (typeof path === 'function' ? path(obj) : path.split('.').reduce((v, k) => v?.[k], obj))

/** GET /admin/reports/export/:dataset?from&to — streams a CSV (max 50,000 rows). */
export async function exportCsv(req, res) {
  const ds = DATASETS[req.params.dataset]
  if (!ds) throw new ApiError(404, 'Unknown report')
  const { from, to } = range(req)
  let query = ds.model.find({ ...(ds.filter || {}), [ds.dateField]: { $gte: from, $lte: to } }).sort({ [ds.dateField]: 1 }).limit(50000).lean()
  if (ds.populate) query = query.populate(ds.populate[0], ds.populate[1])
  await audit(req, { action: 'reports.export', entity: 'Report', entityId: req.params.dataset, meta: { from, to } })
  const name = `lifeline360-${req.params.dataset}-${from.toISOString().slice(0, 10)}-to-${to.toISOString().slice(0, 10)}.csv`
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' })
  res.write('﻿' + ds.cols.map(([h]) => cell(h)).join(',') + '\n') // BOM so Excel reads ₹ and Hindi names
  for await (const row of query.cursor()) res.write(ds.cols.map(([, p]) => cell(get(row, p))).join(',') + '\n')
  res.end()
}

export const datasets = (req, res) => res.json({ success: true, data: Object.keys(DATASETS) })
