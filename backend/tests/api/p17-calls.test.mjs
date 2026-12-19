// In-app calling: who may call whom, the number never leaking, limits, and the Twilio call lifecycle.
import { createHmac } from 'node:crypto'
process.env.CALL_PROVIDER = 'twilio'
process.env.TWILIO_ACCOUNT_SID = 'ACtest'
process.env.TWILIO_VOICE_FROM = '+15550001111'
const { default: mongoose } = await import('mongoose')
const { default: AmbulanceBooking } = await import('../../src/models/bookings/AmbulanceBooking.js')
const { default: MedicineDelivery } = await import('../../src/models/bookings/MedicineDelivery.js')
const { default: NursingBooking } = await import('../../src/models/bookings/NursingBooking.js')
const { default: CallSession } = await import('../../src/models/system/CallSession.js')
const { startCall, endCall, callOut } = await import('../../src/services/call.service.js')

const ORIGIN = process.env.API_ORIGIN, B = ORIGIN + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x) ?? '').slice(0, 300)}`); if (!c) fails++ }
const jar = {}
const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ')
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); save(r.headers); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body, text: t } }
const A = (m, p, b) => j(m, '/admin' + p, b, { Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' })
const T = (t) => ({ Authorization: 'Bearer ' + t })
const signIn = async (phone, app, role) => { await j('POST', '/auth/otp/send', { phone, app, role }); const t = (await j('POST', '/auth/otp/verify', { phone, app, role, code: '123456' })).b.data?.accessToken; return { t, id: (await j('GET', '/auth/me', null, T(t))).b.data?.user?.id } }

await mongoose.connect(process.env.MONGODB_URI)
let r = await j('POST', '/admin/auth/login', { email: process.env.SEED_ADMIN_EMAIL || 'admin@lifeline360.in', password: process.env.SEED_ADMIN_PASSWORD || 'Admin@123456' })
ok('admin signed in', r.s === 200, r.b)
const cust = await signIn('9866666601', 'user'), stranger = await signIn('9866666602', 'user')
const driver = await signIn('9800000001', 'driver'), driver2 = await signIn('9800000002', 'driver')
const rider = await signIn('9805000001', 'driver')
const nurse = await signIn('9600000001', 'partner', 'caretaker')
ok('everyone signed in', [cust, stranger, driver, driver2, rider, nurse].every((x) => x.t && x.id), { cust, stranger, driver, driver2, rider, nurse })

const n = String(Date.now()).slice(-6)
const trip = (k, over = {}) => AmbulanceBooking.collection.insertOne({ code: `LL-A-T${n}${k}`, customer: new mongoose.Types.ObjectId(cust.id), driver: new mongoose.Types.ObjectId(driver.id), driverSnapshot: { name: 'Test Driver', phone: '+919800000001' }, status: 'accepted', createdAt: new Date(), ...over }).then((x) => String(x.insertedId))
const call = (who, service, bookingId) => j('POST', '/calls', { service, bookingId }, T(who.t))

// ---------- who may call whom
const t1 = await trip(1)
r = await call(cust, 'ambulance', t1); ok('customer calls their driver', r.s === 201 && r.b.data.calleeRole === 'driver' && r.b.data.calleeName === 'Test Driver', r.b)
ok('test mode says no real phone rang', r.b.data?.simulated === true, r.b)
ok('no phone number in the response', !/98(00|66)\d{6}/.test(r.text), r.text)
const firstId = r.b.data?.id
r = await call(driver, 'ambulance', t1); ok('driver calls the patient side', r.s === 201 && r.b.data.calleeRole === 'customer', r.b)
ok('driver never sees the customer number', !/9866666601/.test(r.text), r.text)
r = await call(stranger, 'ambulance', t1); ok('another customer cannot', r.s === 404, r.b)
r = await call(driver2, 'ambulance', t1); ok('another driver cannot', r.s === 404, r.b)
r = await call(rider, 'ambulance', t1); ok('a medicine rider cannot call about a trip', r.s === 404, r.b)
r = await j('POST', '/calls', { service: 'ambulance', bookingId: t1 }); ok('needs sign-in', r.s === 401, r.b)
r = await call(cust, 'ambulance', 'abc'); ok('bad booking id is refused', r.s === 422, r.b)
r = await j('GET', `/calls/${firstId}`, null, T(stranger.t)); ok('a stranger cannot read the call', r.s === 404, r.b)

const open = await trip(2, { driver: null, driverSnapshot: undefined, status: 'searching' })
r = await call(cust, 'ambulance', open); ok('no driver yet', r.s === 409 && r.b.code === 'NO_COUNTERPARTY', r.b)
const done = await trip(3, { status: 'completed' })
r = await call(cust, 'ambulance', done); ok('a finished trip cannot be called about', r.s === 409 && r.b.code === 'JOB_CLOSED', r.b)

const del = String((await MedicineDelivery.collection.insertOne({ code: `LL-D-T${n}`, order: new mongoose.Types.ObjectId(), customer: new mongoose.Types.ObjectId(cust.id), vendor: new mongoose.Types.ObjectId(), rider: new mongoose.Types.ObjectId(rider.id), riderSnapshot: { name: 'Test Rider' }, status: 'picked_up', createdAt: new Date() })).insertedId)
r = await call(cust, 'medicine', del); ok('customer calls the medicine rider', r.s === 201 && r.b.data.calleeName === 'Test Rider', r.b)
r = await call(rider, 'medicine', del); ok('medicine rider calls the customer', r.s === 201 && r.b.data.calleeRole === 'customer', r.b)
const nur = String((await NursingBooking.collection.insertOne({ code: `LL-N-T${n}`, customer: new mongoose.Types.ObjectId(cust.id), caretaker: new mongoose.Types.ObjectId(nurse.id), caretakerSnapshot: { name: 'Test Nurse' }, status: 'accepted', createdAt: new Date() })).insertedId)
r = await call(nurse, 'nursing', nur); ok('caretaker calls the family', r.s === 201 && r.b.data.calleeRole === 'customer', r.b)

const { default: MedicineOrder } = await import('../../src/models/bookings/MedicineOrder.js')
const shop = await signIn('9700000001', 'partner')
const order = (k, status) => MedicineOrder.collection.insertOne({ code: `LL-M-T${n}${k}`, customer: new mongoose.Types.ObjectId(cust.id), vendor: new mongoose.Types.ObjectId(shop.id), vendorSnapshot: { name: 'Test Pharmacy' }, status, createdAt: new Date() }).then((x) => String(x.insertedId))
const packing = await order(1, 'packing')
r = await call(shop, 'medicine_order', packing); ok('pharmacy calls the customer', r.s === 201 && r.b.data.calleeRole === 'customer', r.b)
r = await call(shop, 'medicine_order', await order(2, 'new')); ok('not before it accepts the order', r.s === 409 && r.b.code === 'JOB_CLOSED', r.b)
await MedicineDelivery.collection.insertOne({ code: `LL-D-U${n}`, order: new mongoose.Types.ObjectId(packing), customer: new mongoose.Types.ObjectId(cust.id), vendor: new mongoose.Types.ObjectId(shop.id), rider: new mongoose.Types.ObjectId(rider.id), riderSnapshot: { name: 'Test Rider' }, pickup: { name: 'Test Pharmacy' }, status: 'assigned', createdAt: new Date() })
r = await call(shop, 'medicine_pickup', packing); ok('pharmacy calls the rider coming to collect', r.s === 201 && r.b.data.calleeName === 'Test Rider', r.b)
r = await call(cust, 'medicine_pickup', packing); ok('the customer is not part of that call', r.s === 404, r.b)

// ---------- admin
r = await A('GET', `/calls?booking=${t1}`); ok('admin sees both calls on the trip', r.s === 200 && r.b.data.length === 2 && !/98(00|66)\d{6}/.test(r.text), r.b)
r = await A('PATCH', '/settings', { values: { 'calls.perJobLimit': 2 } }); ok('limit set', r.s === 200, r.b)
await call(cust, 'ambulance', t1)
r = await call(cust, 'ambulance', t1); ok('per-booking limit holds', r.s === 429 && r.b.code === 'CALL_LIMIT', r.b)
r = await call(driver, 'ambulance', t1); ok('the limit is each person’s own', r.s === 201, r.b)
await A('PATCH', '/settings', { values: { 'calls.enabled': false } })
r = await call(driver, 'ambulance', t1); ok('admin can switch calling off', r.s === 503 && r.b.code === 'CALLS_OFF', r.b)
await A('PATCH', '/settings', { values: { 'calls.enabled': true, 'calls.perJobLimit': 10 } })

// ---------- Twilio, with Twilio itself faked in this process; callbacks go to the real server
const realFetch = globalThis.fetch
let sent = [], refuse = false
globalThis.fetch = async (url, o) => {
  if (!String(url).startsWith('https://api.twilio.com/')) return realFetch(url, o)
  sent.push({ url: String(url), body: new URLSearchParams(o.body.toString()) })
  return refuse
    ? new Response(JSON.stringify({ message: 'Number not allowed' }), { status: 400 })
    : new Response(JSON.stringify({ sid: 'CA' + sent.length, status: 'queued' }), { status: 201 })
}
const hook = async (session, leg, params, { tamper } = {}) => {
  const path = `/api/v1/public/webhooks/twilio-voice?session=${session}&leg=${leg}`
  const data = Object.keys(params).sort().reduce((s, k) => s + k + params[k], process.env.PUBLIC_API_URL + path)
  const sig = createHmac('sha1', process.env.TWILIO_AUTH_TOKEN).update(data).digest('base64')
  return (await realFetch(ORIGIN + path, { method: 'POST', headers: { 'X-Twilio-Signature': sig }, body: new URLSearchParams(tamper ? { ...params, ...tamper } : params) })).status
}
const state = async (id) => CallSession.findById(id).lean()
const ring = (bookingId) => startCall({ callerId: cust.id, callerRole: 'customer', service: 'ambulance', bookingId })

const t2 = await trip(4)
let c = await ring(t2); const id = String(c._id)
const { body } = sent[0]
ok('the caller is rung first, from the Lifeline number', body.get('To') === '+919866666601' && body.get('From') === '+15550001111', body.toString())
ok('then the driver is dialled, also from the Lifeline number', body.get('Twiml').includes('callerId="+15550001111"') && body.get('Twiml').includes('>+919800000001</Number>'), body.get('Twiml'))
ok('callback address is escaped inside the XML', body.get('Twiml').includes(`session=${id}&amp;leg=callee`), body.get('Twiml'))
ok('asks for each progress event', body.getAll('StatusCallbackEvent').join() === 'ringing,answered,completed', body.toString())
ok('the app gets no number', !/\+9198/.test(JSON.stringify(callOut(c))), callOut(c))
ok('tapping call again returns the same call', String((await ring(t2))._id) === id && sent.length === 1, sent.length)
r = await call(driver, 'ambulance', t2); ok('the driver is told they are being called', r.s === 409 && r.b.code === 'CALL_IN_PROGRESS', r.b)

ok('unsigned callback refused', (await hook(id, 'caller', { CallStatus: 'completed' }, { tamper: { CallStatus: 'busy' } })) === 403)
ok('and changed nothing', (await state(id)).status === 'queued')
ok('signed callback accepted', (await hook(id, 'caller', { CallStatus: 'ringing' })) === 204)
ok('caller’s phone ringing', (await state(id)).status === 'ringing')
await hook(id, 'caller', { CallStatus: 'in-progress' }); ok('caller picked up → connecting', (await state(id)).status === 'connecting')
await hook(id, 'callee', { CallStatus: 'in-progress' }); ok('driver picked up → on the line', (await state(id)).status === 'in_progress' && (await state(id)).answeredAt)
await hook(id, 'caller', { CallStatus: 'ringing' }); ok('a late callback cannot move it back', (await state(id)).status === 'in_progress')
await hook(id, 'caller', { CallStatus: 'completed', CallDuration: '50' }); await hook(id, 'callee', { CallStatus: 'completed', CallDuration: '42' })
let s = await state(id); ok('ended, with the time they actually spoke', s.status === 'completed' && s.durationSec === 42, s)

c = await ring(t2); await hook(c._id, 'caller', { CallStatus: 'in-progress' }); await hook(c._id, 'callee', { CallStatus: 'no-answer' }); await hook(c._id, 'caller', { CallStatus: 'completed', CallDuration: '31' })
ok('unanswered stays unanswered', (await state(c._id)).status === 'no_answer', await state(c._id))
c = await ring(t2); sent = []
c = await endCall(String(c._id), cust.id, 'customer')
ok('hanging up in the app ends it at Twilio', c.status === 'cancelled' && sent[0]?.url.includes('/Calls/CA') && sent[0].body.get('Status') === 'completed', { c, sent })
refuse = true
const err = await ring(t2).catch((e) => e)
ok('a refused call is reported, without Twilio’s reason', err.code === 'CALL_FAILED' && !/Number/.test(err.message), err.message)
r = await A('GET', `/calls?booking=${t2}`); ok('admin sees why it failed', r.b.data?.[0]?.status === 'failed' && r.b.data[0].failureReason === 'Number not allowed', r.b.data?.[0])

await mongoose.disconnect()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0)
