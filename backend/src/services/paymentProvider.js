import crypto from 'node:crypto'
import { env, isProduction } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'
import { safeEqual } from '../utils/crypto.js'

/**
 * Payment gateway behind one interface (PAYMENT_PROVIDER):
 *   razorpay — Orders API + checkout signature + webhooks + refunds (REST, no SDK)
 *   mock     — development only: orders are local and a payment "succeeds" when the
 *              app confirms it. Refused in production so it can never take real orders.
 */

const RZP = 'https://api.razorpay.com/v1'

/** Rupees → whole paise. Rounded: 19.99 * 100 is 1998.9999… in floating point, which the gateway refuses. */
const paise = (rupees) => Math.round(rupees * 100)

export const providerName = () => env.payments.provider

function assertUsable() {
  const p = env.payments.provider
  if (p === 'mock' && isProduction) throw new ApiError(503, 'Online payments are not configured', { code: 'PAYMENTS_OFF' })
  if (p === 'razorpay' && (!env.payments.razorpay.keyId || !env.payments.razorpay.keySecret)) {
    throw new ApiError(503, 'Online payments are not configured', { code: 'PAYMENTS_OFF' })
  }
  if (!['mock', 'razorpay'].includes(p)) throw new ApiError(503, 'Online payments are not configured', { code: 'PAYMENTS_OFF' })
}

async function rzp(method, path, body) {
  const { keyId, keySecret } = env.payments.razorpay
  const res = await fetch(RZP + path, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    console.error('[razorpay]', method, path, res.status, data?.error?.description)
    throw new ApiError(502, 'The payment service is not responding. Please try again.', { code: 'GATEWAY_ERROR' })
  }
  return data
}

/** Creates a gateway order for `amount` rupees. Returns what the app needs to open checkout. */
export async function createOrder({ amount, receipt, notes }) {
  assertUsable()
  if (env.payments.provider === 'mock') {
    return { provider: 'mock', orderId: `mock_order_${crypto.randomBytes(8).toString('hex')}`, amountPaise: paise(amount), currency: 'INR', keyId: null }
  }
  const order = await rzp('POST', '/orders', { amount: paise(amount), currency: 'INR', receipt, notes })
  return { provider: 'razorpay', orderId: order.id, amountPaise: order.amount, currency: order.currency, keyId: env.payments.razorpay.keyId }
}

/** Checks the signature the checkout returns: HMAC_SHA256(order_id|payment_id, key_secret). */
export function verifyCheckout({ orderId, paymentId, signature }) {
  if (env.payments.provider === 'mock') return !isProduction && signature === 'mock_success' && /^mock_pay_/.test(paymentId)
  const expected = crypto.createHmac('sha256', env.payments.razorpay.keySecret).update(`${orderId}|${paymentId}`).digest('hex')
  return safeEqual(expected, String(signature || ''))
}

/** Webhook signature over the raw body: HMAC_SHA256(body, webhook_secret). */
export function verifyWebhook(rawBody, signature) {
  const secret = env.payments.razorpay.webhookSecret
  if (!secret || !rawBody) return false
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  return safeEqual(expected, String(signature || ''))
}

/** Refunds `amount` rupees of a captured payment. */
export async function refund({ provider, providerPaymentId, amount, notes }) {
  if (provider === 'mock') return { id: `mock_rfnd_${crypto.randomBytes(6).toString('hex')}` }
  if (provider !== 'razorpay') throw new ApiError(400, 'Cash payments are refunded outside the app', { code: 'CASH_REFUND' })
  const r = await rzp('POST', `/payments/${providerPaymentId}/refund`, { amount: paise(amount), notes })
  return { id: r.id }
}
