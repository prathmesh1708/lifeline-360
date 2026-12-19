import { io } from 'socket.io-client'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5099', B = ORIGIN + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const jar = {}
const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ')
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); save(r.headers); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body } }
const A = (m, p, b) => j(m, '/admin' + p, b, { Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' })
const signIn = async (phone, app) => { await j('POST', '/auth/otp/send', { phone, app }); return (await j('POST', '/auth/otp/verify', { phone, app, code: '123456' })).b.data }
const T = (t) => ({ Authorization: 'Bearer ' + t })

/** A connected phone that records every event it receives. */
function phone(token, label) {
  const s = io(ORIGIN, { path: '/api/socket.io', auth: { token }, transports: ['websocket'] })
  const events = []
  s.onAny((event, data) => events.push({ event, data, at: Date.now() }))
  const ready = new Promise((res, rej) => { s.on('connect', res); s.on('connect_error', rej) })
  const waitFor = async (event, pred = () => true, timeout = 8000) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
      const hit = events.find((e) => e.event === event && pred(e.data) && !e.used)
      if (hit) { hit.used = true; return hit.data }
      await sleep(50)
    }
    throw new Error(`${label}: no ${event} within ${timeout}ms (got ${events.map((e) => e.event).join(',')})`)
  }
  return { s, events, ready, waitFor, label }
}

// Kalindi Care hospital (seeded) sits at 28.6074, 77.297. Pickup in Connaught Place.
const PICKUP = { lat: 28.6315, lng: 77.2167 }
const near = { lat: 28.6330, lng: 77.2190 } // ~0.3 km
const mid = { lat: 28.6500, lng: 77.2300 } // ~2.4 km
const far = { lat: 28.6900, lng: 77.2600 } // ~7.7 km
const outside = { lat: 28.9000, lng: 77.5000 } // ~40 km, beyond radius

// ---------- setup: admin, short countdown
await j('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })
let r = await A('PATCH', '/settings', { values: { 'ops.ambulanceRequestSeconds': 10, 'ops.maxDispatchRadiusKm': 15 } }); ok('countdown set to 10 s', r.s === 200, r.b)

const D = {}
for (const [k, ph] of [['near', '9800000001'], ['mid', '9800000002'], ['far', '9800000003'], ['bls', '9800000004'], ['unapproved', '9800000005']]) {
  const auth = await signIn(ph, 'driver'); D[k] = { token: auth.accessToken, id: auth.user.id, sock: phone(auth.accessToken, k) }; await D[k].sock.ready
}
ok('all driver sockets connected', Object.values(D).every((d) => d.sock.s.connected))

r = await j('POST', '/driver/status', { online: true }, T(D.unapproved.token)); ok('unapproved driver cannot go online', r.s === 403 && r.b.code === 'NOT_APPROVED')
for (const [k, loc] of [['near', near], ['mid', mid], ['far', far], ['bls', near]]) {
  r = await j('POST', '/driver/status', { online: true }, T(D[k].token)); if (r.s !== 200) ok(`${k} online`, false, r.b)
  r = await j('POST', '/driver/location', loc, T(D[k].token)); if (r.s !== 200) ok(`${k} location`, false, r.b)
}
ok('4 drivers online with GPS', true)

// ---------- customer books
const cust = await signIn('9811111111', 'user'); const CT = T(cust.accessToken)
const custSock = phone(cust.accessToken, 'customer'); await custSock.ready
r = await j('POST', '/app/ambulance/estimate', { hospital: 'kalindi-care', pickupLocation: PICKUP }, CT)
ok('estimate: distance + fares per type', r.b.data?.distanceKm > 5 && r.b.data.types.some((t) => t.id === 'als' && t.estimate >= t.min && t.estimate <= t.max), r.b)
r = await j('POST', '/app/ambulance/bookings', { ambulanceType: 'als', hospital: 'kalindi-care', pickup: { address: 'Block A, Connaught Place', location: PICKUP }, patient: { name: 'Ravi Kumar', age: 64, gender: 'Male', condition: 'Chest pain' } }, CT)
ok('booking created (searching)', r.s === 201 && r.b.data.status === 'searching' && /^LL-A-\d{5}$/.test(r.b.data.code), r.b)
ok('booking has the pickup → hospital route (road or estimate)', r.b.data.tripRoute?.distanceMeters > 1000 && r.b.data.tripRoute.durationSec > 0 && r.b.data.distanceKm > 1, r.b.data.tripRoute)
const bid = r.b.data.id
r = await j('POST', '/app/ambulance/bookings', { ambulanceType: 'als', hospital: 'kalindi-care', pickup: { address: 'Somewhere else 12', location: PICKUP } }, CT); ok('second active booking refused', r.s === 409 && r.b.code === 'ACTIVE_BOOKING')
const watch = await custSock.s.emitWithAck('booking:watch', bid); ok('customer may watch own booking', watch.ok === true)

// nearest gets the offer; BLS driver never does
let offer = await D.near.sock.waitFor('offer:new', (o) => o.id === bid)
// Offer distances are by road when Google is configured (straight line otherwise), so bounds allow for detours.
ok('nearest ALS driver offered first', offer.offer.distanceToPickupKm < 2.5 && offer.offer.seconds === 10 && offer.fare.driverShare > 0 && offer.patient.condition === 'Chest pain', offer)
ok('driver offer hides customer phone', !JSON.stringify(offer).includes('9811111111'))
r = await j('POST', `/driver/offers/${bid}/accept`, null, T(D.mid.token)); ok('another driver cannot accept', r.s === 409 && r.b.code === 'OFFER_GONE')
r = await j('POST', `/driver/offers/${bid}/decline`, { reason: 'Stuck in traffic' }, T(D.near.token)); ok('nearest declines', r.s === 200)
// 15 s, not the default 8: moving the offer on re-ranks the nearest few by real
// road ETA, and that call to Google can be slow when the machine is busy.
offer = await D.mid.sock.waitFor('offer:new', (o) => o.id === bid, 15000); ok('next nearest offered after decline', offer.offer.distanceToPickupKm > 1 && offer.offer.distanceToPickupKm < 7, offer.offer)
// mid lets it time out (10 s)
const t0 = Date.now()
offer = await D.far.sock.waitFor('offer:new', (o) => o.id === bid, 15000)
ok('timeout passes it on after ~10 s', Date.now() - t0 > 8000, Date.now() - t0)
await D.mid.sock.waitFor('offer:expired', (o) => String(o.id) === String(bid))
ok('timed-out driver told the offer expired', true)
r = await j('GET', '/driver/state', null, T(D.far.token)); ok('driver state shows the live offer', r.b.data.offer?.id === bid && r.b.data.offer.offer.seconds <= 10, r.b.data)
r = await j('POST', `/driver/offers/${bid}/accept`, null, T(D.far.token)); ok('far driver accepts', r.s === 200 && r.b.data.status === 'accepted', r.b)
const upd = await custSock.waitFor('booking:update', (b) => b.id === bid && b.status === 'accepted')
ok('customer told: driver assigned (name + plate, no phone)', upd.driver?.name === 'Chand Far' && upd.driver.plate === 'DL01AA0003' && !JSON.stringify(upd).includes('+91980'), upd.driver)
r = await j('POST', '/driver/status', { online: false }, T(D.far.token)); ok('cannot go offline mid-trip', r.s === 409 && r.b.code === 'ON_TRIP')
const toPickup = await custSock.waitFor('booking:update', (b) => b.id === bid && b.liveRoute?.leg === 'to_pickup')
ok('live route driver → pickup sent after accept', toPickup.liveRoute.distanceMeters > 0 && toPickup.eta?.minutes > 0, toPickup.liveRoute)

// live location to customer (socket path)
const ack = await D.far.sock.s.emitWithAck('driver:location', { lat: 28.66, lng: 77.24 })
ok('driver location over socket', ack.ok === true, ack)
const loc = await custSock.waitFor('driver:location'); ok('customer gets driver position + ETA', loc.lat === 28.66 && loc.etaMinutes > 0 && loc.leg === 'to_pickup', loc)
const prog = await D.far.sock.waitFor('trip:progress', (p) => p.id === bid); ok('driver gets their own road ETA', prog.etaMinutes > 0 && prog.distanceKm > 0, prog)

// another customer cannot follow this trip
const other = await signIn('9822222222', 'user'); const otherSock = phone(other.accessToken, 'other'); await otherSock.ready
ok('stranger cannot watch the trip', (await otherSock.s.emitWithAck('booking:watch', bid)).ok === false)
r = await j('GET', `/app/ambulance/bookings/${bid}`, null, T(other.accessToken)); ok('stranger cannot read the booking', r.s === 404)

// stages
for (const st of ['arrived', 'on_board']) { r = await j('POST', `/driver/trips/${bid}/advance`, {}, T(D.far.token)); ok(`advance → ${st}`, r.b.data?.status === st, r.b) }
const toHospital = await custSock.waitFor('booking:update', (b) => b.id === bid && b.status === 'on_board' && b.liveRoute?.leg === 'to_hospital')
ok('live route switches to the hospital leg once on board', toHospital.liveRoute.distanceMeters > 0, toHospital.liveRoute)
r = await j('POST', `/app/ambulance/bookings/${bid}/cancel`, { reason: 'changed mind' }, CT); ok('customer cannot cancel once patient on board', r.s === 409)
r = await j('POST', `/driver/trips/${bid}/advance`, {}, T(D.far.token)); ok('advance → reached', r.b.data?.status === 'reached' && !r.b.data.liveRoute, r.b.data?.liveRoute)
r = await j('POST', `/driver/trips/${bid}/advance`, { paymentCollected: true }, T(D.far.token)); ok('advance → completed with fare', r.b.data?.status === 'completed' && r.b.data.fare.driverShare > 0 && r.b.data.paymentCollected, r.b)
r = await j('POST', `/driver/trips/${bid}/advance`, {}, T(D.far.token)); ok('cannot advance a closed trip', r.s === 409)
r = await j('GET', '/driver/trips', null, T(D.far.token)); ok('driver trip history', r.b.data.length === 1 && r.b.data[0].code && r.b.meta?.completedTrips === 1 && r.b.meta.rating === null, r.b.meta)
r = await j('GET', '/driver/state', null, T(D.far.token)); ok('driver free again after completing', !r.b.data.trip && !r.b.data.offer)

// ---------- cancel while searching withdraws the offer
r = await j('POST', '/app/ambulance/bookings', { ambulanceType: 'als', hospital: 'kalindi-care', pickup: { address: 'Block B, Connaught Place', location: PICKUP } }, CT)
const b2 = r.b.data.id
await D.near.sock.waitFor('offer:new', (o) => o.id === b2)
r = await j('POST', `/app/ambulance/bookings/${b2}/cancel`, { reason: 'Took a taxi' }, CT); ok('customer cancels while searching', r.b.data?.status === 'cancelled')
await D.near.sock.waitFor('offer:withdrawn', (o) => String(o.id) === String(b2)); ok('driver told the offer was withdrawn', true)
r = await j('GET', '/driver/state', null, T(D.near.token)); ok('driver freed by cancel', !r.b.data.offer)

// ---------- going offline with an offer passes it on
r = await j('POST', '/app/ambulance/bookings', { ambulanceType: 'als', hospital: 'kalindi-care', pickup: { address: 'Block C, Connaught Place', location: PICKUP } }, CT)
const b3 = r.b.data.id
await D.near.sock.waitFor('offer:new', (o) => o.id === b3)
r = await j('POST', '/driver/status', { online: false }, T(D.near.token)); ok('driver goes offline with an offer', r.s === 200)
// Next driver is ranked by road ETA, and "far" moved during the first trip, so either may come next.
let firstNext = null
for (let t = 0; !firstNext && t < 160; t++) { firstNext = [D.mid, D.far].find((d) => d.sock.events.some((e) => e.event === 'offer:new' && e.data?.id === b3)); if (!firstNext) await sleep(50) }
if (!firstNext) throw new Error('b3 was not offered to mid or far')
await firstNext.sock.waitFor('offer:new', (o) => o.id === b3)
ok('offer moved to next driver', true)
const secondNext = firstNext === D.mid ? D.far : D.mid
await j('POST', `/driver/offers/${b3}/decline`, {}, T(firstNext.token))
await secondNext.sock.waitFor('offer:new', (o) => o.id === b3)
await j('POST', `/driver/offers/${b3}/decline`, {}, T(secondNext.token))
const nd = await custSock.waitFor('booking:update', (b) => b.id === b3 && b.status === 'no_driver'); ok('everyone declined → no_driver', nd.status === 'no_driver')

// ---------- admin board, assign, cancel
r = await A('GET', '/operations/live'); ok('live board lists booking + online drivers', r.b.data.bookings.some((b) => b.id === b3) && r.b.data.drivers.length >= 3, r.b.data?.drivers?.length)
ok('admin sees customer phone', r.b.data.bookings.find((b) => b.id === b3).customer.phone === '+919811111111')
r = await A('POST', `/bookings/ambulance/${b3}/assign`, { driverId: D.bls.id }); ok('admin assigns a driver', r.s === 200 && r.b.data.status === 'accepted', r.b)
await D.bls.sock.waitFor('trip:assigned', (o) => o.id === b3); ok('assigned driver notified', true)
r = await A('POST', `/bookings/ambulance/${b3}/cancel`, { reason: '' }); ok('admin cancel needs reason', r.s === 422)
r = await A('POST', `/bookings/ambulance/${b3}/cancel`, { reason: 'Duplicate request' }); ok('admin cancels active trip', r.b.data?.status === 'cancelled')
await D.bls.sock.waitFor('trip:cancelled', (o) => String(o.id) === String(b3)); ok('driver told trip cancelled', true)
r = await A('GET', '/bookings/ambulance?search=Block'); ok('admin bookings list + search', r.b.meta.total === 3, r.b.meta)
r = await A('GET', '/audit-logs?action=operations'); ok('dispatch actions audited', r.b.meta.total >= 2)

// ---------- no drivers at all (BLS booking far away), then retry
// The ALS crews stand down too: an ALS can cover a BLS job (see the upgrade
// test at the end), so leaving them online here would answer this booking.
for (const k of ['mid', 'far']) await j('POST', '/driver/status', { online: false }, T(D[k].token))
await j('POST', '/driver/location', outside, T(D.bls.token))
r = await j('POST', '/app/ambulance/bookings', { ambulanceType: 'bls', hospital: 'kalindi-care', pickup: { address: 'Block D, Connaught Place', location: PICKUP } }, CT)
const b4 = r.b.data.id
const none = await custSock.waitFor('booking:update', (b) => b.id === b4 && b.status === 'no_driver'); ok('driver outside radius is not offered → no_driver', none.status === 'no_driver')
await j('POST', '/driver/location', near, T(D.bls.token))
r = await j('POST', `/app/ambulance/bookings/${b4}/retry`, null, CT); ok('retry searches again', r.s === 200, r.b)
await D.bls.sock.waitFor('offer:new', (o) => o.id === b4); ok('retry reaches the now-nearby driver', true)
// Back on the road for the SOS round below (b4 already has its offer, so this disturbs nothing).
for (const [k, loc] of [['mid', mid], ['far', far]]) {
  await j('POST', '/driver/status', { online: true }, T(D[k].token))
  await j('POST', '/driver/location', loc, T(D[k].token))
}

// ---------- emergency button (SOS): one tap, every free driver alerted at once
r = await A('PATCH', '/settings', { values: { 'ops.sosBroadcastSeconds': 15, 'ops.sosRadiusKm': 25 } }); ok('SOS window set to 15 s', r.s === 200, r.b)
await j('POST', `/app/ambulance/bookings/${b4}/cancel`, { reason: 'Making room for the SOS test' }, CT)
await sleep(300)

r = await j('POST', '/app/ambulance/sos', { location: PICKUP }, CT)
const sos = r.b.data
ok('SOS creates a booking with no form', r.s === 201 && sos?.status === 'searching' && sos.emergency === true, r.b)
ok('SOS picks a hospital on its own', Boolean(sos?.hospital?.name) && sos.pickup?.address?.length > 3, sos?.hospital)
r = await j('POST', '/app/ambulance/sos', { location: PICKUP }, CT)
ok('tapping SOS again returns the same trip, not an error', r.s === 201 && r.b.data.id === sos.id, r.b)

// An emergency is settled in cash with the driver: it is raised by holding one
// button, often for somebody who cannot be asked to pay online mid-emergency.
ok('an SOS trip is cash from the start', sos.paymentMethod === 'cash', sos.paymentMethod)
r = await j('PATCH', `/app/ambulance/bookings/${sos.id}/payment-method`, { paymentMethod: 'online' }, CT)
ok('and cannot be switched to paying online', r.s === 409 && r.b.code === 'EMERGENCY_CASH_ONLY', r.b)
r = await j('GET', `/app/ambulance/bookings/${sos.id}`, null, CT)
ok('the refused switch changed nothing', r.b.data?.paymentMethod === 'cash', r.b.data?.paymentMethod)
r = await j('PATCH', `/app/ambulance/bookings/${sos.id}/payment-method`, { paymentMethod: 'cash' }, CT)
ok('asking for cash again is harmless', r.s === 200, r.b)

const alerted = []
for (const k of ['mid', 'far', 'bls']) {
  const o = await D[k].sock.waitFor('offer:new', (x) => x.id === sos.id).catch(() => null)
  if (o) alerted.push({ k, o })
}
ok('every free driver is alerted at once', alerted.length >= 2, alerted.map((a) => a.k))
ok('drivers see it as an SOS, not an ordinary offer', alerted.every((a) => a.o.offer?.sos === true && a.o.emergency === true), alerted[0]?.o?.offer)
r = await j('GET', '/driver/state', null, T(D[alerted[0].k].token)); ok('an alerted driver sees the SOS on resume', r.b.data.offer?.id === sos.id && r.b.data.offer.offer.sos === true, r.b.data?.offer?.offer)

r = await A('GET', '/operations/emergency')
const board = r.b.data?.find((b) => b.id === sos.id)
ok('admin emergency board shows it waiting', Boolean(board) && board.status === 'searching' && board.broadcast.alerted >= 2 && board.broadcast.live === true, board?.broadcast)

// First to accept wins; everyone else's alert closes.
const winner = alerted[alerted.length - 1], loser = alerted[0]
r = await j('POST', `/driver/offers/${sos.id}/accept`, null, T(D[winner.k].token)); ok('first driver to accept takes the SOS', r.s === 200 && r.b.data.status === 'accepted', r.b)
await D[loser.k].sock.waitFor('offer:withdrawn', (o) => String(o.id) === String(sos.id)); ok('the other drivers\' alert is closed', true)
r = await j('POST', `/driver/offers/${sos.id}/accept`, null, T(D[loser.k].token)); ok('a second driver cannot take it', r.s === 409 && r.b.code === 'OFFER_GONE', r.b)

// The driver sets the real destination once they know what the patient needs.
r = await j('POST', `/driver/trips/${sos.id}/hospital`, { hospital: 'kalindi-care' }, T(D[winner.k].token))
ok('driver sets the destination hospital', r.s === 200 && r.b.data.hospital?.code === 'kalindi-care', r.b)
r = await A('POST', `/bookings/ambulance/${sos.id}/cancel`, { reason: 'SOS test finished' }); ok('SOS trip cancelled', r.b.data?.status === 'cancelled')
await sleep(300)

// Nobody accepts: the round ends and falls back to asking drivers one at a time.
r = await A('PATCH', '/settings', { values: { 'ops.sosBroadcastSeconds': 15 } })
r = await j('POST', '/app/ambulance/sos', { location: PICKUP }, CT)
const sos2 = r.b.data
ok('second SOS created', r.s === 201 && sos2?.emergency === true, r.b)
for (const k of ['mid', 'far', 'bls']) {
  const o = await D[k].sock.waitFor('offer:new', (x) => x.id === sos2.id).catch(() => null)
  if (o) await j('POST', `/driver/offers/${sos2.id}/decline`, { reason: 'Busy' }, T(D[k].token))
}
const fallback = await Promise.any(['mid', 'far', 'bls'].map((k) => D[k].sock.waitFor('offer:new', (x) => x.id === sos2.id && !x.offer?.sos, 20000))).catch(() => null)
ok('nobody accepted → falls back to one-at-a-time offers', Boolean(fallback), fallback ? '' : 'no sequential offer arrived')
r = await A('GET', '/operations/emergency')
ok('unanswered SOS stays on the emergency board', r.b.data?.some((b) => b.id === sos2.id), r.b.data?.length)
await A('POST', `/bookings/ambulance/${sos2.id}/cancel`, { reason: 'SOS test finished' })

// ---------- a better-equipped ambulance covers a booking when its own type is nobody's
// Only the ALS crews are out; the customer asks for a BLS.
r = await j('POST', '/driver/status', { online: false }, T(D.bls.token)); ok('the only BLS crew stands down', r.s === 200, r.b)
r = await j('POST', '/app/ambulance/bookings', { ambulanceType: 'bls', hospital: 'kalindi-care', pickup: { address: 'Block E, Connaught Place', location: PICKUP } }, CT)
const up = r.b.data
ok('BLS booking still accepted with no BLS crew online', r.s === 201 && up?.status === 'searching', r.b)
const upOffer = await Promise.any(['mid', 'far'].map((k) => D[k].sock.waitFor('offer:new', (x) => x.id === up.id, 12000))).catch(() => null)
ok('an ALS crew is offered the BLS job', Boolean(upOffer), upOffer ? '' : 'no ALS driver was offered the BLS booking')
ok('the job keeps the type and fare the customer booked', upOffer?.ambulanceType === 'bls' && upOffer?.fare?.estimate === up.fare.estimate, { type: upOffer?.ambulanceType, fare: upOffer?.fare?.estimate, booked: up.fare.estimate })

// Never the other way round: a BLS crew is not sent to an ICU booking.
await j('POST', `/app/ambulance/bookings/${up.id}/cancel`, { reason: 'Upgrade test finished' }, CT)
await sleep(300)
for (const k of ['mid', 'far']) await j('POST', '/driver/status', { online: false }, T(D[k].token))
await j('POST', '/driver/status', { online: true }, T(D.bls.token))
await j('POST', '/driver/location', near, T(D.bls.token))
r = await j('POST', '/app/ambulance/bookings', { ambulanceType: 'icu', hospital: 'kalindi-care', pickup: { address: 'Block F, Connaught Place', location: PICKUP } }, CT)
const down = r.b.data
const downOffer = await D.bls.sock.waitFor('offer:new', (x) => x.id === down.id, 4000).catch(() => null)
ok('a BLS crew is never sent to an ICU booking', !downOffer, downOffer ? 'BLS driver was offered the ICU job' : '')
const stranded = await custSock.waitFor('booking:update', (b) => b.id === down.id && b.status === 'no_driver', 8000).catch(() => null)
ok('ICU booking with no ICU crew → no_driver', Boolean(stranded), stranded ? '' : 'booking did not reach no_driver')

for (const d of Object.values(D)) d.sock.s.close()
custSock.s.close(); otherSock.s.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
