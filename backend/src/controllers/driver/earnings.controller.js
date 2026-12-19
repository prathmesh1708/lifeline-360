import { LedgerEntry, Payment, Payout } from '../../models/finance/index.js'
import { balanceOf, commissionPercent } from '../../services/ledger.service.js'

const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** Which commission rule applies to each partner login. */
const COMMISSION_SERVICE = { driver: 'ambulance', medicine_delivery: 'medicine_delivery', vendor: 'medicine', caretaker: 'nursing', lab: 'lab' }

/** GET /api/v1/driver/earnings (also used by the Partner app) — balance, today / 7-day totals, ledger, payouts. */
export async function earnings(req, res) {
  const user = req.user._id
  const weekStart = new Date(startOfDay().getTime() - 6 * 86400000)
  const [balance, entries, payouts, week, percent] = await Promise.all([
    balanceOf(user),
    LedgerEntry.find({ user }).sort({ createdAt: -1 }).limit(100).lean(),
    Payout.find({ user }).sort({ createdAt: -1 }).limit(50).lean(),
    LedgerEntry.find({ user, kind: 'earning', createdAt: { $gte: weekStart } }).select('amount createdAt').lean(),
    COMMISSION_SERVICE[req.user.role] ? commissionPercent(COMMISSION_SERVICE[req.user.role], user) : null,
  ])
  const days = Array.from({ length: 7 }, (_, i) => {
    const from = new Date(weekStart.getTime() + i * 86400000)
    const to = new Date(from.getTime() + 86400000)
    return { date: from.toISOString().slice(0, 10), amount: week.filter((e) => e.createdAt >= from && e.createdAt < to).reduce((s, e) => s + e.amount, 0) }
  })
  res.json({
    success: true,
    data: {
      balance,
      /** Lifeline's cut on this partner's next job (Admin → Pricing & commission, with their own override). */
      commissionPercent: percent,
      pendingPayouts: payouts.filter((p) => p.status === 'pending').reduce((s, p) => s + p.amount, 0),
      today: days[6].amount,
      week: days.reduce((s, d) => s + d.amount, 0),
      days,
      entries: entries.map((e) => ({ id: e._id, kind: e.kind, amount: e.amount, bookingCode: e.bookingCode, gross: e.gross, commission: e.commission, commissionPercent: e.commissionPercent, note: e.note, at: e.createdAt })),
      payouts: payouts.map((p) => ({ id: p._id, amount: p.amount, status: p.status, reference: p.reference, bankLast4: p.bank?.last4, at: p.createdAt, paidAt: p.paidAt })),
    },
  })
}

/** Which bookings belong to a partner, per login role. */
const JOBS = {
  driver: { service: 'ambulance', model: () => import('../../models/bookings/AmbulanceBooking.js'), field: 'driver' },
  medicine_delivery: { service: 'medicine', model: () => import('../../models/bookings/MedicineDelivery.js'), field: 'rider' },
  vendor: { service: 'medicine', model: () => import('../../models/bookings/MedicineOrder.js'), field: 'vendor' },
  caretaker: { service: 'nursing', model: () => import('../../models/bookings/NursingBooking.js'), field: 'caretaker' },
  lab: { service: 'lab', model: () => import('../../models/bookings/LabBooking.js'), field: 'labUser' },
}

/**
 * GET /api/v1/driver/payments (and /partner/payments) — customer payments for this
 * partner's jobs: cash they collected and online payments settled through the app.
 */
export async function payments(req, res) {
  const role = req.user.role
  const job = JOBS[role]
  if (!job) return res.json({ success: true, data: { items: [], totals: { online: 0, cash: 0 } } })
  const { default: Booking } = await job.model()
  const ids = await Booking.find({ [job.field]: req.user._id }).sort({ createdAt: -1 }).limit(300).distinct('_id')
  const items = await Payment.find({ service: job.service, bookingId: { $in: ids }, status: { $ne: 'created' } }).sort({ createdAt: -1 }).limit(100).lean()
  const totals = { online: 0, cash: 0 }
  for (const p of items) if (p.status !== 'refunded') totals[p.method] = (totals[p.method] || 0) + p.amount - (p.refundedAmount || 0)
  res.json({
    success: true,
    data: {
      items: items.map((p) => ({ id: p._id, bookingId: p.bookingId, bookingCode: p.bookingCode, method: p.method, status: p.status, amount: p.amount, discount: p.discount, refundedAmount: p.refundedAmount, paidAt: p.paidAt, details: p.details })),
      totals,
    },
  })
}
