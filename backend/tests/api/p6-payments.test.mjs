// Phase 6: commission, ledger, payments (mock gateway + simulated Razorpay webhook), coupons, refunds, payouts.
import crypto from 'node:crypto'
const B = (process.env.API_ORIGIN || 'http://localhost:5099') + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const jar = {}
const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ')
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); save(r.headers); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body } }
const A = (m, p, b) => j(m, '/admin' + p, b, { Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' })
const signIn = async (phone, app) => { await j('POST', '/auth/otp/send', { phone, app }); return (await j('POST', '/auth/otp/verify', { phone, app, code: '123456' })).b.data.accessToken }
const T = (t) => ({ Authorization: 'Bearer ' + t })
const PICKUP = { lat: 28.6315, lng: 77.2167 }

await j('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })
let r = await A('GET', '/commission-rules'); ok('default commission rules seeded', r.b.data.find((x) => x.service === 'ambulance' && !x.partner)?.percent === 20, r.b)

const drv = await signIn('9800000001', 'driver')
const drvId = (await j('GET', '/auth/me', null, T(drv))).b.data.user.id
await j('POST', '/driver/status', { online: true }, T(drv)); await j('POST', '/driver/location', { lat: 28.633, lng: 77.219 }, T(drv))
r = await A('POST', '/commission-rules', { service: 'ambulance', partner: drvId, percent: 10, note: 'Launch partner' }); ok('per-driver commission override', r.s === 201, r.b)
r = await A('POST', '/commission-rules', { service: 'ambulance', percent: 150 }); ok('commission > 100% rejected', r.s === 422)

let offered
/** Books, accepts and completes a trip; returns the booking. */
async function trip(cust, cash) {
  const b = (await j('POST', '/app/ambulance/bookings', { ambulanceType: 'als', hospital: 'kalindi-care', pickup: { address: 'Phase 6 test, Connaught Place', location: PICKUP } }, T(cust))).b.data
  for (let i = 0; i < 20 && !(await j('GET', '/driver/state', null, T(drv))).b.data.offer; i++) await sleep(200)
  offered = (await j('GET', '/driver/state', null, T(drv))).b.data.offer
  await j('POST', `/driver/offers/${b.id}/accept`, null, T(drv))
  for (let i = 0; i < 3; i++) await j('POST', `/driver/trips/${b.id}/advance`, {}, T(drv))
  return (await j('POST', `/driver/trips/${b.id}/advance`, { paymentCollected: cash }, T(drv))).b.data
}

// ---------- online payment with coupon
const cust = await signIn('9855555555', 'user')
const t1 = await trip(cust, false)
const fare = t1.fare.final
ok('the offer already shows the driver’s own 10% rate', offered?.fare?.commissionPercent === 10 && offered.fare.driverShare === t1.fare.driverShare, offered?.fare)
ok('completed trip uses the 10% override', t1.fare.driverShare === fare - Math.floor(fare * 0.1), t1.fare)
r = await j('GET', '/driver/earnings', null, T(drv)); ok('driver ledger: earning = share', r.b.data.balance === t1.fare.driverShare && r.b.data.entries[0].kind === 'earning' && r.b.data.today === t1.fare.driverShare, r.b.data)
r = await j('GET', `/app/ambulance/bookings/${t1.id}`, null, T(cust)); ok('booking shows payment due', r.b.data.payment?.status === 'due', r.b.data.payment)

r = await A('POST', '/coupons', { code: 'save10', type: 'percent', value: 10, maxDiscount: 200, minAmount: 500, services: ['ambulance'], perUserLimit: 1 }); ok('coupon created (code upper-cased)', r.s === 201 && r.b.data.code === 'SAVE10', r.b)
const couponId = r.b.data.id
r = await A('POST', '/coupons', { code: 'BAD', type: 'percent', value: 120 }); ok('coupon > 100% rejected', r.s === 422)
r = await j('POST', '/app/payments/quote', { service: 'ambulance', bookingId: t1.id, couponCode: 'nope' }, T(cust)); ok('unknown coupon explained', r.s === 422 && r.b.fieldErrors.couponCode)
r = await j('POST', '/app/payments/quote', { service: 'ambulance', bookingId: t1.id, couponCode: 'save10' }, T(cust))
const expectDisc = Math.min(200, Math.floor(fare * 0.1))
ok('quote with coupon', r.b.data?.discount === expectDisc && r.b.data.amount === fare - expectDisc && r.b.data.provider === 'mock', r.b)
r = await j('POST', '/app/payments/start', { service: 'ambulance', bookingId: t1.id, couponCode: 'SAVE10' }, T(cust)); ok('payment started (mock order)', r.s === 201 && /^mock_order_/.test(r.b.data.orderId), r.b)
const pay1 = r.b.data.paymentId
r = await j('POST', `/app/payments/${pay1}/confirm`, { providerPaymentId: 'mock_pay_1', signature: 'forged' }, T(cust)); ok('bad signature refused', r.s === 400 && r.b.code === 'PAYMENT_UNVERIFIED')
const other = await signIn('9866666666', 'user')
r = await j('POST', `/app/payments/${pay1}/confirm`, { providerPaymentId: 'mock_pay_1', signature: 'mock_success' }, T(other)); ok('another customer cannot confirm it', r.s === 404)
r = await j('POST', `/app/payments/${pay1}/confirm`, { providerPaymentId: 'mock_pay_1', signature: 'mock_success' }, T(cust)); ok('payment confirmed', r.b.data?.status === 'paid' && r.b.data.amount === fare - expectDisc, r.b)
r = await j('POST', `/app/payments/${pay1}/confirm`, { providerPaymentId: 'mock_pay_1', signature: 'mock_success' }, T(cust)); ok('confirming twice is harmless', r.b.data?.status === 'paid')
r = await j('GET', `/app/ambulance/bookings/${t1.id}`, null, T(cust)); ok('booking marked paid', r.b.data.payment?.status === 'paid' && r.b.data.payment.method === 'online')
r = await j('POST', '/app/payments/start', { service: 'ambulance', bookingId: t1.id }, T(cust)); ok('cannot pay twice', r.s === 409 && r.b.code === 'ALREADY_PAID')
r = await j('GET', '/driver/earnings', null, T(drv)); ok('coupon discount does not reduce the driver share', r.b.data.balance === t1.fare.driverShare, r.b.data.balance)

// ---------- coupon per-user limit on the next trip
const t2 = await trip(cust, false)
r = await j('POST', '/app/payments/quote', { service: 'ambulance', bookingId: t2.id, couponCode: 'SAVE10' }, T(cust)); ok('coupon per-user limit', r.s === 422 && /already used/.test(r.b.fieldErrors?.couponCode), r.b)
r = await A('GET', `/coupons/${couponId}/redemptions`); ok('redemption recorded', r.b.data.length === 1 && r.b.data[0].discount === expectDisc)

// ---------- cash trip
const t3 = await trip(cust, true)
ok('cash trip marked paid immediately', t3.payment?.status === 'paid' && t3.payment.method === 'cash', t3.payment)
r = await j('GET', '/driver/earnings', null, T(drv))
const share3 = t3.fare.driverShare
ok('cash: driver earns share but holds the cash', r.b.data.balance === t1.fare.driverShare + t2.fare.driverShare + share3 - t3.fare.final && r.b.data.entries.some((e) => e.kind === 'cash_collected' && e.amount === -t3.fare.final), r.b.data.balance)

// ---------- refunds
r = await A('GET', '/payments?method=online'); ok('admin payments list + totals', r.b.meta.total === 1 && r.b.meta.totals.online.amount === fare - expectDisc, r.b.meta)
r = await A('POST', `/payments/${pay1}/refund`, { amount: 100000, reason: 'test' }); ok('refund above amount refused', r.s === 422)
r = await A('POST', `/payments/${pay1}/refund`, { amount: 100, reason: 'Delay at pickup' }); ok('partial refund', r.b.data?.status === 'partially_refunded' && r.b.data.refundedAmount === 100, r.b)
r = await A('POST', `/payments/${pay1}/refund`, { reason: 'Customer complaint' }); ok('refund the rest', r.b.data?.status === 'refunded' && r.b.data.refundedAmount === fare - expectDisc, r.b)
const cashPay = (await A('GET', '/payments?method=cash')).b.data[0]
r = await A('POST', `/payments/${cashPay.id}/refund`, { reason: 'x x x' }); ok('cash refunds refused', r.s === 409 || r.s === 400, r.b)

// ---------- webhook (Razorpay format, signed with a test secret the server doesn't have) is rejected
const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_x', order_id: 'order_x' } } } })
let w = await fetch(B + '/public/webhooks/razorpay', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': crypto.createHmac('sha256', 'wrong').update(body).digest('hex') }, body })
ok('unsigned / wrongly signed webhook rejected', w.status === 400)

// ---------- payouts
r = await A('GET', '/balances?role=driver'); const bal = r.b.data.find((x) => String(x.user) === drvId); ok('admin balances list', bal && bal.balance === (await j('GET', '/driver/earnings', null, T(drv))).b.data.balance, r.b.data)
r = await A('POST', '/payouts', { user: drvId, amount: 100 }); ok('payout needs a bank account', r.s === 422 && r.b.fieldErrors.user, r.b)
await j('PUT', '/partner/bank', { holder: 'Asha Near', bankName: 'SBI', ifsc: 'SBIN0001234', accountNumber: '123456789012' }, T(drv))
const balance = bal.balance
if (balance > 0) {
  r = await A('POST', '/payouts', { user: drvId, amount: balance + 1 }); ok('payout above balance refused', r.s === 422 && r.b.fieldErrors.amount, r.b)
  r = await A('POST', '/payouts', { user: drvId, amount: balance }); ok('payout created (pending)', r.s === 201 && r.b.data.bank.last4 === '9012', r.b)
  const po = r.b.data.id
  r = await A('POST', '/payouts', { user: drvId, amount: 1 }); ok('pending payouts count against what is available', r.s === 422)
  r = await A('POST', `/payouts/${po}/paid`, { reference: '' }); ok('UTR required', r.s === 422)
  r = await A('POST', `/payouts/${po}/paid`, { reference: 'UTR123456789' }); ok('payout marked paid', r.b.data?.status === 'paid')
  r = await j('GET', '/driver/earnings', null, T(drv)); ok('driver balance zero after payout, payout listed', r.b.data.balance === 0 && r.b.data.payouts[0].reference === 'UTR123456789', r.b.data)
  r = await A('POST', `/payouts/${po}/paid`, { reference: 'UTR999' }); ok('cannot pay a payout twice', r.s === 409)
} else {
  ok('driver owes platform (cash heavy) — payouts blocked', (await A('POST', '/payouts', { user: drvId, amount: 1 })).s === 422)
}
r = await A('POST', `/balances/${drvId}/adjust`, { amount: 50, note: 'Fuel bonus for night shift' }); ok('manual adjustment', r.s === 201 && r.b.data.balance === (balance > 0 ? 50 : balance + 50), r.b)
r = await A('POST', `/balances/${drvId}/adjust`, { amount: 0, note: 'x' }); ok('adjustment validated', r.s === 422)

// ---------- permissions: finance can pay out; content editor can't see payments
const roles = (await A('GET', '/roles')).b.data
await A('POST', '/staff', { name: 'Fin', email: 'fin@x.in', role: roles.find((x) => x.key === 'finance').id, password: 'Strong@Pass1' })
await A('POST', '/staff', { name: 'Ed', email: 'ed@x.in', role: roles.find((x) => x.key === 'content_editor').id, password: 'Strong@Pass1' })
const saved = { ...jar }
for (const k in jar) delete jar[k]; await j('POST', '/admin/auth/login', { email: 'fin@x.in', password: 'Strong@Pass1' })
r = await A('GET', '/payments'); ok('finance sees payments', r.s === 200)
for (const k in jar) delete jar[k]; await j('POST', '/admin/auth/login', { email: 'ed@x.in', password: 'Strong@Pass1' })
r = await A('GET', '/payments'); ok('content editor cannot see payments', r.s === 403)
r = await A('GET', '/coupons'); ok('content editor manages coupons', r.s === 200)
Object.assign(jar, saved)
r = await A('GET', '/audit-logs?action=payments'); ok('money actions audited', r.b.meta.total >= 4, r.b.meta)
// ---------- ambulance payment method chosen by the customer; per-service payment schema
{
  const c3 = await signIn('9877777777', 'user')
  const b = (await j('POST', '/app/ambulance/bookings', { ambulanceType: 'als', hospital: 'kalindi-care', pickup: { address: 'Phase 6 method test, Connaught Place', location: PICKUP }, paymentMethod: 'online' }, T(c3))).b.data
  ok('booking keeps the chosen payment method', b?.paymentMethod === 'online', b)
  r = await j('PATCH', `/app/ambulance/bookings/${b.id}/payment-method`, { paymentMethod: 'cash' }, T(c3)); ok('customer switches to cash', r.b.data?.paymentMethod === 'cash', r.b)
  r = await j('PATCH', `/app/ambulance/bookings/${b.id}/payment-method`, { paymentMethod: 'card' }, T(c3)); ok('unknown method rejected', r.s === 422)
  for (let i = 0; i < 20 && !(await j('GET', '/driver/state', null, T(drv))).b.data.offer; i++) await sleep(200)
  await j('POST', `/driver/offers/${b.id}/accept`, null, T(drv))
  for (let i = 0; i < 3; i++) await j('POST', `/driver/trips/${b.id}/advance`, {}, T(drv))
  r = await j('POST', `/driver/trips/${b.id}/advance`, {}, T(drv))
  ok('cash booking: completing records the cash', r.b.data?.status === 'completed' && r.b.data.paymentCollected && r.b.data.fare.breakdown?.base + r.b.data.fare.breakdown?.distance === r.b.data.fare.final, r.b.data)
  r = await j('GET', `/app/ambulance/bookings/${b.id}`, null, T(c3)); ok('customer sees it paid in cash', r.b.data.payment?.status === 'paid' && r.b.data.payment.method === 'cash', r.b.data.payment)
  r = await j('PATCH', `/app/ambulance/bookings/${b.id}/payment-method`, { paymentMethod: 'online' }, T(c3)); ok('cannot switch once paid', r.s === 409)
  r = await A('GET', `/payments?service=ambulance&search=${b.code}`)
  const p = r.b.data?.[0]
  ok('ambulance payment carries its own details', p?.method === 'cash' && p.collectedByRole === 'driver' && String(p.collectedBy) === String(drvId) && p.details?.hospital?.code === 'kalindi-care' && p.details.breakdown?.base != null, p)
  r = await j('GET', '/driver/payments', null, T(drv)); ok('driver lists payments for their trips', r.b.data?.items?.some((x) => x.bookingCode === b.code && x.method === 'cash'), r.b)
}

// ---------- every ambulance completion path, and the driver hears about online payments
{
  const { io } = await import('socket.io-client')
  const c4 = await signIn('9878888888', 'user')
  const run = async (paymentMethod, done) => {
    const b = (await j('POST', '/app/ambulance/bookings', { ambulanceType: 'als', hospital: 'kalindi-care', pickup: { address: 'Phase 6 path test, Connaught Place', location: PICKUP }, ...(paymentMethod ? { paymentMethod } : {}) }, T(c4))).b.data
    for (let i = 0; i < 20 && !(await j('GET', '/driver/state', null, T(drv))).b.data.offer; i++) await sleep(200)
    await j('POST', `/driver/offers/${b.id}/accept`, null, T(drv))
    for (let i = 0; i < 3; i++) await j('POST', `/driver/trips/${b.id}/advance`, {}, T(drv))
    return (await j('POST', `/driver/trips/${b.id}/advance`, done, T(drv))).b.data
  }
  let t = await run(undefined, {})
  ok('no choice sent → cash by default, collected on completion', t?.paymentMethod === 'cash' && t.paymentCollected === true, t)
  t = await run('cash', { paymentCollected: false })
  ok('cash booking, driver says not collected → stays due', t?.paymentCollected === false && (await j('GET', `/app/ambulance/bookings/${t.id}`, null, T(c4))).b.data.payment?.status === 'due', t)
  const cashNotTaken = t
  t = await run('online', { paymentCollected: true })
  ok('online booking, customer paid cash instead → cash recorded', t?.paymentCollected === true && (await j('GET', `/app/ambulance/bookings/${t.id}`, null, T(c4))).b.data.payment?.method === 'cash', t)
  t = await run('online', {})
  ok('online booking completes with payment due', t?.paymentCollected === false && t.paymentMethod === 'online', t)
  r = await j('GET', `/app/ambulance/bookings/${t.id}`, null, T(c4)); ok('customer sees online amount due', r.b.data.payment?.status === 'due' && r.b.data.paymentMethod === 'online', r.b.data)

  const ORIGIN = B.replace(/\/api\/v1$/, '')
  const sock = io(ORIGIN, { path: '/api/socket.io', auth: { token: drv }, transports: ['websocket'] })
  const heard = new Promise((res) => { sock.on('trip:paid', res); setTimeout(() => res(null), 5000) })
  await new Promise((res) => { sock.on('connect', res); setTimeout(res, 3000) })
  const st = (await j('POST', '/app/payments/start', { service: 'ambulance', bookingId: t.id }, T(c4))).b.data
  r = await j('POST', `/app/payments/${st.paymentId}/confirm`, { providerPaymentId: 'mock_pay_path', signature: 'mock_success' }, T(c4)); ok('online payment after the trip', r.b.data?.status === 'paid', r.b)
  const ev = await heard
  sock.close()
  ok('driver gets trip:paid', ev && String(ev.id) === String(t.id) && ev.method === 'online' && ev.amount === t.fare.final, ev)
  r = await A('GET', `/payments?service=ambulance&search=${t.code}`); const op = r.b.data?.[0]
  ok('online ambulance payment stores its details', op?.method === 'online' && op.details?.hospital?.code === 'kalindi-care' && op.details.breakdown?.distance != null && op.details.driver?.name && !op.collectedBy, op)
  r = await j('GET', '/driver/trips', null, T(drv)); const tr = r.b.data.find((x) => x.id === t.id)
  ok('driver trip history shows it paid online', tr?.payment?.status === 'paid' && tr.payment.method === 'online', tr)

  r = await j('POST', '/app/payments/start', { service: 'ambulance', bookingId: cashNotTaken.id }, T(c4)); ok('uncollected cash trip can still be paid online', r.s === 201, r.b)
  r = await j('PATCH', `/app/ambulance/bookings/${t.id}/payment-method`, { paymentMethod: 'cash' }, T(other)); ok('another customer cannot change the method', r.s === 404, r.b)
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
