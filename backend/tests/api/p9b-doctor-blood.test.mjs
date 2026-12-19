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
const pad = (n) => String(n).padStart(2, '0')
/** Next date (from tomorrow) that is not a Sunday. */
const weekday = (from = 1) => { const d = new Date(); d.setDate(d.getDate() + from); while (d.getDay() === 0) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const sunday = () => { const d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() !== 0) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const PATIENT = { name: 'Asha Verma', age: 54, gender: 'Female', relation: 'Self', symptoms: 'Chest discomfort on stairs' }
await j('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })
const cust = await signIn('9855555801', 'user'), other = await signIn('9855555802', 'user')
const pay = async (tok, service, id) => { const s = (await j('POST', '/app/payments/start', { service, bookingId: id }, T(tok))).b.data; return j('POST', `/app/payments/${s?.paymentId}/confirm`, { providerPaymentId: 'mock_pay_' + Date.now(), signature: 'mock_success' }, T(tok)) }
const D = weekday(2)

// ---- DOCTOR
let r = await j('GET', `/app/doctors/d1/slots?date=${D}`, null, T(cust))
const all = r.b.data?.groups.flatMap((g) => g.slots) || []
ok('slots from default hours (10–13, 17–20 every 15 min = 24)', all.length === 24 && all[0].time === '10:00' && r.b.data.groups.length >= 2, r.b)
r = await j('GET', `/app/doctors/d1/slots?date=${sunday()}`, null, T(cust)); ok('no slots on a non-consulting day', r.b.data?.groups.length === 0, r.b)
r = await j('POST', '/app/doctor/appointments', { doctor: 'd1', mode: 'clinic', date: D, time: '10:07', patient: PATIENT }, T(cust)); ok('time not on the grid refused', r.s === 422 && r.b.fieldErrors?.time)
r = await j('POST', '/app/doctor/appointments', { doctor: 'd1', mode: 'video', date: D, time: '10:00', patient: PATIENT }, T(cust)); const A1 = r.b.data
ok('video consult booked (online only)', r.s === 201 && A1.code.startsWith('LL-D-') && A1.total === 800 && A1.paymentMethod === 'online', r.b)
ok('video link hidden until paid and near start', !A1.videoUrl && A1.videoOpensAt)
r = await j('POST', '/app/doctor/appointments', { doctor: 'd1', mode: 'clinic', date: D, time: '10:00', patient: PATIENT }, T(other)); ok('same slot can’t be booked twice', r.s === 422 && r.b.fieldErrors?.time, r.b)
const both = await Promise.all([1, 2].map((n) => j('POST', '/app/doctor/appointments', { doctor: 'd1', mode: 'clinic', date: D, time: '10:15', patient: PATIENT }, T(n === 1 ? cust : other))))
ok('race for one slot: exactly one wins', both.filter((x) => x.s === 201).length === 1, both.map((x) => x.s))
r = await j('GET', `/app/doctors/d1/slots?date=${D}`, null, T(cust)); ok('booked slots show as taken', r.b.data.groups[0].slots.filter((s) => s.taken).length === 2)
r = await pay(cust, 'doctor', A1.id); ok('consult paid', r.b.data?.status === 'paid', r.b)
r = await j('POST', `/app/doctor/appointments/${A1.id}/cancel`, { reason: 'Feeling better' }, T(cust)); ok('customer cancels (well before start)', r.b.data?.status === 'cancelled')
r = await j('POST', '/app/doctor/appointments', { doctor: 'd1', mode: 'clinic', date: D, time: '10:00', patient: PATIENT }, T(other)); ok('cancelled slot is free again', r.s === 201, r.b); const A2 = r.b.data
r = await A('POST', `/bookings/doctor/${A2.id}/cash`); ok('clinic fee paid at clinic (cash)', r.b.data?.payment?.method === 'cash')
r = await A('POST', `/bookings/doctor/${A2.id}/close`, { outcome: 'completed', notes: 'BP 140/90. Review in 2 weeks.' }); ok('admin closes as completed with notes', r.b.data?.status === 'completed', r.b)
r = await j('GET', `/app/doctor/appointments/${A2.id}`, null, T(other)); ok('patient sees doctor notes', r.b.data.doctorNotes.startsWith('BP 140/90'))
r = await A('GET', `/bookings/doctor?date=${D}`); ok('admin doctor list by date', r.b.data?.length === 3, r.b.data?.length)

// ---- BLOOD
r = await j('POST', '/app/blood/requests', { bank: 'b1', group: 'O+', component: 'Platelets', units: 2, urgency: 'Critical', patient: 'Mohan Lal', hospital: 'Kalindi Care', contactPhone: '9855555801' }, T(cust)); const B1 = r.b.data
ok('blood request raised', r.s === 201 && B1.code.startsWith('LL-B-') && B1.bank.name === 'Rotary Blood Centre', r.b)
r = await j('POST', '/app/blood/requests', { bank: 'b1', group: 'O+', component: 'Platelets', units: 2, patient: 'Mohan Lal', hospital: 'Kalindi Care', contactPhone: '123' }, T(cust)); ok('bad phone refused', r.s === 422 && r.b.fieldErrors?.contactPhone)
r = await j('POST', `/app/blood/requests/${B1.id}/collected`, null, T(cust)); ok('can’t collect before the bank accepts', r.s === 409)
r = await A('POST', `/bookings/blood/${B1.id}/respond`, { decision: 'accept', note: 'Reserved at counter 2', reserveHours: 4 }); ok('bank accepts → reserved', r.b.data?.status === 'accepted', r.b)
r = await A('GET', '/catalog/blood-banks?search=Rotary'); ok('stock reduced by 2', r.b.data?.[0]?.stock?.['O+'] === 32, r.b.data?.[0]?.stock)
r = await j('GET', `/app/blood/requests/${B1.id}`, null, T(cust)); ok('customer sees reservation + note', r.b.data.reservedUntil && r.b.data.bankNote === 'Reserved at counter 2')
r = await j('POST', `/app/blood/requests/${B1.id}/collected`, null, T(cust)); ok('customer marks collected', r.b.data?.status === 'collected')
r = await j('POST', '/app/blood/requests', { bank: 'b1', group: 'AB-', component: 'Whole blood', units: 1, patient: 'Mohan Lal', hospital: 'Kalindi Care', contactPhone: '9855555801' }, T(cust)); const B2 = r.b.data
r = await A('POST', `/bookings/blood/${B2.id}/respond`, { decision: 'accept' }); ok('accept refused when bank has no stock', r.s === 409 && r.b.code === 'NO_STOCK', r.b)
r = await A('POST', `/bookings/blood/${B2.id}/respond`, { decision: 'decline', note: 'No AB- today' }); ok('bank declines', r.b.data?.status === 'declined')
r = await j('POST', '/app/blood/requests', { bank: 'b1', group: 'A+', component: 'Whole blood', units: 3, patient: 'Mohan Lal', hospital: 'Kalindi Care', contactPhone: '9855555801' }, T(cust)); const B3 = r.b.data
await A('POST', `/bookings/blood/${B3.id}/respond`, { decision: 'accept' })
r = await j('POST', `/app/blood/requests/${B3.id}/cancel`, { reason: 'Arranged elsewhere' }, T(cust)); ok('cancel after reservation', r.b.data?.status === 'cancelled')
r = await A('GET', '/catalog/blood-banks?search=Rotary'); ok('reserved units returned to stock', r.b.data?.[0]?.stock?.['A+'] === 24, r.b.data?.[0]?.stock)
// ---- a customer is never sent the unit counts, only the answer
r = await j('GET', '/public/catalog/blood-banks')
let PB = r.b.data?.find((x) => x.id === 'b1')
ok('the customer listing carries no unit counts at all', PB && PB.stock === undefined, Object.keys(PB || {}).join(','))
ok('it says which groups the bank holds, without numbers', Array.isArray(PB?.groups) && PB.groups.includes('O+'), PB?.groups)
ok('a group the bank has none of is simply absent', !PB?.groups?.includes('AB-'), PB?.groups)
r = await j('GET', '/public/catalog/blood-banks?group=O%2B&units=2')
PB = r.b.data?.find((x) => x.id === 'b1')
ok('the server answers whether the request can be met', PB?.canSupply === true && PB.hasGroup === true, PB)
ok('and still sends no counts when asked about a group', PB?.stock === undefined, Object.keys(PB || {}).join(','))
r = await j('GET', '/public/catalog/blood-banks?group=AB-&units=1')
PB = r.b.data?.find((x) => x.id === 'b1')
ok('a group it does not hold comes back as unavailable', PB?.canSupply === false && PB.hasGroup === false, PB)
r = await j('GET', '/public/catalog/blood-banks?group=O%2B&units=9999')
PB = r.b.data?.find((x) => x.id === 'b1')
ok('too many units asked for is refused without revealing how many there are', PB?.canSupply === false && PB.hasGroup === true, PB)
r = await A('GET', '/catalog/blood-banks?search=Rotary')
ok('the admin panel still sees the real counts', typeof r.b.data?.[0]?.stock?.['O+'] === 'number', r.b.data?.[0]?.stock)

// ---- blood stays free: no payment is ever raised for a request
r = await j('POST', '/app/payments/start', { service: 'blood', bookingId: B1.id }, T(cust))
ok('blood is a free service — it cannot be charged for', r.s === 422, r.b)

r = await j('GET', `/app/blood/requests/${B1.id}`, null, T(other)); ok('others can’t see a request', r.s === 404)
r = await A('GET', '/dashboard'); const dd = r.b.data?.stats ?? r.b.data
ok('dashboard counts lab / doctor / blood', ['labActive', 'doctorUpcoming', 'bloodOpen'].every((k) => typeof dd?.[k] === 'number'), dd)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0)
