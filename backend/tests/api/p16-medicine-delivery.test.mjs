// Phase 16: medicine delivery riders — their own login, dispatch, pickup, OTP delivery, earnings, tracking, fallback.
import { io as ioClient } from 'socket.io-client'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5099', B = ORIGIN + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const jar = {}
const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ')
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); save(r.headers); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body, ct: r.headers.get('content-type') } }
const A = (m, p, b) => j(m, '/admin' + p, b, { Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' })
const T = (t) => ({ Authorization: 'Bearer ' + t })
const signIn = async (phone, app) => { await j('POST', '/auth/otp/send', { phone, app }); return (await j('POST', '/auth/otp/verify', { phone, app, code: '123456' })).b.data?.accessToken }
/** Sign in to the Driver app, choosing a role when the phone has no login yet. */
const signInDriver = async (phone, role) => { await j('POST', '/auth/otp/send', { phone, app: 'driver' }); return (await j('POST', '/auth/otp/verify', { phone, app: 'driver', code: '123456', role })).b.data?.accessToken }
const ADDR = { line: '12 Barakhamba Road, Connaught Place', area: 'CP', city: 'New Delhi', pincode: '110001', location: { lat: 28.6315, lng: 77.2167 } }
let r

/** The admin access cookie is short-lived; this suite waits on timers, so re-authenticate before each admin read. */
const adminLogin = () => j('POST', '/admin/auth/login', { email: process.env.SEED_ADMIN_EMAIL || 'admin@lifeline360.in', password: process.env.SEED_ADMIN_PASSWORD || 'Admin@123456' })
r = await adminLogin()
ok('admin signed in', r.s === 200, r.b)
const cust = await signIn('9855555501', 'user'), other = await signIn('9855555502', 'user')
const v1 = await signIn('9700000001', 'partner')
const amb = await signInDriver('9800000001')
const rider = await signInDriver('9805000001'), rider2 = await signInDriver('9805000002'), rider3 = await signInDriver('9805000003')
const riderPending = await signInDriver('9805000099')

/** Waits for the pharmacy to be offered this order. */
const waitVendorOffer = async (tok, id) => { for (let i = 0; i < 25; i++) { const l = (await j('GET', '/partner/vendor/orders', null, T(tok))).b.data || []; const o = l.find((x) => x.id === id && x.status === 'new'); if (o) return o; await sleep(200) } return null }
/**
 * Waits until THIS order's delivery is on the rider's screen. Earlier suites
 * leave their own packed orders waiting for a rider, so an offer arriving is
 * not necessarily the one we are watching: declining those moves us on.
 */
const waitRiderOffer = async (tok, orderCode) => {
  for (let i = 0; i < 60; i++) {
    const o = (await j('GET', '/delivery/state', null, T(tok))).b.data?.offer
    if (o?.orderCode === orderCode) return o
    if (o) await j('POST', `/delivery/offers/${o.id}/decline`, { reason: 'Not this one' }, T(tok))
    await sleep(200)
  }
  return null
}
/** Waits until any of these riders is offered something; returns which. */
const waitAnyRiderOffer = async (toks) => { for (let i = 0; i < 40; i++) { for (const [who, tok] of toks) { const o = (await j('GET', '/delivery/state', null, T(tok))).b.data?.offer; if (o) return { who, tok, offer: o } } await sleep(200) } return null }
/** Creates an order and takes it through the pharmacy to `packing`. */
const packedOrder = async ({ paymentMethod = 'cod' } = {}) => {
  const r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 2 }], address: ADDR, paymentMethod }, T(cust))
  const o = r.b.data
  if (!o) { ok('packedOrder: order created', false, r.b); return null }
  const offer = await waitVendorOffer(v1, o.id)
  if (!offer) { ok(`packedOrder: pharmacy offered ${o.code}`, false, 'no vendor offer'); return null }
  await j('POST', `/partner/vendor/orders/${o.id}/accept`, {}, T(v1))
  return o
}
/** Pays a delivered order online, the way this platform does it (medicine is payable only once delivered). */
const payOnline = async (orderId) => {
  const pay = (await j('POST', '/app/payments/start', { service: 'medicine', bookingId: orderId }, T(cust))).b.data
  if (!pay?.paymentId) return null
  return (await j('POST', `/app/payments/${pay.paymentId}/confirm`, { providerPaymentId: 'mock_pay_p16', signature: 'mock_success' }, T(cust))).b.data
}

/* ------------------------------------------------- sign-in: two logins, one app */

r = await j('POST', '/auth/otp/send', { phone: '9805009999', app: 'driver' })
r = await j('POST', '/auth/otp/verify', { phone: '9805009999', app: 'driver', code: '123456' })
ok('a brand new number must choose a kind', r.s === 422 && r.b.code === 'ROLE_REQUIRED', r.b)
ok('the message names ambulance and medicines', /ambulance/i.test(r.b.message || '') && /medicine/i.test(r.b.message || ''), r.b.message)
r = await j('POST', '/auth/otp/send', { phone: '9800000001', app: 'driver' })
r = await j('POST', '/auth/otp/verify', { phone: '9800000001', app: 'driver', code: '123456' })
ok('an existing ambulance driver is signed straight back in', r.s === 200 && r.b.data?.user?.role === 'driver', r.b.data?.user)
r = await j('POST', '/auth/otp/send', { phone: '9805000001', app: 'driver' })
r = await j('POST', '/auth/otp/verify', { phone: '9805000001', app: 'driver', code: '123456' })
ok('an existing rider is signed straight back in', r.s === 200 && r.b.data?.user?.role === 'medicine_delivery', r.b.data?.user)

/* ------------------------------------------------- the two consoles never cross */

r = await j('GET', '/delivery/state', null, T(amb)); ok('an ambulance driver cannot open the delivery console', r.s === 403, r.b)
r = await j('GET', '/driver/state', null, T(rider)); ok('a rider cannot open the ambulance console', r.s === 403, r.b)
r = await j('GET', '/delivery/state', null, T(rider)); ok('a rider sees an empty console', r.s === 200 && r.b.data?.offer === null && r.b.data?.job === null, r.b)
r = await j('POST', '/delivery/status', { online: true }, T(riderPending)); ok('an unapproved rider cannot go online', r.s === 403, r.b)
r = await j('POST', '/delivery/jobs/000000000000000000000000/delivered', { otp: '12' }, T(rider)); ok('a 2-digit code is rejected', r.s === 422 && r.b.fieldErrors?.otp, r.b)
r = await j('GET', '/partner/me', null, T(rider))
const codes = (r.b.data?.documents || []).map((d) => d.type)
ok('a rider is asked for Aadhaar, not a PUC', codes.includes('aadhaar') && !codes.includes('puc'), codes)

/* ------------------------------------------------- a rider carries a COD order */

await j('POST', '/delivery/status', { online: true }, T(rider))
await j('POST', '/delivery/location', { lat: 28.633, lng: 77.218 }, T(rider))
const o2 = await packedOrder()
r = await j('POST', `/partner/vendor/orders/${o2.id}/ready`, null, T(v1)); ok('order ready', r.b.data?.status === 'ready', r.b)
const off2 = await waitRiderOffer(rider, o2.code)
ok('nearest rider offered', Boolean(off2), 'no offer')
ok('the rider never sees the delivery code', !JSON.stringify(off2 || {}).includes('deliveryOtp'), off2)
ok('the rider is told what to collect', off2?.collectAmount > 0, off2)
ok('the rider is given the pharmacy address', off2?.pickup !== undefined, off2?.pickup)
ok('the rider is told which order to collect', off2?.orderCode === o2.code, off2?.orderCode)
const d2 = off2?.id
r = await j('POST', `/delivery/offers/${d2}/accept`, {}, T(rider2))
ok('a rider who was not offered it cannot accept', r.s === 409 && r.b.code === 'OFFER_GONE', r.b)
r = await j('POST', `/delivery/offers/${d2}/accept`, {}, T(rider)); ok('rider accepts', r.s === 200 && r.b.data?.status === 'assigned', r.b)
const otp2 = (await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))).b.data?.deliveryOtp
ok('the customer has a 4-digit code', /^\d{4}$/.test(otp2 || ''), otp2)
r = await j('POST', `/partner/vendor/orders/${o2.id}/delivered`, { otp: otp2 }, T(v1))
ok('the pharmacy cannot close an order a rider holds', r.s === 409 && r.b.code === 'RIDER_ASSIGNED', r.b)
r = await j('POST', `/delivery/jobs/${d2}/pickup`, null, T(rider)); ok('picked up', r.b.data?.status === 'picked_up', r.b)
r = await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))
ok('the order follows the rider into picked_up', r.b.data?.status === 'picked_up', r.b.data?.status)
ok('the customer sees the rider, without a phone number', r.b.data?.rider?.name && !JSON.stringify(r.b.data.rider).includes('98050'), r.b.data?.rider)
r = await j('POST', `/delivery/jobs/${d2}/delivered`, { otp: otp2 === '1111' ? '2222' : '1111', cashCollected: true }, T(rider))
ok('a wrong code is refused', r.s === 422 && r.b.fieldErrors?.otp, r.b)
r = await j('POST', `/delivery/jobs/${d2}/delivered`, { otp: otp2, cashCollected: true }, T(rider))
ok('delivered by the rider', r.b.data?.status === 'delivered', r.b)
r = await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))
ok('the order is delivered and paid by cash', r.b.data?.status === 'delivered' && r.b.data.payment?.method === 'cash', r.b.data?.payment)
r = await j('GET', '/partner/earnings', null, T(rider))
ok('the rider earned the delivery fee', (r.b.data?.entries || []).some((e) => e.bookingCode === o2.code && e.amount === 30), r.b.data)
await adminLogin()
r = await A('GET', `/bookings/medicine/${o2.id}`)
ok('the pharmacy share excludes the delivery fee', r.b.data?.totals?.vendorShare === r.b.data?.totals?.items - r.b.data?.totals?.commission, r.b.data?.totals)
r = await j('GET', '/delivery/state', null, T(rider)); ok('the rider is free again', r.b.data?.job === null, r.b.data)
r = await j('GET', '/delivery/jobs', null, T(rider)); ok('the rider sees their finished deliveries', (r.b.data || []).some((x) => x.id === d2), r.b.data)

/* ------------------------------------------------- an online order: the rider collects nothing */

await j('POST', '/delivery/status', { online: false }, T(rider))
await j('POST', '/delivery/status', { online: true }, T(rider3))
await j('POST', '/delivery/location', { lat: 28.633, lng: 77.218 }, T(rider3))
const o3 = await packedOrder({ paymentMethod: 'online' })
r = await j('POST', `/partner/vendor/orders/${o3.id}/ready`, null, T(v1))
const off3 = await waitRiderOffer(rider3, o3.code)
ok('an online job shows nothing to collect', off3?.collectAmount === 0, off3)
await j('POST', `/delivery/offers/${off3?.id}/accept`, {}, T(rider3))
await j('POST', `/delivery/jobs/${off3?.id}/pickup`, null, T(rider3))
const otp3 = (await j('GET', `/app/medicine/orders/${o3.id}`, null, T(cust))).b.data?.deliveryOtp
r = await j('POST', `/delivery/jobs/${off3?.id}/delivered`, { otp: otp3, cashCollected: true }, T(rider3))
ok('an online order is closed by the rider', r.b.data?.status === 'delivered', r.b)
r = await j('GET', `/app/medicine/orders/${o3.id}`, null, T(cust))
ok('no cash is recorded against an online order, even if the rider ticks the box', r.b.data?.payment?.status === 'due' && !r.b.data.payment?.method, r.b.data?.payment)
// Medicine is payable online only once delivered — the customer settles it in the app afterwards.
const paid3 = await payOnline(o3.id)
ok('the customer pays online after delivery', paid3?.status === 'paid', paid3)
r = await j('GET', `/app/medicine/orders/${o3.id}`, null, T(cust))
ok('the settled online payment stands', r.b.data?.payment?.status === 'paid' && r.b.data.payment.method === 'online', r.b.data?.payment)
r = await j('GET', '/delivery/jobs', null, T(rider3))
ok('the rider earned the fee on an online order too', (await j('GET', '/partner/earnings', null, T(rider3))).b.data?.entries?.some((e) => e.amount === 30), 'no 30 entry')

/* ------------------------------------------------- the customer follows the rider live */

const sock = (token) => { const s = ioClient(ORIGIN, { path: '/api/socket.io', auth: { token }, transports: ['websocket'], forceNew: true }); return new Promise((res) => s.on('connect', () => res(s))) }
/** An ack that never comes (no handler on the server) fails the assertion instead of hanging the suite. */
const ackOf = (s, event, data) => s.timeout(3000).emitWithAck(event, data).catch(() => ({ ok: 'no-ack' }))
await j('POST', '/delivery/status', { online: false }, T(rider3))
await j('POST', '/delivery/status', { online: true }, T(rider))
await j('POST', '/delivery/location', { lat: 28.633, lng: 77.218 }, T(rider))
const o4 = await packedOrder()
await j('POST', `/partner/vendor/orders/${o4.id}/ready`, null, T(v1))
const off4 = await waitRiderOffer(rider, o4.code)
const d4 = off4?.id
await j('POST', `/delivery/offers/${d4}/accept`, {}, T(rider))
await j('POST', `/delivery/jobs/${d4}/pickup`, null, T(rider))
r = await j('GET', `/app/medicine/orders/${o4.id}`, null, T(cust))
ok('the order tells the customer which delivery to follow', r.b.data?.deliveryId === d4, r.b.data?.deliveryId)
const cs = await sock(cust), os = await sock(other), rs = await sock(rider)
let ack = await ackOf(cs, 'delivery:watch', d4)
ok('the customer may follow their own delivery', ack?.ok === true, ack)
ack = await ackOf(os, 'delivery:watch', d4)
ok('another customer may not follow it', ack?.ok === false, ack)
ack = await ackOf(cs, 'delivery:watch', 'not-an-id')
ok('a malformed id is refused', ack?.ok === false, ack)
const next = () => new Promise((res) => { cs.once('rider:location', res); setTimeout(() => res(null), 3000) })
let seen = next()
await j('POST', '/delivery/location', { lat: 28.6322, lng: 77.2178 }, T(rider))
let got = await seen
ok('the rider’s position reaches the customer (app sends it over REST)', got?.lat === 28.6322, got)
seen = next()
ack = await ackOf(rs, 'driver:location', { lat: 28.6333, lng: 77.2188 })
got = await seen
ok('the rider’s position reaches the customer (app streams it over the socket)', ack?.ok === true && got?.lat === 28.6333, { ack, got })
let leaked = null
os.once('rider:location', (x) => { leaked = x })
await j('POST', '/delivery/location', { lat: 28.6344, lng: 77.2199 }, T(rider))
await sleep(500)
ok('the other customer hears nothing', leaked === null, leaked)
cs.close(); os.close(); rs.close()
// close it so the rider is free for what follows
const otp4 = (await j('GET', `/app/medicine/orders/${o4.id}`, null, T(cust))).b.data?.deliveryOtp
r = await j('POST', `/delivery/jobs/${d4}/delivered`, { otp: otp4, cashCollected: true }, T(rider)); ok('tracked delivery closed', r.b.data?.status === 'delivered', r.b)

console.log(`\n${fails ? '❌' : '✅'} p16: ${fails} failure(s)`)
process.exit(fails ? 1 : 0)
