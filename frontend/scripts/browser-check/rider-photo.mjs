/**
 * Browser check: a medicine rider adds their photo while creating the account,
 * and the customer sees it on the order while the rider is on the way.
 * Start the API (5097) and site (5197) as described in call-screens.mjs, then:
 *   cd frontend && MONGODB_URI=... node scripts/browser-check/rider-photo.mjs
 */
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { launch } from './cdp.mjs'

const mongoose = createRequire(new URL('../../../backend/package.json', import.meta.url))('mongoose')
const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const uri = process.env.MONGODB_URI || ''
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)/.test(uri)) throw new Error('Set MONGODB_URI to the local scratch database')
const CUSTOMER = '9811100033'
const RIDER = '98' + String(Date.now()).slice(-8)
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
await mongoose.connect(uri)
const db = mongoose.connection.db
const cust = await signIn(CUSTOMER, 'user')
await api('PATCH', '/auth/me', { name: 'Meera Shah' }, cust.accessToken)
const rider = await signIn(RIDER, 'driver', 'medicine_delivery')

const b = await launch(9339)
const sess = ({ accessToken, refreshToken }) => JSON.stringify({ accessToken, refreshToken })
await b.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    const put = (k, v) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v) };
    put('ll.user.session.v1', ${JSON.stringify(sess(cust))});
    put('lifeline360.user.v1', ${JSON.stringify(JSON.stringify({ onboarded: true, user: { phone: CUSTOMER, name: 'Meera Shah', gender: 'Female', dob: '1980-01-01', bloodGroup: 'O+', email: '' } }))});
    put('driver/medicine_delivery/ll.driver.session.v1', ${JSON.stringify(sess(rider))});
    put('driver/medicine_delivery/@lifeline360_driver_store_v2', ${JSON.stringify(JSON.stringify({ session: { isLoggedIn: true, role: 'medicine_delivery', phone: RIDER } }))});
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

const shot = async (name) => { if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${name}.png`, Buffer.from((await b.send('Page.captureScreenshot')).data, 'base64')) }

try {
  // ---- the rider's sign-up form
  await b.goto(`${B}/driver/rider`)
  await waitFor(/Personal Details \(Step 1\/3\)/, 'rider sign-up step 1', 25000)
  await shown(/Add your photo/, 'the sign-up form asks for a photo')
  await tap('/^Continue to Bike Details$/', 'Continue')
  await shown(/Add your photo to continue/, 'it cannot be skipped')
  await tap('/^Add your photo$/', 'photo'); await waitFor(/without a helmet/, 'photo tips')
  await shot('picker')
  await tap('/Gallery/i', 'Gallery'); await sleep(400)
  await b.evaluate(`(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 400, height: 400 }), x = c.getContext('2d');
    x.fillStyle = '#f5b301'; x.fillRect(0, 0, 400, 400); x.fillStyle = '#7a4b2a'; x.beginPath(); x.arc(200, 200, 110, 0, 7); x.fill();
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'me.jpg', { type: 'image/jpeg' }));
    const input = document.querySelector('input[type=file]'); input.files = dt.files; input.dispatchEvent(new Event('change'));
  })()`)
  await shown(/Tap to change/, 'the chosen photo is previewed')
  await b.evaluate(`(() => {
    const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) };
    const i = [...document.querySelectorAll('input:not([type=file])')].filter((e) => e.offsetParent); ['Ravi Verma', '', '1995-04-02', 'Delhi', ''].forEach((v, n) => i[n] && set(i[n], v));
  })()`)
  await sleep(300); await shot('signup')
  await tap('/^Continue to Bike Details$/', 'Continue')
  await shown(/Step 2\/3/, 'and the form moves on to the bike')
  const login = await db.collection('medicine_delivery_logins').findOne({ phone: `+91${RIDER}` })
  const partner = await db.collection('partners').findOne({ user: login._id })
  const doc = await db.collection('kycdocuments').findOne({ partner: partner?._id, type: 'photo' })
  ok('the photo is saved, waiting for review', doc?.status === 'pending' && !!doc.file, JSON.stringify(doc))
  await noErrors('rider')

  // ---- the customer's order, with that rider on the way
  const custId = (await db.collection('user_logins').findOne({ phone: `+91${CUSTOMER}` }))._id
  const now = new Date(), tag = String(Date.now()).slice(-5), orderId = new mongoose.Types.ObjectId(), deliveryId = new mongoose.Types.ObjectId()
  const base = { customer: custId, vendor: new mongoose.Types.ObjectId(), createdAt: now, updatedAt: now }
  await db.collection('medicineorders').insertOne({ _id: orderId, code: `LL-M-${tag}`, status: 'picked_up', items: [], address: { line: '12 Barakhamba Road' }, delivery: deliveryId, ...base })
  await db.collection('medicine_deliveries').insertOne({ _id: deliveryId, code: `LL-D-${tag}`, order: orderId, rider: login._id, riderSnapshot: { name: 'Ravi Verma', vehicle: 'bike', plate: 'DL3SAB1234', photo: doc.file }, status: 'picked_up', pickup: { name: 'CP Pharmacy' }, drop: { line: '12 Barakhamba Road' }, collectAmount: 0, deliveryFee: 30, ...base })
  await b.goto(`${B}/app`)
  await waitFor(/Our services/i, 'home', 25000)
  await tap('/^Bookings/', 'Bookings tab'); await waitFor(new RegExp(`LL-M-${tag}`), 'the order')
  await b.evaluate(`[...document.querySelectorAll('*')].filter((e) => e.innerText?.includes('LL-M-${tag}')).pop().click()`)
  await shown(/Your delivery partner[\s\S]*Ravi Verma[\s\S]*Bike · DL3SAB1234/i, 'the customer sees who is coming, with bike and plate')
  await sleep(1000)
  const photo = `[...document.querySelectorAll('img')].find((i) => i.src.includes('/public/files/'))`
  const bg = `[...document.querySelectorAll('*')].find((e) => getComputedStyle(e).backgroundImage.includes('/public/files/'))`
  ok('and their photo loads', await b.evaluate(`(() => { const i = ${photo}; return i ? i.naturalWidth > 0 : !!(${bg}) })()`))
  await b.evaluate(`(${photo} || ${bg})?.scrollIntoView({ block: 'center' })`); await sleep(300); await shot('order')
  await tap('/^Call delivery partner$/i', 'Call'); await waitFor(/Your phone is about to ring|could not|unavailable|ended/i, 'call screen')
  await shot('call')
  await noErrors('customer')
} catch (e) {
  console.error('ERROR ' + e.message)
  failures++
} finally {
  b.close()
  await mongoose.disconnect()
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED')
process.exit(failures ? 1 : 0)
