/**
 * The emergency button, end to end.
 *
 * One tap in the User app has to reach two places at once: every free driver's
 * phone, and the admin panel's emergency board. This suite watches all three
 * sides on live sockets at the same time and follows one SOS from the tap to
 * the ambulance arriving, so a change that silently stops notifying one side
 * fails here.
 *
 * The admin socket matters most: the panel's red banner is driven by `ops:sos`,
 * not by polling, so nothing else would catch it going missing.
 */
import { io } from 'socket.io-client'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5099', B = ORIGIN + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const step = (n) => console.log(`\n── ${n}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const jar = {}
const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ')
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); save(r.headers); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body } }
const A = (m, p, b) => j(m, '/admin' + p, b, { Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' })
const signIn = async (phone, app) => { await j('POST', '/auth/otp/send', { phone, app }); return (await j('POST', '/auth/otp/verify', { phone, app, code: '123456' })).b.data }
const T = (t) => ({ Authorization: 'Bearer ' + t })

/** A connected client (phone or admin panel) that records every event it receives. */
function watcher(label, opts) {
  const s = io(ORIGIN, { path: '/api/socket.io', transports: ['websocket'], ...opts })
  const events = []
  s.onAny((event, data) => events.push({ event, data, at: Date.now() }))
  const ready = new Promise((res, rej) => { s.on('connect', res); s.on('connect_error', rej) })
  const waitFor = async (event, pred = () => true, timeout = 10000) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
      const hit = events.find((e) => e.event === event && pred(e.data) && !e.used)
      if (hit) { hit.used = true; return hit.data }
      await sleep(50)
    }
    throw new Error(`${label}: no ${event} within ${timeout}ms (got ${events.map((e) => e.event).join(',') || 'nothing'})`)
  }
  return { s, events, ready, waitFor, label }
}

const PICKUP = { lat: 28.6315, lng: 77.2167 } // Connaught Place
const SPOTS = { a: { lat: 28.6330, lng: 77.2190 }, b: { lat: 28.6500, lng: 77.2300 }, c: { lat: 28.6420, lng: 77.2250 } }

step('setup: admin signs in and opens the live panel')
await j('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })
let r = await A('PATCH', '/settings', { values: { 'ops.sosEnabled': true, 'ops.sosBroadcastSeconds': 20, 'ops.sosRadiusKm': 25, 'ops.ambulanceRequestSeconds': 10 } })
ok('SOS switched on', r.s === 200, r.b)
// The admin panel connects with its session cookie, exactly as the browser does.
// Polling first, because that is the handshake the cookie rides on.
const admin = watcher('admin', { transports: ['polling', 'websocket'], withCredentials: true, extraHeaders: { Cookie: ck() } })
const adminUp = await admin.ready.then(() => true).catch((e) => e.message)
ok('admin panel socket joins the ops room with its session cookie', adminUp === true, adminUp)

step('setup: three drivers go online near the caller')
// Start from a known fleet: every seeded driver offline, so "who was alerted"
// means exactly the drivers this suite put on the road, whatever ran before it.
for (const ph of ['9800000001', '9800000002', '9800000003', '9800000004', '9800000005']) {
  const a = await signIn(ph, 'driver')
  await j('POST', '/driver/status', { online: false }, T(a.accessToken))
}
const D = {}
for (const [k, ph] of [['a', '9800000001'], ['b', '9800000002'], ['c', '9800000003']]) {
  const auth = await signIn(ph, 'driver')
  D[k] = { token: auth.accessToken, id: auth.user.id, sock: watcher(`driver-${k}`, { auth: { token: auth.accessToken } }) }
  await D[k].sock.ready
  await j('POST', '/driver/status', { online: true }, T(D[k].token))
  await j('POST', '/driver/location', SPOTS[k], T(D[k].token))
}
ok('three drivers online with GPS', Object.values(D).every((d) => d.sock.s.connected))

step('the user taps the emergency button')
const cust = await signIn('9811111111', 'user'); const CT = T(cust.accessToken)
const user = watcher('user', { auth: { token: cust.accessToken } }); await user.ready
const tapped = Date.now()
r = await j('POST', '/app/ambulance/sos', { location: PICKUP }, CT)
const sos = r.b.data
ok('SOS accepted with no booking form', r.s === 201 && sos?.emergency === true && sos.status === 'searching', r.b)
ok('a destination was chosen for them', Boolean(sos?.hospital?.name), sos?.hospital)
ok('the caller is placed on the map', sos?.pickup?.location?.lat === PICKUP.lat && sos.pickup.address?.length > 3, sos?.pickup)

step('→ it reaches the drivers')
const alerted = []
for (const k of Object.keys(D)) {
  const o = await D[k].sock.waitFor('offer:new', (x) => x.id === sos.id).catch(() => null)
  if (o) alerted.push({ k, o, at: Date.now() })
}
ok('every online driver is alerted — not one at a time', alerted.length === 3, alerted.map((a) => a.k))
// They must land together (one round), and the whole tap → alert path must be quick.
const spread = Math.max(...alerted.map((a) => a.at)) - Math.min(...alerted.map((a) => a.at))
const toLast = Math.max(...alerted.map((a) => a.at)) - tapped
ok(`alerts go out as one round (spread ${spread} ms, not a queue of countdowns)`, spread < 1000, `${spread} ms apart`)
ok(`every driver is alerted within 5 s of the tap (took ${toLast} ms)`, toLast < 5000, `${toLast} ms`)
ok('each driver sees it marked as an SOS', alerted.every((a) => a.o.offer?.sos === true), alerted[0]?.o?.offer)
ok('each driver gets the pickup, the distance and a countdown', alerted.every((a) => a.o.pickup?.address && a.o.offer.expiresAt && a.o.offer.distanceToPickupKm >= 0), alerted[0]?.o?.offer)
const alertNote = await D.a.sock.waitFor('notification', (n) => n.service === 'ambulance').catch(() => null)
ok('drivers also get a push/inbox alert', alertNote?.title?.includes('EMERGENCY'), alertNote)

step('→ and it reaches the admin panel')
const banner = await admin.waitFor('ops:sos', (b) => b.id === sos.id).catch(() => null)
ok('admin panel is pushed the SOS instantly (red banner)', Boolean(banner), 'no ops:sos event')
ok('the banner carries the code and the pickup', banner?.code === sos.code && Boolean(banner?.pickup?.address), banner?.pickup)
ok('the admin sees who to call back', Boolean(banner?.patient?.phone || banner?.customer), banner?.patient)
await admin.waitFor('ops:booking', (b) => b.id === sos.id).catch(() => null)
r = await A('GET', '/operations/emergency')
const row = r.b.data?.find((b) => b.id === sos.id)
ok('it is on the emergency board, waiting', row?.status === 'searching' && row.waitingSeconds >= 0, row?.status)
ok('the board shows how many ambulances were alerted', row?.broadcast?.alerted === 3 && row.broadcast.live === true, row?.broadcast)

step('the first driver to accept takes it; the rest are released')
r = await j('POST', `/driver/offers/${sos.id}/accept`, null, T(D.b.token))
ok('driver B accepts', r.s === 200 && r.b.data.status === 'accepted', r.b)
for (const k of ['a', 'c']) {
  const gone = await D[k].sock.waitFor('offer:withdrawn', (o) => String(o.id) === String(sos.id)).catch(() => null)
  ok(`driver ${k.toUpperCase()}'s alert closes by itself`, Boolean(gone), 'alert left on screen')
}
r = await j('POST', `/driver/offers/${sos.id}/accept`, null, T(D.a.token))
ok('a slower driver is told it is gone, not given the trip', r.s === 409 && r.b.code === 'OFFER_GONE', r.b)
r = await j('GET', '/driver/state', null, T(D.a.token))
ok('the slower driver is free for the next job', !r.b.data.trip && !r.b.data.offer, r.b.data)

step('→ the user and the admin are both told, live')
const toUser = await user.waitFor('booking:update', (b) => b.id === sos.id && b.status === 'accepted').catch(() => null)
ok('user screen switches to tracking, with the driver named', toUser?.driver?.name && toUser.driver.plate, toUser?.driver)
ok('user is not given the driver’s personal number', !JSON.stringify(toUser || {}).includes('+9198000'), 'phone leaked')
const toAdmin = await admin.waitFor('ops:booking', (b) => b.id === sos.id && b.status === 'accepted').catch(() => null)
ok('admin board moves it to “on the way” live', Boolean(toAdmin?.driverSnapshot?.name), toAdmin?.driverSnapshot)
const accepted = await user.waitFor('notification', (n) => n.service === 'ambulance' && /on the way/i.test(n.title)).catch(() => null)
ok('user gets the “ambulance on the way” notification', Boolean(accepted), accepted)

step('the trip runs to the hospital')
// The tracking screen follows the trip, exactly as followBooking() does on open.
const watch = await user.s.emitWithAck('booking:watch', String(sos.id))
ok('user app may follow its own SOS trip', watch.ok === true, watch)
const ackLoc = await D.b.sock.s.emitWithAck('driver:location', { lat: 28.6400, lng: 77.2200 })
ok('driver position accepted', ackLoc.ok === true, ackLoc)
const pos = await user.waitFor('driver:location').catch(() => null)
ok('user watches the ambulance move on the map', pos?.lat === 28.6400 && pos.lng === 77.2200, pos)
// The ETA comes from the road route, which is worked out just after the trip is accepted.
await D.b.sock.s.emitWithAck('driver:location', { lat: 28.6390, lng: 77.2195 })
const withEta = await user.waitFor('driver:location', (p) => p.etaMinutes > 0).catch(() => null)
ok('and is given a live ETA and distance for the ambulance', withEta?.etaMinutes > 0 && withEta.distanceKm > 0, withEta)
r = await j('POST', `/driver/trips/${sos.id}/hospital`, { hospital: 'kalindi-care' }, T(D.b.token))
ok('driver can change the destination on the way', r.s === 200 && r.b.data.hospital?.code === 'kalindi-care', r.b)
for (const st of ['arrived', 'on_board', 'reached']) {
  r = await j('POST', `/driver/trips/${sos.id}/advance`, {}, T(D.b.token))
  ok(`trip advances → ${st}`, r.b.data?.status === st, r.b)
}
r = await j('POST', `/driver/trips/${sos.id}/advance`, { paymentCollected: true }, T(D.b.token))
ok('trip completes with a fare', r.b.data?.status === 'completed' && r.b.data.fare?.final > 0, r.b.data?.fare)
r = await A('GET', '/operations/emergency')
ok('the closed SOS stays on the board for review', r.b.data?.some((b) => b.id === sos.id && b.status === 'completed'), r.b.data?.length)

step('the window passes with nobody accepting: it must not die on the spot')
// The one driver left online runs a BLS ambulance, while the SOS asked for ALS.
// A broadcast takes any ambulance, and so must the one-at-a-time fallback after
// it — narrowing back to the booking's type here once left an SOS with nobody
// to ask, so the request went straight to "no driver" and only an admin
// assignment ever reached the driver.
r = await A('PATCH', '/settings', { values: { 'ops.sosBroadcastSeconds': 15, 'ops.sosDefaultAmbulanceType': 'als', 'ops.ambulanceRequestSeconds': 30 } })
for (const k of ['a', 'c']) await j('POST', '/driver/status', { online: false }, T(D[k].token))
const bls = await signIn('9800000004', 'driver') // Dev BLS, a different ambulance type
const blsSock = watcher('driver-bls', { auth: { token: bls.accessToken } }); await blsSock.ready
await j('POST', '/driver/status', { online: true }, T(bls.accessToken))
await j('POST', '/driver/location', SPOTS.a, T(bls.accessToken))
r = await j('POST', '/driver/status', { online: false }, T(D.b.token)); ok('the ALS drivers are all offline', r.s === 200, r.b)

r = await j('POST', '/app/ambulance/sos', { location: PICKUP }, CT)
const sos3 = r.b.data
ok('SOS asks for ALS but a BLS ambulance is all there is', r.s === 201 && sos3?.ambulanceType === 'als', r.b)
const sosAlert = await blsSock.waitFor('offer:new', (x) => x.id === sos3.id && x.offer?.sos).catch(() => null)
ok('the BLS driver is alerted anyway — an emergency takes what it can get', Boolean(sosAlert), 'not alerted')
// Let the window run out without answering, exactly as a driver who missed the banner would.
const second = await blsSock.waitFor('offer:new', (x) => x.id === sos3.id && !x.offer?.sos, 25000).catch(() => null)
ok('after the window it comes back as a normal offer with a countdown', Boolean(second), 'request died instead of being offered again')
r = await j('GET', '/driver/state', null, T(bls.accessToken))
ok('and it is there if the driver reopens the app', r.b.data.offer?.id === sos3.id, r.b.data?.offer ?? null)
r = await j('POST', `/driver/offers/${sos3.id}/accept`, null, T(bls.accessToken))
ok('the driver can still take it without an admin stepping in', r.s === 200 && r.b.data.status === 'accepted', r.b)
await A('POST', `/bookings/ambulance/${sos3.id}/cancel`, { reason: 'Fallback test finished' })
await j('POST', '/driver/status', { online: false }, T(bls.accessToken))
blsSock.s.close()

step('nobody free: the admin is told so they can act')
for (const k of Object.keys(D)) {
  r = await j('POST', '/driver/status', { online: false }, T(D[k].token))
  ok(`driver ${k.toUpperCase()} goes offline`, r.s === 200, r.b)
}
await sleep(200)
r = await j('POST', '/app/ambulance/sos', { location: PICKUP }, CT)
const sos2 = r.b.data
ok('SOS still accepted with no drivers online', r.s === 201 && sos2?.emergency === true, r.b)
const unanswered = await admin.waitFor('ops:sos-unanswered', (b) => b.id === sos2.id).catch(() => null)
ok('admin is alerted that nobody took it', Boolean(unanswered), 'no ops:sos-unanswered event')
const nd = await user.waitFor('booking:update', (b) => b.id === sos2.id && b.status === 'no_driver').catch(() => null)
ok('user is told to try again or call 112', Boolean(nd), 'user left waiting silently')
r = await A('GET', '/operations/emergency')
ok('it is waiting at the top of the admin board', r.b.data?.some((b) => b.id === sos2.id && b.status === 'no_driver'), r.b.data?.length)
r = await A('POST', `/bookings/ambulance/${sos2.id}/cancel`, { reason: 'Handled on the helpline' })
ok('admin can close it from the board', r.b.data?.status === 'cancelled', r.b)

for (const d of Object.values(D)) d.sock.s.close()
user.s.close(); admin.s.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
