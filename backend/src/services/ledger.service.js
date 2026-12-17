import mongoose from 'mongoose'
import { CommissionRule, LedgerEntry } from '../models/finance/index.js'

/** Used only if a service has no commission rule at all. */
const FALLBACK_PERCENT = 20
/**
 * Services whose fallback isn't the usual 20%. A medicine delivery rider keeps
 * the whole delivery fee until an admin sets a rate, so a database seeded
 * before rider commissions existed never quietly starts taking a cut.
 */
const FALLBACK_BY_SERVICE = { medicine_delivery: 0 }

/** Platform commission % for a service, using the partner's own rule if they have one. */
export async function commissionPercent(service, partnerUserId) {
  const rules = await CommissionRule.find({
    service,
    active: true,
    partner: { $in: [partnerUserId || null, null] },
  }).lean()
  const own = rules.find((r) => r.partner && String(r.partner) === String(partnerUserId))
  const base = rules.find((r) => !r.partner)
  return (own ?? base)?.percent ?? FALLBACK_BY_SERVICE[service] ?? FALLBACK_PERCENT
}

/** Splits a job's value into commission and the partner's share (whole rupees; rounding favours the partner). */
export function split(gross, percent) {
  const commission = Math.floor((gross * percent) / 100)
  return { commission, share: gross - commission }
}

/**
 * Records what a completed job means for the partner:
 *   + earning (their share), and if the customer paid them in cash,
 *   − cash_collected (they already hold the full amount).
 * Safe to call twice — the unique index stops double entries.
 */
/**
 * `cashAmount`: the cash the partner took at the door, when it isn't the job's
 * gross — a delivery rider earns the delivery fee but holds the whole order
 * total in cash. Defaults to `gross`.
 */
export async function recordJobEarning({
  user,
  role,
  service,
  bookingId,
  bookingCode,
  gross,
  percent,
  cashCollected,
  cashAmount,
  commission: fixedCommission,
}) {
  // `commission` can be passed when it isn't a plain % of the whole (e.g. medicines: % of items only, delivery fee kept by the pharmacy).
  const { commission, share } =
    fixedCommission != null
      ? { commission: fixedCommission, share: gross - fixedCommission }
      : split(gross, percent)
  const entries = [
    {
      user,
      role,
      kind: 'earning',
      amount: share,
      service,
      bookingId,
      bookingCode,
      gross,
      commission,
      commissionPercent: percent,
    },
  ]
  if (cashCollected)
    entries.push({
      user,
      role,
      kind: 'cash_collected',
      amount: -(cashAmount ?? gross),
      service,
      bookingId,
      bookingCode,
      gross: cashAmount ?? gross,
      note: 'Customer paid cash to the partner',
    })
  try {
    await LedgerEntry.insertMany(entries, { ordered: false })
  } catch (err) {
    if (err.code !== 11000 && !err.writeErrors?.every((e) => e.code === 11000)) throw err
  }
  return { commission, share }
}

/** Current balance (positive = we owe the partner). */
export async function balanceOf(userId) {
  const [row] = await LedgerEntry.aggregate([
    { $match: { user: new mongoose.Types.ObjectId(String(userId)) } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ])
  return row?.total ?? 0
}

/** Balances for many partners at once (admin list). */
export async function balancesByUser(match = {}) {
  return LedgerEntry.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$user',
        role: { $first: '$role' },
        balance: { $sum: '$amount' },
        earned: { $sum: { $cond: [{ $eq: ['$kind', 'earning'] }, '$amount', 0] } },
        paidOut: {
          $sum: {
            $cond: [{ $eq: ['$kind', 'payout'] }, { $multiply: ['$amount', -1] }, 0],
          },
        },
        cash: {
          $sum: {
            $cond: [
              { $eq: ['$kind', 'cash_collected'] },
              { $multiply: ['$amount', -1] },
              0,
            ],
          },
        },
        lastAt: { $max: '$createdAt' },
      },
    },
    { $sort: { balance: -1 } },
  ])
}
