/**
 * Browser check: the nursing, pharmacy, laboratory and membership flows, tapped
 * through as the customer and the partner, then looked up by the admin.
 * Start the API (5097) and site (5197) as in call-screens.mjs, plus
 *   node tests/api/{caretakers,vendors,plans}.setup.mjs
 *   API_ORIGIN=http://localhost:5097 node tests/api/p12-lab-panel.test.mjs   (registers the lab)
 * then:  FLOW=nursing|pharmacy|lab|membership|sync node scripts/browser-check/service-flows.mjs
 */
import { writeFileSync } from 'node:fs'
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const FLOW = process.env.FLOW || 'nursing'
const CUSTOMER = { nursing: '9811100041', pharmacy: '9811100042', lab: '9811100043', membership: '9811100044', sync: '9811100045' }[FLOW]
const AT = { lat: 28.6315, lng: 77.2167 }
const ADDR = { line: '12 Barakhamba Road, Connaught Place', area: 'CP', city: 'New Delhi', pincode: '110001', location: AT }
const PATIENT = { name: 'Kamla Devi', age: 78, gender: 'Female', relation: 'Mother', condition: 'Recovery' }
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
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
const cust = await signIn(CUSTOMER, 'user')
await api('PATCH', '/auth/me', { name: 'Meera Shah' }, cust.accessToken)
const partnerPhone = { nursing: '9600000001', pharmacy: '9700000001', lab: '9722200001' }[FLOW]
const partnerRole = { nursing: 'caretaker', pharmacy: 'vendor' }[FLOW]
const partner = partnerPhone && (await signIn(partnerPhone, FLOW === 'lab' ? 'lab' : 'partner', partnerRole))
const own = async (path) => (await api('GET', path, undefined, cust.accessToken)).b.data

const b = await launch({ nursing: 9341, pharmacy: 9342, lab: 9343, membership: 9344, sync: 9345 }[FLOW])
const sess = ({ accessToken, refreshToken }) => JSON.stringify({ accessToken, refreshToken })
await b.send('Emulation.setGeolocationOverride', { latitude: AT.lat, longitude: AT.lng, accuracy: 10 })
await b.send('Browser.grantPermissions', { permissions: ['geolocation'] }).catch(() => {})
await b.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    const put = (k, v) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v) };
    put('ll.user.session.v1', ${JSON.stringify(sess(cust))});
    put('lifeline360.user.v1', ${JSON.stringify(JSON.stringify({ onboarded: true, user: { phone: CUSTOMER, name: 'Meera Shah', gender: 'Female', dob: '1980-01-01', bloodGroup: 'O+', email: '' } }))});
    ${partner ? (FLOW === 'lab' ? `put('ll.lab.session.v1', ${JSON.stringify(sess(partner))});` : `put('partner/${partnerRole}/ll.partner.session.v1', ${JSON.stringify(sess(partner))}); put('partner/${partnerRole}/@lifeline360_partner_store_v2', ${JSON.stringify(JSON.stringify({ session: { isLoggedIn: true, role: partnerRole, phone: partnerPhone } }))});`) : ''}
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

const tapText = (s) => b.evaluate(`[...document.querySelectorAll('*')].filter((e) => e.offsetParent && e.innerText?.includes(${JSON.stringify(s)})).pop()?.click()`)
const openBooking = async (code) => {
  await b.goto(`${B}/app`); await waitFor(/Our services/i, 'home', 25000)
  await tap('/^Bookings/', 'Bookings tab'); await waitFor(new RegExp(code), 'the booking in the list'); await tapText(code)
}
const payTest = async () => { await waitFor(/test mode/i, 'the payment popup'); await sleep(300); await tap('/Pay \\(test\\)/', 'test payment') }
/** Types into visible inputs in order (undefined leaves one alone). */
const type = (values) => b.evaluate(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) };
  const i = [...document.querySelectorAll('input:not([type=file])')].filter((e) => e.offsetParent); ${JSON.stringify(values)}.forEach((v, n) => v != null && i[n] && set(i[n], v)) })()`)
const admin = async (tab, code) => {
  await b.goto(`${B}/admin/login`); await sleep(1500)
  if (!/Welcome,/i.test(await text())) { await type([process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD]); await tap('/^(Sign|Log) in/i', 'admin sign in'); await waitFor(/Welcome,/i, 'admin') }
  await b.goto(`${B}/admin/${tab.split('?')[0]}`); const name = tab.split('service=')[1]
  if (name) { await waitFor(/Every booking across services/, 'admin bookings'); await sleep(500); await tap(`/^${name}/i`, name + ' tab') }
  await shown(new RegExp(code), `admin sees ${code}`)
}

const flows = {
  async nursing() {
    const start = new Date(Date.now() + 2 * 3600000) // travel can start up to 3 hours before
    const people = await own('/app/nursing/caretakers?service=n1')
    const c1 = people.find((p) => p.name === 'C1 Near All')
    const bk = (await api('POST', '/app/nursing/bookings', { service: 'n1', package: 'p1', patient: PATIENT, address: ADDR, startAt: start.toISOString(), caretakerId: c1.id, paymentMethod: 'online' }, cust.accessToken)).b.data
    await b.goto(`${B}/partner/nursing`); await waitFor(/Bookings/, 'caretaker home', 25000)
    await shown(/View request|Kamla|New request/i, 'the caretaker is shown the request'); await shot('nurse-request')
    await tap('/^View request$/', 'View request'); await waitFor(/Accept booking/, 'request'); await tap('/^Accept booking$/', 'Accept')
    await shown(/Start travel/, 'and accepts it')
    const seen = await own(`/app/nursing/bookings/${bk.id}`); ok('the server agrees', seen.status === 'accepted', seen.status)
    await noErrors('caretaker')
    await openBooking(bk.code)
    await shown(/C1 Near All/, 'the family sees who is coming'); await shown(new RegExp(seen.completionOtp), 'and the completion code'); await shot('nurse-customer')
    await tap('/^Call$/', 'Call'); await shown(/Your phone is about to ring/, 'the family can call the caretaker'); await tap('/^End call$/', 'End call')
    await noErrors('family')
    await b.goto(`${B}/partner/nursing`); await waitFor(/Start travel/, 'caretaker home', 25000); await tap('/^Start travel$/', 'Start travel')
    await waitFor(/arrived/, 'travelling').catch(async () => { await tap('/^Details$/', 'Details'); await waitFor(/arrived/, 'travelling') })
    await tap('/arrived$/', 'I have arrived'); await waitFor(/Check in & start/, 'check-in'); await sleep(1500); await tap('/^Check in & start$/', 'Check in')
    await shown(/End service/, 'checks in at the address'); await shot('nurse-shift')
    ok('service is under way', (await own(`/app/nursing/bookings/${bk.id}`)).status === 'in_progress')
    await api('POST', `/partner/caretaker/bookings/${bk.id}/complete`, { otp: seen.completionOtp }, partner.accessToken)
    await noErrors('caretaker on shift')
    await openBooking(bk.code); await waitFor(/^Pay ₹/m, 'pay button'); await tap('/^Pay ₹/', 'Pay'); await payTest(); await sleep(1500)
    ok('the family pays online', (await own(`/app/nursing/bookings/${bk.id}`)).payment?.status === 'paid'); await shown(/Submit rating/, 'and can rate')
    await admin('bookings?service=nursing', bk.code)
  },
  async pharmacy() {
    const order = (await api('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 2 }, { medicine: 'm2', qty: 1 }], address: ADDR, paymentMethod: 'cod' }, cust.accessToken)).b.data
    await b.goto(`${B}/partner/pharmacy`)
    await shown(/View & accept/, 'the pharmacy is shown the order'); await shot('pharmacy-new')
    await tap('/^View & accept$/', 'View & accept'); await waitFor(/Accept order/, 'order'); await tap('/^Accept order$/', 'Accept')
    await shown(/\d+ of \d+ pack/, 'and accepts it'); await shot('pharmacy-accepted')
    const st = (await own(`/app/medicine/orders/${order.id}`)).status; ok('the server agrees', ['accepted', 'packing', 'preparing', 'confirmed'].includes(st), st)
    await noErrors('pharmacy')
    await openBooking(order.code); await shown(/V1 Near Full|Pharmacy accepted/, 'the customer sees the pharmacy took it'); await shot('pharmacy-customer'); await noErrors('customer')
    await admin('bookings?service=medicine', order.code)
  },
  async lab() {
    const test = (await api('GET', '/lab/tests', undefined, partner.accessToken)).b.data.find((t) => t.active)
    const bk = (await api('POST', '/app/lab/bookings', { items: [test.code], slotDate: day(4), slot: 's3', patient: PATIENT, address: ADDR, paymentMethod: 'online' }, cust.accessToken)).b
    ok('lab booked', !!bk.data?.code, JSON.stringify(bk)); const { id, code } = bk.data
    await b.goto(`${B}/lab/bookings`); await shown(new RegExp(code), 'the lab sees the booking')
    await b.goto(`${B}/lab/bookings/${id}`); await shown(/Kamla Devi/, 'and opens it'); await shot('lab-booking'); await noErrors('lab')
    const col = (await api('GET', '/lab/collectors', undefined, partner.accessToken)).b.data?.[0]
    let r = await api('POST', `/lab/bookings/${id}/assign`, { collectorId: col?.id }, partner.accessToken); ok('a collector is assigned', r.s === 200, JSON.stringify(r.b))
    await openBooking(code); await shown(new RegExp(col?.name || 'x'), 'the customer sees who collects the sample'); await shot('lab-customer')
    for (const step of ['collected', 'processing']) await api('POST', `/lab/bookings/${id}/${step}`, {}, partner.accessToken)
    const fd = new FormData(); fd.append('file', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'r.png')
    const up = await fetch(`${ORIGIN}/api/v1/lab/bookings/${id}/report`, { method: 'POST', headers: { Authorization: `Bearer ${partner.accessToken}` }, body: fd }); ok('the lab uploads the report', up.ok, await up.text())
    await openBooking(code); await shown(/Open report/, 'the customer can open the report')
    await tap('/^Pay ₹/', 'Pay'); await payTest(); await sleep(1500); ok('and pays online', (await own(`/app/lab/bookings/${id}`)).payment?.status === 'paid'); await noErrors('customer')
    await admin('bookings?service=lab', code)
  },
  async sync() {
    // Booked on another phone: this browser has never seen them, so only the server can list them.
    const doctor = (await api('GET', '/public/catalog/doctors')).b.data?.find?.((d) => d) || { code: 'd1' }, did = doctor.code || doctor.id
    const slots = (await own(`/app/doctors/${did}/slots?date=${day(2)}`)) || (await own(`/app/doctors/${did}/slots?date=${day(3)}`))
    const time = slots?.groups.flatMap((g) => g.slots).find((s) => !s.taken)?.time
    const a = await api('POST', '/app/doctor/appointments', { doctor: did, mode: 'clinic', date: day(2), time, patient: PATIENT, paymentMethod: 'cash' }, cust.accessToken); ok('doctor booked', a.s === 201, JSON.stringify(a.b))
    const banks = (await api('GET', '/public/catalog/blood-banks')).b.data
    const bank = banks?.find((x) => x.groups?.length)
    const bl = await api('POST', '/app/blood/requests', { bank: bank?.code || bank?.id, group: 'O+', component: 'Whole blood', units: 1, urgency: 'Urgent', patient: 'Kamla Devi', hospital: 'City Hospital', hasPrescription: true, contactPhone: CUSTOMER }, cust.accessToken); ok('blood requested', bl.s === 201, JSON.stringify(bl.b))
    await b.goto(`${B}/app`); await waitFor(/Our services/i, 'home', 25000); await tap('/^Bookings/', 'Bookings tab')
    await shown(new RegExp(a.b.data.doctor.name.replace(/[.]/g, '\\.')), 'a doctor visit booked elsewhere is listed'); await shown(/O\+ · 1 unit/, 'and the blood request'); await shot('bookings')
    await api('POST', `/app/blood/requests/${bl.b.data.id}/cancel`, {}, cust.accessToken)
    await tapText('O+ · 1 unit'); await shown(/Cancelled/i, 'it opens with its latest status'); await noErrors('customer')
  },
  async membership() {
    await b.goto(`${B}/app`); await waitFor(/Our services/i, 'home', 25000); await sleep(800)
    await tap('/membership|member/i', 'membership'); await waitFor(/See plans|plan/i, 'membership screen'); await sleep(800); await shot('member-home')
    if (/See plans/.test(await text())) { await tap('/^See plans$/', 'See plans') }
    await shown(/₹199/, 'plans show the admin price'); ok('family size is what the admin set', /You and up to 4 family members/.test(await text())); ok('"Priority healthcare" is gone', !/Priority healthcare/i.test(await text())); await sleep(600); await shot('member-plans')
    const label = await b.evaluate(`[...document.querySelectorAll('button,[role=button],div[tabindex]')].filter((e) => e.offsetParent).map((e) => e.innerText.trim()).filter((t) => /₹|pay|join|continue|buy/i.test(t) && t.length < 60).pop()`)
    console.log('   tapping: ' + label); await b.evaluate(`[...document.querySelectorAll('button,[role=button],div[tabindex]')].filter((e) => e.offsetParent && e.innerText.trim() === ${JSON.stringify(label)}).pop().click()`)
    await payTest(); await sleep(2500); await shot('member-after')
    const m = await own('/app/membership'); ok('paying makes the membership active', m.active?.status === 'active', JSON.stringify(m))
    const p = (await api('POST', '/app/lab/price', { items: ['l2'] }, cust.accessToken)).b.data; ok('the lab discount applies at once', p?.totals.memberDiscount > 0, JSON.stringify(p))
    await noErrors('member'); if (m.active) await admin('membership', m.active.memberId)
  },
}

try {
  await flows[FLOW]()
} catch (e) {
  console.error('ERROR ' + e.message)
  failures++
  await shot('error-' + FLOW).catch(() => {})
} finally {
  b.close()
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED')
process.exit(failures ? 1 : 0)
