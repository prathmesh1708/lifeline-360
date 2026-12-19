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

/**
 * An earlier suite can leave an order sitting on a pharmacy's screen — most
 * often because that suite itself failed. Vendor routing skips a pharmacy that
 * already holds a live offer (medicine.service candidates() → `pending`) for
 * the whole accept window, so this suite would find nobody to pack its orders
 * and every delivery test below would fail for an unrelated reason. Clear
 * anything still waiting first.
 */
await adminLogin()
const waiting = ((await A('GET', '/bookings/medicine?status=new&limit=100')).b.data || []).filter((o) => o.status === 'new')
for (const w of waiting) await A('POST', `/bookings/medicine/${w.id}/cancel`, { reason: 'Freeing the pharmacy for the delivery-rider suite' })
ok(`pharmacies are free to take this suite's orders (cleared ${waiting.length} left over)`, true)

/* ------------------------------------------------- the rider's photo */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const sendDoc = async (t, type, bytes, mime = 'image/png') => {
  const fd = new FormData(); fd.append('file', new Blob([bytes], { type: mime }), 'me')
  const r = await fetch(`${B}/partner/documents/${type}`, { method: 'POST', headers: T(t), body: fd }); return { s: r.status, b: await r.json() }
}
ok('a rider is asked for their photo', codes.includes('photo'), codes)
const newRider = await signInDriver('9805000055', 'medicine_delivery')
r = await j('GET', '/partner/me', null, T(newRider)); ok('a new rider cannot submit without a photo', r.b.data?.blockers.includes('Upload: Your photo'), r.b.data?.blockers)
r = await sendDoc(newRider, 'photo', Buffer.from('%PDF-1.4 not a face'), 'application/pdf'); ok('a PDF is not a photo', r.s === 422 && /photo/i.test(r.b.fieldErrors?.file || ''), r.b)
r = await sendDoc(newRider, 'photo', PNG); ok('photo uploaded at sign-up', r.s === 201 && !r.b.data.blockers.includes('Upload: Your photo'), r.b)
const riderRow = ((await A('GET', '/partners?role=medicine_delivery')).b.data || []).find((p) => p.displayName === 'Ravi Near')
await sendDoc(rider, 'photo', PNG)
r = await A('GET', `/partners/${riderRow.id}`); ok('a new photo waits for an admin', r.b.data?.status === 'pending' && r.b.data.documents.find((d) => d.type === 'photo')?.state === 'pending', r.b.data?.status)
r = await A('POST', `/partners/${riderRow.id}/documents/photo/review`, { decision: 'approve' }); ok('admin approves the photo', r.s === 200, r.b)
// This sample rider has no other papers on file, so the account is put back directly rather than through full KYC.
const mongoose = (await import('mongoose')).default
await mongoose.connect(process.env.MONGODB_URI)
await mongoose.connection.db.collection('partners').updateOne({ _id: new mongoose.Types.ObjectId(riderRow.id) }, { $set: { status: 'approved' } })
await mongoose.disconnect()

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
const vendorSees = async () => ((await j('GET', '/partner/vendor/orders', null, T(v1))).b.data || []).find((x) => x.id === o2.id)
let vo = await vendorSees()
ok('the pharmacy sees which rider is coming for the order', vo?.rider?.name === 'Ravi Near' && vo.riderHasIt === false, vo?.rider)
ok('the pharmacy never sees the rider’s phone', !JSON.stringify(vo?.rider || {}).includes('98050'), vo?.rider)
const otp2 = (await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))).b.data?.deliveryOtp
ok('the customer has a 4-digit code', /^\d{4}$/.test(otp2 || ''), otp2)
r = await j('POST', `/partner/vendor/orders/${o2.id}/delivered`, { otp: otp2 }, T(v1))
ok('the pharmacy cannot close an order a rider holds', r.s === 409 && r.b.code === 'RIDER_ASSIGNED', r.b)
r = await j('POST', `/delivery/jobs/${d2}/pickup`, null, T(rider)); ok('picked up', r.b.data?.status === 'picked_up', r.b)
vo = await vendorSees()
ok('the pharmacy sees the rider has the medicines', vo?.status === 'picked_up' && vo.riderHasIt === true, vo && { status: vo.status, riderHasIt: vo.riderHasIt })
r = await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))
ok('the order follows the rider into picked_up', r.b.data?.status === 'picked_up', r.b.data?.status)
const photoUrl = r.b.data?.rider?.photoUrl
const img = photoUrl ? await fetch(ORIGIN + photoUrl) : null
ok('the customer can open the rider’s photo', img?.status === 200 && img.headers.get('content-type') === 'image/png', photoUrl)
ok('the photo link stays the same between polls', (await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))).b.data?.rider?.photoUrl === photoUrl)
ok('the customer sees the rider, without a phone number', r.b.data?.rider?.name && !JSON.stringify(r.b.data.rider).includes('98050'), r.b.data?.rider)
r = await j('POST', `/delivery/jobs/${d2}/delivered`, { otp: otp2 === '1111' ? '2222' : '1111', cashCollected: true }, T(rider))
ok('a wrong code is refused', r.s === 422 && r.b.fieldErrors?.otp, r.b)
r = await j('POST', `/delivery/jobs/${d2}/delivered`, { otp: otp2, cashCollected: true }, T(rider))
ok('delivered by the rider', r.b.data?.status === 'delivered', r.b)
r = await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))
ok('the photo is no longer shared once delivered', r.b.data?.rider?.name && !r.b.data.rider.photoUrl, r.b.data?.rider)
ok('the order is delivered and paid by cash', r.b.data?.status === 'delivered' && r.b.data.payment?.method === 'cash', r.b.data?.payment)
r = await j('GET', '/partner/earnings', null, T(rider))
ok('the rider earned the delivery fee', (r.b.data?.entries || []).some((e) => e.bookingCode === o2.code && e.amount === 30), r.b.data)
// Cash custody: the rider holds all the cash; the pharmacy held none.
const o2Total = (await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))).b.data?.totals?.total
const riderLedger = (r.b.data?.entries || []).filter((e) => e.bookingCode === o2.code)
ok('the rider carries the whole cash amount', riderLedger.some((e) => e.kind === 'cash_collected' && e.amount === -o2Total), { o2Total, riderLedger })
const vendorLedger = ((await j('GET', '/partner/earnings', null, T(v1))).b.data?.entries || []).filter((e) => e.bookingCode === o2.code)
ok('the pharmacy is not charged for cash it never held', !vendorLedger.some((e) => e.kind === 'cash_collected'), vendorLedger)
ok('the pharmacy still earns the medicines less commission', vendorLedger.some((e) => e.kind === 'earning' && e.amount > 0), vendorLedger)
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
// The map's opening state: last position, route and time left, over REST.
r = await j('GET', `/app/medicine/orders/${o4.id}/tracking`, null, T(cust))
ok('the map opens on the rider’s last position', r.b.data?.rider?.lat === 28.6344 && r.b.data?.stage === 'picked_up', r.b)
ok('with the way to the customer and the time left', r.b.data?.etaMinutes >= 1 && r.b.data?.distanceKm >= 0 && r.b.data?.via === null && 'polyline' in r.b.data, r.b)
r = await j('GET', `/app/medicine/orders/${o4.id}/tracking`, null, T(other))
ok('another customer cannot read it', r.s === 404, r.b)
// close it so the rider is free for what follows
const otp4 = (await j('GET', `/app/medicine/orders/${o4.id}`, null, T(cust))).b.data?.deliveryOtp
r = await j('POST', `/delivery/jobs/${d4}/delivered`, { otp: otp4, cashCollected: true }, T(rider)); ok('tracked delivery closed', r.b.data?.status === 'delivered', r.b)

/* ------------------------------------------------- the awkward cases */

/** Declines whatever is on these riders' screens until none has an offer: clears out deliveries left by earlier steps. */
const drain = async (toks) => {
  for (let i = 0; i < 40; i++) {
    let any = false
    for (const tok of toks) {
      const o = (await j('GET', '/delivery/state', null, T(tok))).b.data?.offer
      if (o) { any = true; await j('POST', `/delivery/offers/${o.id}/decline`, { reason: 'clearing' }, T(tok)) }
    }
    if (!any) return
    await sleep(250)
  }
}
const online = async (tok) => { await j('POST', '/delivery/status', { online: true }, T(tok)); await j('POST', '/delivery/location', { lat: 28.633, lng: 77.218 }, T(tok)) }
const offline = (tok) => j('POST', '/delivery/status', { online: false }, T(tok))
const adminDelivery = async (orderId) => { await adminLogin(); return (await A('GET', `/bookings/medicine/${orderId}`)).b.data }

// nobody available → the pharmacy still delivers
for (const t of [rider, rider2, rider3]) await offline(t)
const o5 = await packedOrder()
r = await j('POST', `/partner/vendor/orders/${o5.id}/ready`, null, T(v1)); ok('ready with no rider online', r.b.data?.status === 'ready', r.b)
await sleep(1500)
let ad = await adminDelivery(o5.id)
ok('the admin sees the delivery on the order', Boolean(ad?.delivery?.code), ad?.delivery)
ok('the delivery records that no rider was found', ad?.delivery?.status === 'no_rider' && Boolean(ad.delivery.times?.noRiderAt), ad?.delivery)
ok('the order is not stuck — still ready', ad?.status === 'ready', ad?.status)
const otp5 = (await j('GET', `/app/medicine/orders/${o5.id}`, null, T(cust))).b.data.deliveryOtp
r = await j('POST', `/partner/vendor/orders/${o5.id}/delivered`, { otp: otp5, cashCollected: true }, T(v1))
ok('the pharmacy can still close it itself', r.b.data?.status === 'delivered', r.b)
const o5Ledger = ((await j('GET', '/partner/earnings', null, T(v1))).b.data?.entries || []).filter((e) => e.bookingCode === o5.code)
ok('when the pharmacy delivers it, the pharmacy carries the cash', o5Ledger.some((e) => e.kind === 'cash_collected' && e.amount === -r.b.data?.totals?.total), o5Ledger)
ad = await adminDelivery(o5.id)
ok('the rider search is called off once the pharmacy delivers it', ad?.delivery?.status === 'cancelled', ad?.delivery?.status)
await online(rider); await sleep(1000)
r = await j('GET', '/delivery/state', null, T(rider))
ok('a rider coming online is not offered an order already delivered', r.b.data?.offer?.orderCode !== o5.code, r.b.data?.offer)
await drain([rider]); await offline(rider)

// a rider coming online picks up a delivery nobody took
const o6 = await packedOrder()
await j('POST', `/partner/vendor/orders/${o6.id}/ready`, null, T(v1))
await sleep(1200)
await online(rider)
const off6 = await waitRiderOffer(rider, o6.code)
ok('a rider coming online is offered the waiting delivery', Boolean(off6), 'not re-offered')

// going offline before pickup releases the delivery
await j('POST', `/delivery/offers/${off6?.id}/accept`, {}, T(rider))
r = await offline(rider)
ok('a rider may go offline before pickup', r.s === 200, r.b)
await sleep(800)
ad = await adminDelivery(o6.id)
ok('going offline releases the delivery', ['searching', 'offered', 'no_rider'].includes(ad?.delivery?.status) && !ad.delivery?.rider, ad?.delivery)
r = await j('GET', '/delivery/state', null, T(rider)); ok('the rider is no longer locked', r.b.data?.job === null, r.b.data)
// tidy: the pharmacy delivers it, so nothing is left waiting for the steps below
const otp6 = (await j('GET', `/app/medicine/orders/${o6.id}`, null, T(cust))).b.data.deliveryOtp
await j('POST', `/partner/vendor/orders/${o6.id}/delivered`, { otp: otp6, cashCollected: true }, T(v1))

// the real app goes online BEFORE its first GPS fix: the fix itself must trigger the offer
await mongoose.connect(process.env.MONGODB_URI)
await mongoose.connection.db.collection('deliveryriderpresences').updateMany({}, { $unset: { location: 1, locationAt: 1 } })
await mongoose.disconnect()
const oG = await packedOrder()
await j('POST', `/partner/vendor/orders/${oG.id}/ready`, null, T(v1))
await sleep(1000)
await j('POST', '/delivery/status', { online: true }, T(rider))
await sleep(1200)
ok('without a GPS fix the rider is not offered yet', (await adminDelivery(oG.id))?.delivery?.status === 'no_rider')
await j('POST', '/delivery/location', { lat: 28.633, lng: 77.218 }, T(rider))
ok('the first GPS fix brings the waiting delivery', Boolean(await waitRiderOffer(rider, oG.code)), 'not offered')
await offline(rider)
const otpG = (await j('GET', `/app/medicine/orders/${oG.id}`, null, T(cust))).b.data.deliveryOtp
await j('POST', `/partner/vendor/orders/${oG.id}/delivered`, { otp: otpG, cashCollected: true }, T(v1))

// one rider, one job at a time
await online(rider); await drain([rider])
const oA = await packedOrder(), oB = await packedOrder()
await j('POST', `/partner/vendor/orders/${oA.id}/ready`, null, T(v1))
await j('POST', `/partner/vendor/orders/${oB.id}/ready`, null, T(v1))
await sleep(1500)
const dA = (await adminDelivery(oA.id))?.delivery, dB = (await adminDelivery(oB.id))?.delivery
ok('a rider with an offer on screen is not offered a second delivery', [dA, dB].filter((d) => d?.status === 'offered').length === 1, { a: dA?.status, b: dB?.status })
await offline(rider)
for (const o of [oA, oB]) { const otp = (await j('GET', `/app/medicine/orders/${o.id}`, null, T(cust))).b.data.deliveryOtp; await j('POST', `/partner/vendor/orders/${o.id}/delivered`, { otp, cashCollected: true }, T(v1)) }

// a rider who becomes free is offered what was waiting while they were busy
await online(rider); await drain([rider])
const oC = await packedOrder(), oD = await packedOrder(), oE = await packedOrder()
const ready = (o) => j('POST', `/partner/vendor/orders/${o.id}/ready`, null, T(v1))
const codeOf = async (o) => (await j('GET', `/app/medicine/orders/${o.id}`, null, T(cust))).b.data.deliveryOtp
/** Like waitRiderOffer, but never declines: a decline would itself trigger a re-offer. */
const waitOfferOnly = async (code) => { for (let i = 0; i < 25; i++) { const o = (await j('GET', '/delivery/state', null, T(rider))).b.data?.offer; if (o?.orderCode === code) return o; await sleep(200) } return null }
await ready(oC)
const offC = await waitOfferOnly(oC.code)
await j('POST', `/delivery/offers/${offC?.id}/accept`, {}, T(rider))
await ready(oD); await sleep(1000)
ok('an order waits while the only rider is busy', (await adminDelivery(oD.id))?.delivery?.status === 'no_rider')
await j('POST', `/delivery/jobs/${offC?.id}/pickup`, null, T(rider))
r = await j('POST', `/delivery/jobs/${offC?.id}/delivered`, { otp: await codeOf(oC), cashCollected: true }, T(rider)); ok('the busy rider finishes', r.b.data?.status === 'delivered', r.b)
const offD = await waitOfferOnly(oD.code)
ok('finishing a delivery brings the waiting one', Boolean(offD), 'not offered')
await ready(oE); await sleep(1000)
await j('POST', `/delivery/offers/${offD?.id}/decline`, { reason: 'Too far' }, T(rider))
const offE = await waitOfferOnly(oE.code)
ok('declining an offer brings the other waiting one', Boolean(offE), 'not offered')
await j('POST', `/delivery/offers/${offE?.id}/accept`, {}, T(rider))
const oF = await packedOrder()
await ready(oF); await sleep(1000)
await adminLogin()
await A('POST', `/bookings/medicine/${oE.id}/cancel`, { reason: 'Customer asked by phone' })
ok('a cancelled job frees the rider for the waiting one', Boolean(await waitOfferOnly(oF.code)), 'not offered')
await offline(rider)
for (const o of [oD, oF]) await j('POST', `/partner/vendor/orders/${o.id}/delivered`, { otp: await codeOf(o), cashCollected: true }, T(v1))

// a declined offer moves to the next rider
await online(rider); await online(rider2); await drain([rider, rider2])
const o7 = await packedOrder()
await j('POST', `/partner/vendor/orders/${o7.id}/ready`, null, T(v1))
const first = await waitAnyRiderOffer([['rider', rider], ['rider2', rider2]])
ok('one of the two riders was offered it', first?.offer?.orderCode === o7.code, first?.offer)
r = await j('POST', `/delivery/offers/${first?.offer?.id}/decline`, { reason: 'Too far' }, T(first?.tok)); ok('declined', r.s === 200, r.b)
const secondTok = first?.who === 'rider' ? rider2 : rider
ok('passed to the other rider', Boolean(await waitRiderOffer(secondTok, o7.code)), 'not passed on')

// an admin cancels an order a rider is carrying
await j('POST', `/delivery/offers/${(await j('GET', '/delivery/state', null, T(secondTok))).b.data?.offer?.id}/accept`, {}, T(secondTok))
await adminLogin()
r = await A('POST', `/bookings/medicine/${o7.id}/cancel`, { reason: 'Customer asked by phone' })
ok('admin cancels an order a rider holds', r.b.data?.status === 'cancelled', r.b)
ad = await adminDelivery(o7.id)
ok('its delivery is cancelled too', ad?.delivery?.status === 'cancelled', ad?.delivery?.status)
r = await j('GET', '/delivery/state', null, T(secondTok))
ok('the rider is freed, not left driving to a cancelled order', r.b.data?.job === null, r.b.data)

// the rider's own history, and the admin's list of riders
r = await j('GET', '/delivery/jobs', null, T(rider3)); ok('a rider sees their finished deliveries', Array.isArray(r.b.data) && r.b.data.length >= 1, r.b)
await adminLogin()
r = await A('GET', '/partners?role=medicine_delivery')
ok('admin lists delivery riders', (r.b.data || []).length >= 3 && r.b.data.every((p) => p.role === 'medicine_delivery'), r.b.data?.length)
for (const t of [rider, rider2, rider3]) await offline(t)

/* ------------------------------------------------- admin access and the approval notice */

// Staff who look after drivers see riders too (no separate permission to grant).
await adminLogin()
r = await A('POST', '/roles', { name: 'Fleet Desk P16', description: 'Drivers only', permissions: ['dashboard.view', 'drivers.view', 'drivers.write'] })
const fleetRole = r.b.data?.id
r = await A('POST', '/staff', { name: 'Fleet Desk', email: `fleet.p16.${Date.now()}@lifeline.test`, password: 'Fleet@123456789', role: fleetRole })
ok('a drivers-only staff login is created', r.s === 201, r.b)
const staffJar = {}
const S = async (m, p, b) => {
  const res = await fetch(B + '/admin' + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', Cookie: Object.entries(staffJar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: b ? JSON.stringify(b) : undefined })
  for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); staffJar[kv.slice(0, i)] = kv.slice(i + 1) }
  const t = await res.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: res.status, b: body }
}
await S('POST', '/auth/login', { email: r.b.data?.email, password: 'Fleet@123456789' })
r = await S('GET', '/partners?role=medicine_delivery')
ok('staff with drivers.view see the delivery riders', r.s === 200 && (r.b.data || []).length >= 3, r.s === 200 ? r.b.data?.length : r.b)

// A rider's review notice reaches the Driver app they use, not the Partner app.
await adminLogin()
const pendingRow = ((await A('GET', '/partners?role=medicine_delivery&status=pending')).b.data || []).find((p) => p.displayName === 'Pending Rider')
r = await A('POST', `/partners/${pendingRow?.id}/review`, { decision: 'reject', reason: 'Aadhaar photo is blurred' })
ok('admin can send a rider back for changes', r.s === 200, r.b)
r = await j('GET', '/me/notifications', null, T(riderPending))
ok('the rider is told in the Driver app', (r.b.data || []).some((n) => /Aadhaar photo is blurred/.test(n.body || '')), r.b.data)

/* ------------------------------------------------- final review: privacy and timers */

// A rider's position is only shared once they have taken the job.
await online(rider); await drain([rider])
const oP = await packedOrder()
await j('POST', `/partner/vendor/orders/${oP.id}/ready`, null, T(v1))
const offP = await waitRiderOffer(rider, oP.code)
const dP = (await j('GET', `/app/medicine/orders/${oP.id}`, null, T(cust))).b.data?.deliveryId
const cw = await sock(cust)
ok('the customer can open the delivery room early', (await ackOf(cw, 'delivery:watch', dP))?.ok === true, dP)
let early = null
cw.on('rider:location', (x) => { if (!early) early = x })
await j('POST', '/delivery/location', { lat: 28.6301, lng: 77.2101 }, T(rider))
await sleep(600)
ok('a rider who has only been offered the job is not tracked', early === null, early)
r = await j('GET', `/app/medicine/orders/${oP.id}/tracking`, null, T(cust))
ok('nor over REST', r.s === 200 && r.b.data === null, r.b)
r = await j('POST', `/delivery/offers/${offP?.id}/accept`, {}, T(rider))
ok('the rider takes the job', r.s === 200 && r.b.data?.status === 'assigned', r.b)
// A generous window: a busy server can take a moment, and this asserts the
// position arrives at all, not how fast.
const later = new Promise((res) => { cw.once('rider:location', res); setTimeout(() => res(null), 10000) })
await j('POST', '/delivery/location', { lat: 28.6302, lng: 77.2102 }, T(rider))
ok('once they take it, the customer sees them', (await later)?.lat === 28.6302, 'no location after accept')
r = await j('GET', `/app/medicine/orders/${oP.id}/tracking`, null, T(cust))
ok('before pickup the route goes by the pharmacy, with no arrival time promised', r.b.data?.stage === 'assigned' && r.b.data?.etaMinutes === null, r.b)
cw.close()
await adminLogin(); await A('POST', `/bookings/medicine/${oP.id}/cancel`, { reason: 'test cleanup' })
await offline(rider)

// Another rider poking at an offer must not stop it from timing out.
await adminLogin()
r = await A('PATCH', '/settings', { values: { 'ops.deliveryOfferSeconds': 15 } })
ok('offer countdown set to 15 s for this check', r.s === 200, r.b)
await online(rider); await drain([rider])
const oT = await packedOrder()
await j('POST', `/partner/vendor/orders/${oT.id}/ready`, null, T(v1))
const offT = await waitRiderOffer(rider, oT.code)
r = await j('POST', `/delivery/offers/${offT?.id}/accept`, {}, T(rider2)); ok('a stranger cannot accept it', r.s === 409, r.b)
r = await j('POST', `/delivery/offers/${offT?.id}/decline`, { reason: 'not mine' }, T(rider3)); ok('a stranger cannot decline it', r.s === 409, r.b)
await sleep(17500)
const dT = (await adminDelivery(oT.id))?.delivery
ok('the ignored offer still times out on schedule', dT?.status === 'no_rider' && dT.offers?.[0]?.response === 'timeout', { status: dT?.status, response: dT?.offers?.[0]?.response })
await adminLogin(); await A('PATCH', '/settings', { values: { 'ops.deliveryOfferSeconds': 45 } })
await offline(rider)

/* ------------------------------------------------- admin controls the radius and the commission */

const setOps = async (values) => { await adminLogin(); return A('PATCH', '/settings', { values }) }
const ledgerFor = async (tok, code) => ((await j('GET', '/partner/earnings', null, T(tok))).b.data?.entries || []).filter((e) => e.bookingCode === code)

// A rider far from the pharmacy: in range only when the admin widens the radius.
await offline(rider2); await offline(rider3)
await online(rider)
await j('POST', '/delivery/location', { lat: 29.03, lng: 77.2167 }, T(rider)) // ~44 km north of the CP pharmacy
await drain([rider])
r = await setOps({ 'ops.deliveryRadiusKm': 20 }); ok('admin sets the rider radius to 20 km', r.s === 200, r.b)
const oFar = await packedOrder()
await j('POST', `/partner/vendor/orders/${oFar.id}/ready`, null, T(v1))
await sleep(1500)
let adFar = await adminDelivery(oFar.id)
ok('at 20 km a rider 44 km away is not offered the job', adFar?.delivery?.status === 'no_rider', adFar?.delivery?.status)

r = await setOps({ 'ops.deliveryRadiusKm': 60 }); ok('admin widens the rider radius to 60 km', r.s === 200, r.b)
await j('POST', '/delivery/status', { online: false }, T(rider))
await online(rider)
await j('POST', '/delivery/location', { lat: 29.03, lng: 77.2167 }, T(rider))
const offFar = await waitRiderOffer(rider, oFar.code)
ok('the new radius takes effect at once — the same rider is now offered it', Boolean(offFar), 'still not offered')
await setOps({ 'ops.deliveryRadiusKm': 20 })

// The rider's commission is an admin commission rule, like every other service's.
r = await adminLogin()
let rules = (await A('GET', '/commission-rules?limit=100')).b.data || []
const riderRule = rules.find((x) => x.service === 'medicine_delivery' && !x.partner)
ok('there is a default commission rule for medicine delivery riders', Boolean(riderRule), rules.map((x) => x.service))
ok('riders start at 0% so they keep the whole delivery fee', riderRule?.percent === 0, riderRule?.percent)

r = await A('PUT', `/commission-rules/${riderRule?.id}`, { service: 'medicine_delivery', partner: null, percent: 10, note: '', active: true })
ok('admin sets the rider commission to 10%', r.s === 200 && r.b.data?.percent === 10, r.b)

// Deliver one order at the new rate.
await j('POST', `/delivery/offers/${offFar?.id}/accept`, {}, T(rider))
await j('POST', `/delivery/jobs/${offFar?.id}/pickup`, null, T(rider))
const otpFar = (await j('GET', `/app/medicine/orders/${oFar.id}`, null, T(cust))).b.data?.deliveryOtp
r = await j('POST', `/delivery/jobs/${offFar?.id}/delivered`, { otp: otpFar, cashCollected: true }, T(rider))
ok('delivered at the new commission rate', r.b.data?.status === 'delivered', r.b)
const farEntries = await ledgerFor(rider, oFar.code)
const earned = farEntries.find((e) => e.kind === 'earning')
ok('the rider keeps ₹27 of the ₹30 fee at 10%', earned?.amount === 27, farEntries)
ok('the ledger records the 10% cut against the rider', earned?.commission === 3 && earned?.commissionPercent === 10, earned)
r = await A('PUT', `/commission-rules/${riderRule?.id}`, { service: 'medicine_delivery', partner: null, percent: 0, note: '', active: true })
ok('admin can put it back to 0%', r.b.data?.percent === 0, r.b)

console.log(`\n${fails ? '❌' : '✅'} p16: ${fails} failure(s)`)
process.exit(fails ? 1 : 0)
