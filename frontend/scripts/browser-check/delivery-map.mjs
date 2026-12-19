/**
 * Browser check: the customer's live map of a medicine delivery — the rider's
 * last position on opening, the line to the customer, and the rider moving.
 * Start the API (5097) and site (5197) as described in call-screens.mjs, then:
 *   cd frontend && MONGODB_URI=... SHOTS=<folder> node scripts/browser-check/delivery-map.mjs
 */
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { launch } from './cdp.mjs'

const mongoose = createRequire(new URL('../../../backend/package.json', import.meta.url))('mongoose')
const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const uri = process.env.MONGODB_URI || ''
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)/.test(uri)) throw new Error('Set MONGODB_URI to the local scratch database')
const CUSTOMER = '9811100044'
const RIDER = '9805000001' // approved by delivery-riders.setup.mjs
const HOME = { lat: 22.7196, lng: 75.8577 }, SHOP = { lat: 22.745, lng: 75.87 }, START = { lat: 22.7533, lng: 75.8937 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(detail).slice(0, 400)}`)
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
const move = (p) => api('POST', '/delivery/location', { ...p, heading: 0 }, rider.accessToken)

const custId = (await db.collection('user_logins').findOne({ phone: `+91${CUSTOMER}` }))._id
const riderId = (await db.collection('medicine_delivery_logins').findOne({ phone: `+91${RIDER}` }))._id
await api('POST', '/delivery/status', { online: true }, rider.accessToken)
const now = new Date(), tag = String(Date.now()).slice(-5), orderId = new mongoose.Types.ObjectId(), deliveryId = new mongoose.Types.ObjectId()
const base = { customer: custId, vendor: new mongoose.Types.ObjectId(), createdAt: now, updatedAt: now }
const address = { line: '12 MG Road', city: 'Indore', location: HOME }
await db.collection('medicineorders').insertOne({ _id: orderId, code: `LL-M-${tag}`, status: 'ready', items: [], address, delivery: deliveryId, ...base })
await db.collection('medicine_deliveries').insertOne({ _id: deliveryId, code: `LL-D-${tag}`, order: orderId, rider: riderId, riderSnapshot: { name: 'Ravi Verma', vehicle: 'bike', plate: 'MP09ST9999' }, status: 'assigned', pickup: { name: 'Palasia Pharmacy', location: SHOP }, drop: address, collectAmount: 0, deliveryFee: 30, ...base })
await db.collection('deliveryriderpresences').updateOne({ user: riderId }, { $set: { busyWith: deliveryId } })
await move(START)

const b = await launch(9341)
await b.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    const put = (k, v) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v) };
    put('ll.user.session.v1', ${JSON.stringify(JSON.stringify({ accessToken: cust.accessToken, refreshToken: cust.refreshToken }))});
    put('lifeline360.user.v1', ${JSON.stringify(JSON.stringify({ onboarded: true, user: { phone: CUSTOMER, name: 'Meera Shah', gender: 'Female', dob: '1980-01-01', bloodGroup: 'O+', email: '' } }))});
    window.__errs = [];
    addEventListener('error', (e) => window.__errs.push(e.message));
    addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason?.stack || e.reason)));
    // Keep hold of the lines drawn on the map.
    window.__lines = [];
    const t = setInterval(() => {
      const gm = window.google?.maps; if (!gm?.Polyline || gm.__spied) return; gm.__spied = true; clearInterval(t);
      const P = gm.Polyline; gm.Polyline = class extends P { constructor(o) { super(o); window.__lines.push(this) } };
    }, 1);
  `,
})
const text = () => b.evaluate('document.body.innerText')
const waitFor = async (re, label, ms = 15000) => {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(200)) if (re.test(await text())) return
  throw new Error(`timed out waiting for ${label}; page said: ${(await text()).slice(0, 900)}`)
}
const lines = () => b.evaluate('window.__lines.filter((l) => l.getMap()).map((l) => l.getPath().getArray().map((p) => p.toJSON()))')
const near = (p, q) => p && Math.abs(p.lat - q.lat) < 2e-4 && Math.abs(p.lng - q.lng) < 2e-4
const shot = async (name) => {
  await b.evaluate(`document.querySelector('[title="You"]')?.scrollIntoView({ block: 'center' })`); await sleep(1500)
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${name}.png`, Buffer.from((await b.send('Page.captureScreenshot')).data, 'base64'))
}
const goesHome = async (from, name) => {
  let l = []
  for (let i = 0; i < 40; i++, await sleep(200)) { l = await lines(); if (l.length && l.every((x) => near(x[0], from) && near(x.at(-1), HOME))) break }
  ok(name, l.length > 0 && l.every((x) => near(x[0], from) && near(x.at(-1), HOME)), JSON.stringify(l))
  return l
}

try {
  await b.goto(`${B}/app`)
  await waitFor(/Our services/i, 'home', 25000)
  await b.evaluate(`[...document.querySelectorAll('button,[role=button],a,div[tabindex]')].reverse().find((e) => /^Bookings/.test((e.getAttribute('aria-label') || e.innerText || '').trim())).click()`)
  await waitFor(new RegExp(`LL-M-${tag}`), 'the order')
  await b.evaluate(`[...document.querySelectorAll('*')].filter((e) => e.innerText?.includes('LL-M-${tag}')).pop().click()`)
  await waitFor(/They collect your medicines from the pharmacy/, 'the tracking text')
  await goesHome(START, 'before the rider moves, the line already runs from them to the customer')
  await sleep(1500) // pins attach just after the lines; the app's location question opens about now too
  await b.evaluate(`[...document.querySelectorAll('button,[role=button],div[tabindex]')].find((e) => e.innerText?.trim() === 'Not now')?.click()`)
  ok('by way of the pharmacy', await b.evaluate(`!!document.querySelector('[title="Pharmacy"]')`))
  await shot('map-1-to-pharmacy')

  await db.collection('medicine_deliveries').updateOne({ _id: deliveryId }, { $set: { status: 'picked_up' } })
  await db.collection('medicineorders').updateOne({ _id: orderId }, { $set: { status: 'picked_up' } })
  await move(SHOP)
  await waitFor(/Arriving in about \d+ min · [\d.]+ km away/, 'the arrival time')
  await goesHome(SHOP, 'after pickup the line runs from the rider straight to the customer')
  ok('and the pharmacy is gone', !(await b.evaluate(`!!document.querySelector('[title="Pharmacy"]')`)))
  await shot('map-2-picked-up')

  const pos = () => b.evaluate(`document.querySelector('[title="Delivery partner"]').style.top`)
  const next = { lat: 22.733, lng: 75.87 }
  const before = await pos(), seen = new Set()
  await move(next)
  for (let i = 0; i < 40; i++, await sleep(50)) seen.add(await pos())
  seen.delete(before)
  ok('a new position moves the rider smoothly, with no reload', seen.size > 4, [...seen].join(' '))
  await goesHome(next, 'and the part already driven leaves the line')
  await shot('map-3-moved')
  const errs = await b.evaluate('window.__errs')
  ok('no page errors', errs.length === 0, JSON.stringify(errs))
} catch (e) {
  console.error('ERROR ' + e.message)
  failures++
} finally {
  b.close()
  await api('POST', '/delivery/status', { online: false }, rider.accessToken)
  await mongoose.disconnect()
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED')
process.exit(failures ? 1 : 0)
