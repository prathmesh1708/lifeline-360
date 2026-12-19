/**
 * Browser check: in-app calling as the customer, ambulance driver and medicine
 * rider see it, with every stage of a call walked through by signed callbacks
 * the way Twilio sends them.
 *
 *   # 1. the API on 5097, scratch database, Twilio faked by the preload
 *   cd backend && export NODE_ENV=test MONGODB_URI=mongodb://127.0.0.1:27017/ll_call_check PORT=5097 \
 *     OTP_DEV_CODE=123456 OTP_RESEND_AFTER_SECONDS=0 SMS_PROVIDER=console PAYMENT_PROVIDER=mock \
 *     PUSH_PROVIDER=none CLIENT_URL=http://localhost:5197 CALL_PROVIDER=twilio TWILIO_ACCOUNT_SID=ACfake \
 *     TWILIO_AUTH_TOKEN=fake_token TWILIO_VOICE_FROM=+15550001111 PUBLIC_API_URL=http://localhost:5097
 *   node src/scripts/seed.js && node tests/api/drivers.setup.mjs && node tests/api/delivery-riders.setup.mjs
 *   node --import ../frontend/scripts/browser-check/fake-twilio.mjs src/server.js
 *   # 2. the site
 *   cd frontend && VITE_API_PROXY_TARGET=http://localhost:5097 npx vite --port 5197 --bypass-lock
 *   # 3. this check, with the same MONGODB_URI (it writes one medicine delivery)
 *   cd frontend && MONGODB_URI=... node scripts/browser-check/call-screens.mjs
 */
import { createHmac } from 'node:crypto'
import { createRequire } from 'node:module'
import { launch } from './cdp.mjs'

const mongoose = createRequire(new URL('../../../backend/package.json', import.meta.url))('mongoose')
const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const uri = process.env.MONGODB_URI || ''
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)/.test(uri)) throw new Error('Set MONGODB_URI to the local scratch database')
const CUSTOMER = '9811100022'
const AT = { lat: 28.6325, lng: 77.2177 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(detail).replace(/\n/g, ' | ').slice(0, 500)}`)
  if (!pass) failures++
}
const api = async (method, path, body, token) => {
  const r = await fetch(`${ORIGIN}/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  return { s: r.status, b: await r.json().catch(() => ({})) }
}
const signIn = async (phone, app, role) => {
  await api('POST', '/auth/otp/send', { phone: `+91${phone}`, app, role })
  const r = await api('POST', '/auth/otp/verify', { phone: `+91${phone}`, app, role, code: '123456' })
  if (!r.b.data?.accessToken) throw new Error(`${app} sign-in: ${JSON.stringify(r.b)}`)
  return r.b.data
}
/** What Twilio would post as one leg of the call moves on. */
const twilio = async (session, leg, CallStatus, extra = {}) => {
  const path = `/api/v1/public/webhooks/twilio-voice?session=${session}&leg=${leg}`
  const params = { CallStatus, ...extra }
  const data = Object.keys(params).sort().reduce((s, k) => s + k + params[k], ORIGIN + path)
  const sig = createHmac('sha1', process.env.TWILIO_AUTH_TOKEN || 'fake_token').update(data).digest('base64')
  const r = await fetch(ORIGIN + path, { method: 'POST', headers: { 'X-Twilio-Signature': sig }, body: new URLSearchParams(params) })
  if (r.status !== 204) throw new Error(`callback answered ${r.status}`)
}

await mongoose.connect(uri)
const db = mongoose.connection.db
const lastCall = async () => (await db.collection('call_sessions').find().sort({ _id: -1 }).limit(1).toArray())[0]
const cust = await signIn(CUSTOMER, 'user')
await api('PATCH', '/auth/me', { name: 'Meera Shah' }, cust.accessToken)
const driver = await signIn('9800000001', 'driver', 'driver')
const rider = await signIn('9805000001', 'driver', 'medicine_delivery')
const custId = (await db.collection('user_logins').findOne({ phone: `+91${CUSTOMER}` }))._id
const riderId = (await db.collection('medicine_delivery_logins').findOne({ phone: '+919805000001' }))._id

await api('POST', '/driver/status', { online: true }, driver.accessToken)
await api('POST', '/driver/location', AT, driver.accessToken)
const trip = (await api('POST', '/app/ambulance/bookings', { ambulanceType: 'als', hospital: 'kalindi-care', pickup: { address: 'Block A, Connaught Place', location: AT }, patient: { name: 'Meera Shah' } }, cust.accessToken)).b.data
let accepted
for (let i = 0; i < 30 && !accepted; i++) {
  await sleep(300)
  const r = await api('POST', `/driver/offers/${trip.id}/accept`, undefined, driver.accessToken)
  if (r.s === 200) accepted = r.b.data
}
ok('driver has the trip', accepted?.status === 'accepted', JSON.stringify(accepted))
const now = new Date(), tag = String(Date.now()).slice(-5), orderId = new mongoose.Types.ObjectId()
const base = { customer: custId, vendor: new mongoose.Types.ObjectId(), createdAt: now, updatedAt: now }
await db.collection('medicineorders').insertOne({ _id: orderId, code: `LL-M-${tag}`, status: 'picked_up', items: [], address: { line: '12 Barakhamba Road' }, ...base })
await db.collection('medicine_deliveries').insertOne({ code: `LL-D-${tag}`, order: orderId, rider: riderId, riderSnapshot: { name: 'Ravi Near' }, status: 'picked_up', pickup: { name: 'CP Pharmacy', location: AT }, drop: { line: '12 Barakhamba Road', location: AT }, collectAmount: 0, deliveryFee: 30, ...base })

const b = await launch(9338)
const sess = ({ accessToken, refreshToken }) => JSON.stringify({ accessToken, refreshToken })
const store = (role, phone) => JSON.stringify({ session: { isLoggedIn: true, role, phone } })
await b.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    const put = (k, v) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v) };
    put('ll.user.session.v1', ${JSON.stringify(sess(cust))});
    put('lifeline360.user.v1', ${JSON.stringify(JSON.stringify({ onboarded: true, user: { phone: CUSTOMER, name: 'Meera Shah', gender: 'Female', dob: '1980-01-01', bloodGroup: 'O+', email: '' } }))});
    put('driver/driver/ll.driver.session.v1', ${JSON.stringify(sess(driver))});
    put('driver/driver/@lifeline360_driver_store_v2', ${JSON.stringify(store('driver', '9800000001'))});
    put('driver/medicine_delivery/ll.driver.session.v1', ${JSON.stringify(sess(rider))});
    put('driver/medicine_delivery/@lifeline360_driver_store_v2', ${JSON.stringify(store('medicine_delivery', '9805000001'))});
    window.__errs = [];
    addEventListener('error', (e) => window.__errs.push(e.message));
    addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason?.stack || e.reason)));
  `,
})
const text = () => b.evaluate('document.body.innerText')
const waitFor = async (re, label, ms = 15000) => {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(200)) {
    const t = await text()
    if (re.test(t)) return t
  }
  throw new Error(`timed out waiting for ${label}; page said: ${(await text()).slice(0, 900)}`)
}
const tap = async (re, label) => {
  const r = await b.evaluate(`(() => {
    const el = [...document.querySelectorAll('button,[role=button],a,div[tabindex]')].reverse().find((e) => ${re}.test((e.getAttribute('aria-label') || e.innerText || '').trim()));
    if (!el) return 'not found'; el.click(); return 'ok' })()`)
  if (r !== 'ok') throw new Error(`no "${label}" control; page said: ${(await text()).slice(0, 900)}`)
}
const shown = async (re, name) => ok(name, await waitFor(re, name, 8000).then(() => true, (e) => console.log('   ' + e.message.slice(0, 500))))
const noErrors = async (who) => { const e = await b.evaluate('window.__errs'); ok(`no page errors (${who})`, e.length === 0, JSON.stringify(e)) }

try {
  // ---- customer, ambulance: every stage
  await b.goto(`${B}/app`)
  await waitFor(/Our services/i, 'home', 25000)
  const home = await text()
  ok('a new customer has no made-up bookings', !/LL-M-20417|Ravi Kumar/.test(home), home.slice(0, 400))
  await tap('/^Bookings/', 'Bookings tab')
  await waitFor(new RegExp(trip.code), 'the trip in Bookings')
  ok('only their real booking is listed', !/Dr\. Arjun Mehta|Elderly care/.test(await text()))
  await b.evaluate(`[...document.querySelectorAll('*')].filter((e) => e.innerText?.includes(${JSON.stringify(trip.code)})).pop().click()`)
  await waitFor(/Share trip/, 'trip tracking')
  await tap('/^Call$/', 'Call')
  await shown(/Your phone is about to ring/, 'customer is told their own phone will ring')
  ok('no pretend mute or speaker button', !/\bMute\b|Speaker/.test(await text()))
  const id = String((await lastCall())._id)
  await twilio(id, 'caller', 'in-progress'); await shown(/Ringing /, 'then that the driver is being rung')
  await twilio(id, 'callee', 'in-progress'); await shown(/On the line · 00:0\d/, 'then on the line, with a running clock')
  await twilio(id, 'callee', 'completed', { CallDuration: '65' }); await shown(/Call ended · 01:05/, 'then ended, with the real length')
  await tap('/^Call again$/', 'Call again'); await shown(/Your phone is about to ring/, 'call again works')
  await tap('/^End call$/', 'End call'); await sleep(1000)
  ok('End call really ends it', (await lastCall()).status === 'cancelled', (await lastCall()).status)
  await noErrors('customer')

  // ---- ambulance driver
  await b.goto(`${B}/driver/ambulance`)
  await waitFor(/RESUME/, 'driver home', 20000); await tap('/RESUME/', 'resume trip')
  await waitFor(/HOSPITAL|PICKUP/i, 'trip screen'); await sleep(800)
  await b.evaluate(`document.querySelector('svg.lucide-phone-call').closest('button,[role=button],div[tabindex]').click()`)
  await shown(/Your phone is about to ring/, 'ambulance driver can call the patient')
  let c = await lastCall(); ok('as the driver, to the customer', c.callerRole === 'driver' && c.calleeRole === 'customer', JSON.stringify(c))
  await twilio(String(c._id), 'callee', 'no-answer'); await shown(/No answer/, 'and is told when nobody answers')
  await noErrors('driver')

  // ---- medicine rider
  await b.goto(`${B}/driver/rider`)
  await waitFor(new RegExp(`LL-[MD]-${tag}`), 'rider home', 20000); await sleep(800)
  await b.evaluate(`(() => { const all = [...document.querySelectorAll('button,[role=button],div[tabindex]')].filter((e) => /LL-[MD]-${tag}/.test(e.innerText)); all.pop()?.click() })()`)
  await waitFor(/Call Customer/, 'delivery screen'); await tap('/^Call Customer$/', 'Call Customer')
  await shown(/Your phone is about to ring/, 'medicine rider can call the customer')
  c = await lastCall(); ok('as the rider, about the delivery', c.callerRole === 'medicine_delivery' && c.service === 'medicine', JSON.stringify(c))
  ok('and never sees the number', !(await text()).includes(CUSTOMER))
  await noErrors('rider')
} catch (e) {
  console.error('ERROR ' + e.message)
  failures++
} finally {
  b.close()
  await mongoose.disconnect()
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED')
process.exit(failures ? 1 : 0)
