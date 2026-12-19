/**
 * Blood Bank panel (/blood-bank): registration → KYC → admin approval → live
 * listing → stock & availability → the customer flow (select bank → group →
 * check availability → raise request → bank response → confirmation).
 */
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
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const upload = async (t, type, fields = {}) => {
  const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'doc.png'); for (const [k, v] of Object.entries(fields)) fd.append(k, v)
  const r = await fetch(`${B}/partner/documents/${type}`, { method: 'POST', headers: T(t), body: fd }); return { s: r.status, b: await r.json() }
}
const future = `${new Date().getFullYear() + 2}-03-31`
const PROFILE = {
  displayName: 'Sanjeevani Blood Centre', city: 'Bengaluru', area: 'Koramangala',
  details: { category: 'Standalone', inCharge: 'Dr. Meera Rao', licenceNo: 'KA-BB-2021-0099', phone: '08041234567', email: 'bb@sanjeevani.in', address: '12, 80 Feet Road, 4th Block', pincode: '560034', open24x7: true, serviceRadiusKm: 30, serviceAreas: ['HSR Layout'], components: ['Whole blood', 'Platelets'], location: { lat: 12.9352, lng: 77.6245 } },
}

await j('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })

// ---- 1. Registration (sign-in with the bloodbank app)
const bank = await signIn('9866600001', 'bloodbank')
ok('blood bank signs in with OTP (app "bloodbank")', Boolean(bank))
let r = await j('GET', '/partner/me', null, T(bank))
ok('starts as a draft blood_bank partner', r.b.data?.partner?.role === 'blood_bank' && r.b.data.partner.status === 'draft', r.b)
ok('KYC checklist has the blood bank documents', r.b.data?.documents?.length === 6 && r.b.data.documents.filter((d) => d.required).length === 5, r.b.data?.documents?.map((d) => d.type))
r = await j('GET', '/bloodbank/overview', null, T(bank)); ok('panel locked until approved', r.s === 403 && r.b.code === 'NOT_APPROVED', r.b)
const custEarly = await signIn('9866600009', 'user')
r = await j('GET', '/bloodbank/overview', null, T(custEarly)); ok('customers can’t open the panel API', r.s === 403)

// ---- 2. Profile + location/service area
r = await j('PUT', '/partner/profile', { ...PROFILE, details: { ...PROFILE.details, licenceNo: '', pincode: '12' } }, T(bank))
ok('profile validation (licence, pincode)', r.s === 422 && r.b.fieldErrors?.['details.licenceNo'] && r.b.fieldErrors?.['details.pincode'], r.b)
r = await j('PUT', '/partner/profile', { ...PROFILE, details: { ...PROFILE.details, location: undefined } }, T(bank))
ok('missing map location blocks submission', r.b.data?.blockers?.some((b) => /location/i.test(b)), r.b.data?.blockers)
r = await j('PUT', '/partner/profile', PROFILE, T(bank))
ok('profile saved', r.b.data?.partner?.profileCompleted && r.b.data.partner.details.serviceRadiusKm === 30, r.b)
r = await j('POST', '/partner/submit', null, T(bank)); ok('can’t submit without documents', r.s === 422 && /Upload/.test(r.b.message), r.b)

// ---- 3. KYC documents
r = await upload(bank, 'licence', { number: 'KA-BB-2021-0099' }); ok('licence needs expiry', r.s === 422 && r.b.fieldErrors?.expiryDate)
for (const [type, fields] of [['licence', { number: 'KA-BB-2021-0099', expiryDate: future }], ['registration', { number: 'SBTC/KA/221' }], ['in_charge_id', { number: 'KMC-55821' }], ['pan', { number: 'AAACS1234K' }], ['facility_photo', {}]]) {
  r = await upload(bank, type, fields); ok(`uploaded ${type}`, r.s === 201, r.b)
}
r = await j('POST', '/partner/submit', null, T(bank)); ok('submitted for verification', r.b.data?.partner?.status === 'pending', r.b)

// ---- 4. Admin verifies (KYC queue)
r = await A('GET', '/partners?status=pending&role=blood_bank'); const P = r.b.data?.[0]
ok('admin sees the bank in the KYC queue', P?.displayName === 'Sanjeevani Blood Centre', r.b)
r = await A('POST', `/partners/${P.id}/review`, { decision: 'approve' }); ok('can’t approve before documents are checked', r.s === 422, r.b)
for (const type of ['licence', 'registration', 'in_charge_id', 'pan', 'facility_photo']) await A('POST', `/partners/${P.id}/documents/${type}/review`, { decision: 'approve' })
r = await A('POST', `/partners/${P.id}/review`, { decision: 'approve' }); ok('admin approves the bank', r.b.data?.status === 'approved', r.b)
const code = r.b.data?.details?.bankCode; ok('approval creates a catalogue listing', /^bb\d{5}$/.test(code || ''), r.b.data?.details)
await sleep(300)
r = await j('GET', '/me/notifications', null, T(bank)); ok('bank notified of approval (in its own inbox)', r.b.data?.some((n) => n.title === 'Account verified'), r.b)

// ---- 5. Panel: profile listing, stock, availability
r = await j('GET', '/public/catalog/blood-banks'); let L = r.b.data?.find((x) => x.id === code)
// Customers get which groups the bank holds, never the unit counts.
ok('bank listed to customers, taking requests, no stock yet', L && L.accepting === true && L.stock === undefined && (L.groups || []).length === 0 && L.phone === '08041234567' && L.hours === 'Open 24 hours', L)
r = await A('GET', '/catalog/blood-banks?limit=200'); let AL = r.b.data?.find((x) => x.code === code)
ok('admin listing shows the login number apart from the contact phone', AL?.loginPhone === '+919866600001' && AL.phone === '08041234567', AL || r.b)
r = await A('GET', `/catalog/blood-banks/${AL?.id}`); ok('admin listing detail has the login number too', r.b.data?.loginPhone === '+919866600001', r.b)
ok('listing hides the internal partner link', L && !('partner' in L))
r = await j('PUT', '/bloodbank/stock', { stock: { 'O+': 10, 'A+': 2, 'B-': 1 } }, T(bank)); ok('bank updates stock', r.b.data?.stock?.['O+'] === 10 && r.b.data.stock['AB-'] === 0, r.b)
r = await j('PUT', '/bloodbank/stock', { stock: { 'O+': -3 } }, T(bank)); ok('negative stock refused', r.s === 422)
r = await j('GET', '/bloodbank/overview', null, T(bank)); ok('dashboard totals + low-stock groups', r.b.data?.totalUnits === 13 && r.b.data.lowStock.includes('A+') && r.b.data.lowStock.includes('AB-') && r.b.data.week.length === 7, r.b.data)
r = await j('PUT', '/partner/profile', { ...PROFILE, details: { ...PROFILE.details, open24x7: false, opensAt: '08:00', closesAt: '20:00' } }, T(bank))
ok('hours change keeps the bank approved', r.b.data?.partner?.status === 'approved')
r = await j('GET', '/public/catalog/blood-banks'); L = r.b.data?.find((x) => x.id === code); ok('profile edits reach the listing', L?.hours === '08:00 – 20:00', L?.hours)

// ---- 6. Customer flow: select bank → group → availability → raise
// Signing in with the bank's public contact number (not its login) must not start a second, empty registration.
await j('POST', '/auth/otp/send', { phone: '8041234567', app: 'bloodbank' })
r = await j('POST', '/auth/otp/verify', { phone: '8041234567', app: 'bloodbank', code: '123456' })
ok('contact number points to the real login', r.s === 409 && r.b.code === 'CONTACT_NUMBER_NOT_LOGIN' && /ending in 0001/.test(r.b.message), r.b)
const cust = await signIn('9866600002', 'user')
r = await j('GET', '/public/catalog/blood-banks'); L = r.b.data?.find((x) => x.id === code)
ok('step 1–3: customer sees live O+ availability at the bank', L?.groups?.includes('O+') && L.accepting, L?.groups)
r = await j('GET', '/public/catalog/blood-banks?group=O%2B&units=2'); const CS = r.b.data?.find((x) => x.id === code)
ok('and the server answers the request without naming a number', CS?.canSupply === true && CS.stock === undefined, CS)
const raise = (extra = {}) => j('POST', '/app/blood/requests', { bank: code, group: 'O+', component: 'Platelets', units: 2, urgency: 'Critical', patient: 'Ravi Kumar', hospital: 'St. John’s Hospital', hasPrescription: true, contactPhone: '9866600002', ...extra }, T(cust))
r = await raise(); const R1 = r.b.data
ok('step 4: request raised to the registered bank', r.s === 201 && R1.status === 'pending' && R1.bank.code === code, r.b)
await sleep(300)
r = await j('GET', '/me/notifications', null, T(bank)); ok('bank notified of the new request', r.b.data?.some((n) => n.title === 'New blood request · Critical' && n.ref?.id === R1.id), r.b.data?.map((n) => n.title))

// ---- 7. Bank response
r = await j('GET', '/bloodbank/requests?status=pending', null, T(bank))
ok('bank sees it in pending with requester details', r.b.meta?.pending === 1 && r.b.data[0].requester?.phone === '+919866600002' && r.b.data[0].contactPhone === '9866600002', r.b)
r = await j('GET', `/bloodbank/requests/${R1.id}`, null, T(bank)); ok('request detail for the bank', r.b.data?.patient === 'Ravi Kumar' && r.b.data.hasPrescription === true)
r = await j('POST', `/bloodbank/requests/${R1.id}/respond`, { decision: 'accept', note: 'Counter 3', reserveHours: 4 }, T(bank))
ok('bank accepts → reserved', r.b.data?.status === 'accepted' && r.b.data.timeline.at(-1).by === 'blood bank', r.b)
r = await j('GET', '/bloodbank/stock', null, T(bank)); ok('units taken off stock (10 → 8)', r.b.data?.stock['O+'] === 8)
r = await j('GET', `/app/blood/requests/${R1.id}`, null, T(cust)); const cc = r.b.data?.collectCode
ok('step 5–6: customer sees the confirmation + 4-digit collection code', r.b.data?.status === 'accepted' && /^\d{4}$/.test(cc || '') && r.b.data.bankNote === 'Counter 3', r.b)
r = await j('GET', '/me/notifications', null, T(cust)); ok('customer notified “Blood units reserved”', r.b.data?.some((n) => n.title === 'Blood units reserved'))
r = await j('POST', `/bloodbank/requests/${R1.id}/respond`, { decision: 'decline', note: 'x' }, T(bank)); ok('can’t answer twice', r.s === 409)
r = await j('POST', `/bloodbank/requests/${R1.id}/collected`, { code: cc === '0000' ? '1111' : '0000' }, T(bank)); ok('wrong collection code refused', r.s === 422 && r.b.fieldErrors?.code)
r = await j('POST', `/bloodbank/requests/${R1.id}/collected`, { code: cc }, T(bank)); ok('bank hands over with the right code', r.b.data?.status === 'collected', r.b)
r = await j('GET', `/app/blood/requests/${R1.id}`, null, T(cust)); ok('customer sees “collected”, code no longer shown', r.b.data?.status === 'collected' && !r.b.data.collectCode)

// ---- 8. Decline, cancel, history
r = await raise({ group: 'B-', units: 1, urgency: 'Urgent' }); const R2 = r.b.data
r = await j('POST', `/bloodbank/requests/${R2.id}/respond`, { decision: 'decline' }, T(bank)); ok('decline needs a reason', r.s === 422 && r.b.fieldErrors?.note)
r = await j('POST', `/bloodbank/requests/${R2.id}/respond`, { decision: 'decline', note: 'Requisition form needed' }, T(bank)); ok('bank declines with a reason', r.b.data?.status === 'declined')
r = await j('GET', `/app/blood/requests/${R2.id}`, null, T(cust)); ok('customer sees the reason', r.b.data?.status === 'declined' && r.b.data.bankNote === 'Requisition form needed')
r = await raise({ group: 'A+', units: 2, urgency: 'Planned' }); const R3 = r.b.data
await j('POST', `/bloodbank/requests/${R3.id}/respond`, { decision: 'accept' }, T(bank))
r = await j('POST', `/app/blood/requests/${R3.id}/cancel`, { reason: 'Arranged a donor' }, T(cust)); ok('customer cancels a reserved request', r.b.data?.status === 'cancelled')
r = await j('GET', '/bloodbank/stock', null, T(bank)); ok('reserved units go back to stock', r.b.data?.stock['A+'] === 2, r.b.data?.stock)
await sleep(300)
r = await j('GET', '/me/notifications', null, T(bank)); ok('bank notified of the cancellation', r.b.data?.some((n) => n.title === 'Request cancelled'))
r = await j('GET', '/bloodbank/requests?status=history', null, T(bank)); ok('history lists closed requests', r.b.meta?.total === 3 && r.b.data.every((x) => ['collected', 'declined', 'cancelled'].includes(x.status)), r.b.meta)
r = await j('GET', '/bloodbank/requests?status=history&group=B-', null, T(bank)); ok('history filters by group', r.b.meta?.total === 1)
r = await j('GET', '/bloodbank/requests?search=Ravi', null, T(bank)); ok('search by patient', r.b.meta?.total === 3)

// ---- 9. Availability switch
r = await j('PUT', '/bloodbank/availability', { accepting: false }, T(bank)); ok('bank pauses requests', r.b.data?.accepting === false)
r = await j('GET', '/public/catalog/blood-banks'); ok('customers see it paused', r.b.data?.find((x) => x.id === code)?.accepting === false)
r = await raise(); ok('requests refused while paused', r.s === 409 && r.b.code === 'BANK_NOT_ACCEPTING', r.b)
await j('PUT', '/bloodbank/availability', { accepting: true }, T(bank))

// ---- 10. Isolation, support, suspension
const other = await signIn('9866600003', 'bloodbank')
r = await j('GET', `/bloodbank/requests/${R1.id}`, null, T(other)); ok('another (unapproved) bank can’t open requests', r.s === 403)
r = await A('GET', `/bookings/blood/${R2.id}`); ok('admin still sees the request', r.b.data?.code === R2.code)
r = await j('POST', '/me/support/tickets', { category: 'partner', subject: 'Stock sync question', message: 'How often does stock refresh for patients?' }, T(bank)); ok('bank raises a support ticket', r.s === 201 || r.b.data?.code, r.b)
r = await A('POST', `/partners/${P.id}/review`, { decision: 'suspend', reason: 'Licence under inquiry' }); ok('admin suspends', r.b.data?.status === 'suspended')
r = await j('GET', '/public/catalog/blood-banks'); ok('suspended bank hidden from customers', !r.b.data?.some((x) => x.id === code))
r = await j('GET', '/bloodbank/overview', null, T(bank)); ok('suspended bank locked out of the panel', r.s === 403)
await A('POST', `/partners/${P.id}/review`, { decision: 'reinstate' })
r = await j('GET', '/public/catalog/blood-banks'); ok('reinstated bank listed again, stock kept', r.b.data?.find((x) => x.id === code)?.groups?.includes('O+'), r.b.data?.find((x) => x.id === code)?.groups)
r = await j('GET', '/bloodbank/stock', null, T(bank)); ok('and its own panel still shows the units', r.b.data?.stock?.['O+'] === 8, r.b.data?.stock)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0)
