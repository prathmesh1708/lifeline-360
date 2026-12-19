/**
 * Ayushman (PM-JAY) hospitals: the customer's card verification (upload →
 * admin review), the Hospital panel (/hospital) registration → KYC → admin
 * approval → live listing → beds & availability, and the admission request
 * flow (request → accept → admitted → completed), plus the gate that an
 * unverified card cannot ask for admission.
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
const postFile = async (t, path, fields = {}) => {
  const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'doc.png'); for (const [k, v] of Object.entries(fields)) fd.append(k, v)
  const r = await fetch(B + path, { method: 'POST', headers: T(t), body: fd }); const txt = await r.text(); let b; try { b = JSON.parse(txt) } catch { b = txt } return { s: r.status, b }
}
const upload = (t, type, fields = {}) => postFile(t, `/partner/documents/${type}`, fields)
const future = `${new Date().getFullYear() + 2}-03-31`
const soon = `${new Date().getFullYear() + 1}-01-20`
const PROFILE = {
  displayName: 'Arogya Multispeciality Hospital', city: 'Bengaluru', area: 'Jayanagar',
  details: {
    category: 'Private', registrationNo: 'KA-CEA-2019-4421', inCharge: 'Dr. Anil Prakash', accreditation: 'NABH H-2231',
    phone: '08026551234', emergencyPhone: '08026559999', email: 'care@arogya.in', state: 'Karnataka',
    address: '45, 9th Main, 4th Block, Jayanagar', pincode: '560011', about: 'Multispeciality hospital with a 24×7 emergency.',
    specialities: ['Cardiology', 'Orthopaedics', 'General surgery'], bedCount: 180, emergency24x7: true, bloodBank: true,
    ayushman: { empanelled: true, hospitalCode: 'PMJAY-KA-0442' }, location: { lat: 12.9299, lng: 77.5826 },
  },
}

await j('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })

// ---- 1. The admin sets up which documents a customer must send for the card
let r = await A('GET', '/kyc-doc-types?role=customer&limit=50')
ok('admin manages Ayushman document types in the KYC screen', r.b.data?.some((d) => d.code === 'ayushman_card' && d.required), r.b.data?.map((d) => d.code))
r = await A('POST', '/kyc-doc-types', { role: 'customer', code: 'ayushman_extra', title: 'Hospital referral (test)', description: '', numberLabel: '', needsExpiry: false, photoOptional: false, required: false, active: true, sortOrder: 90 })
ok('admin can add another customer document type', r.s === 201, r.b)
await A('DELETE', `/kyc-doc-types/${r.b.data?.id}`)

// ---- 2. The customer uploads their Ayushman card
const cust = await signIn('9877700001', 'user')
r = await j('GET', '/app/ayushman', null, T(cust))
ok('card starts unverified with the admin-defined checklist', r.b.data?.status === 'none' && r.b.data.documents.some((d) => d.type === 'ayushman_card'), r.b.data)
r = await postFile(cust, '/app/ayushman/documents/ayushman_card', {})
ok('card number is required', r.s === 422 && r.b.fieldErrors?.number, r.b)
r = await postFile(cust, '/app/ayushman/documents/not_a_type', { number: '1' })
ok('unknown document type refused', r.s === 404)
r = await postFile(cust, '/app/ayushman/documents/ayushman_card', { number: 'PMJAY1234567', holderName: 'Ravi Kumar' })
ok('card uploaded and waiting for review', r.b.data?.status === 'pending' && r.b.data.number === 'PMJAY1234567', r.b.data)
const cardFile = r.b.data?.documents?.find((d) => d.type === 'ayushman_card')?.document?.fileId
r = await fetch(`${B}/app/ayushman/files/${cardFile}`, { headers: T(cust) })
ok('customer can view their own card upload', r.ok && r.headers.get('content-type') === 'image/png')
const nosy = await signIn('9877700009', 'user')
r = await fetch(`${B}/app/ayushman/files/${cardFile}`, { headers: T(nosy) })
ok('another customer cannot', r.status === 404)
await sleep(200)
r = await j('GET', '/me/notifications', null, T(cust)); ok('customer told the card is being checked', r.b.data?.some((n) => /verification/i.test(n.title)), r.b.data?.map((n) => n.title))

// ---- 3. The admin reviews the card
r = await A('GET', '/ayushman?status=pending')
const CARD = r.b.data?.find((d) => d.number === 'PMJAY1234567')
ok('card is in the admin review queue with the customer', CARD && CARD.user?.phone === '+919877700001', r.b.data)
r = await fetch(`${B}/admin/files/${cardFile}`, { headers: { Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' } })
ok('reviewer can open the card image', r.ok && r.headers.get('content-type') === 'image/png')
r = await A('POST', `/ayushman/${CARD.id}/review`, { decision: 'reject' }); ok('rejection needs a reason', r.s === 422 && r.b.fieldErrors?.reason)
r = await A('POST', `/ayushman/${CARD.id}/review`, { decision: 'reject', reason: 'The number on the card is blurred' })
ok('admin rejects the card', r.b.data?.status === 'rejected' && r.b.data.cardStatus === 'rejected', r.b.data)
r = await j('GET', '/app/ayushman', null, T(cust)); ok('customer sees why', r.b.data?.status === 'rejected' && /blurred/.test(r.b.data.rejectionReason), r.b.data)

// ---- 4. Hospital registers (sign-in with the hospital app)
const hosp = await signIn('9877700002', 'hospital')
ok('hospital signs in with OTP (app "hospital")', Boolean(hosp))
r = await j('GET', '/partner/me', null, T(hosp))
ok('starts as a draft hospital partner', r.b.data?.partner?.role === 'hospital' && r.b.data.partner.status === 'draft', r.b)
ok('KYC checklist has the hospital documents', r.b.data?.documents?.length === 7 && r.b.data.documents.filter((d) => d.required).length === 5, r.b.data?.documents?.map((d) => d.type))
r = await j('GET', '/hospital/overview', null, T(hosp)); ok('panel locked until approved', r.s === 403 && r.b.code === 'NOT_APPROVED', r.b)
r = await j('GET', '/hospital/overview', null, T(cust)); ok('customers can’t open the panel API', r.s === 403)

r = await j('PUT', '/partner/profile', { ...PROFILE, details: { ...PROFILE.details, registrationNo: '', pincode: '12' } }, T(hosp))
ok('profile validation (registration, pincode)', r.s === 422 && r.b.fieldErrors?.['details.registrationNo'] && r.b.fieldErrors?.['details.pincode'], r.b)
r = await j('PUT', '/partner/profile', { ...PROFILE, details: { ...PROFILE.details, location: undefined } }, T(hosp))
ok('missing map location blocks submission', r.b.data?.blockers?.some((b) => /location/i.test(b)), r.b.data?.blockers)
r = await j('PUT', '/partner/profile', { ...PROFILE, details: { ...PROFILE.details, ayushman: { empanelled: true, hospitalCode: '' } } }, T(hosp))
ok('missing PM-JAY code blocks submission', r.b.data?.blockers?.some((b) => /PM-JAY/i.test(b)), r.b.data?.blockers)
r = await j('PUT', '/partner/profile', PROFILE, T(hosp))
ok('profile saved', r.b.data?.partner?.profileCompleted && r.b.data.partner.details.bedCount === 180, r.b)
r = await j('POST', '/partner/submit', null, T(hosp)); ok('can’t submit without documents', r.s === 422 && /Upload/.test(r.b.message), r.b)

r = await upload(hosp, 'pmjay', { number: 'PMJAY-KA-0442' }); ok('empanelment letter needs expiry', r.s === 422 && r.b.fieldErrors?.expiryDate)
for (const [type, fields] of [['cea', { number: 'KA-CEA-2019-4421', expiryDate: future }], ['pmjay', { number: 'PMJAY-KA-0442', expiryDate: future }], ['superintendent_id', { number: 'KMC-71233' }], ['pan', { number: 'AAACA9876R' }], ['facility_photo', {}]]) {
  r = await upload(hosp, type, fields); ok(`uploaded ${type}`, r.s === 201, r.b)
}
r = await j('POST', '/partner/submit', null, T(hosp)); ok('submitted for verification', r.b.data?.partner?.status === 'pending', r.b)

// ---- 5. Admin verifies the hospital
r = await A('GET', '/partners?status=pending&role=hospital'); const P = r.b.data?.[0]
ok('admin sees the hospital in the KYC queue', P?.displayName === 'Arogya Multispeciality Hospital', r.b)
r = await A('POST', `/partners/${P.id}/review`, { decision: 'approve' }); ok('can’t approve before documents are checked', r.s === 422, r.b)
for (const type of ['cea', 'pmjay', 'superintendent_id', 'pan', 'facility_photo']) await A('POST', `/partners/${P.id}/documents/${type}/review`, { decision: 'approve' })
r = await A('POST', `/partners/${P.id}/review`, { decision: 'approve' }); ok('admin approves the hospital', r.b.data?.status === 'approved', r.b)
const code = r.b.data?.details?.hospitalCode; ok('approval creates a catalogue listing', /^hs\d{5}$/.test(code || ''), r.b.data?.details)
await sleep(300)
r = await j('GET', '/me/notifications', null, T(hosp)); ok('hospital notified of approval (in its own inbox)', r.b.data?.some((n) => n.title === 'Account verified'), r.b)

// ---- 6. The listing customers see
r = await j('GET', '/app/hospitals', null, T(cust))
let L = r.b.data?.find((x) => x.code === code)
ok('hospital listed to customers as registered and accepting', L && L.registered === true && L.ayushman === true && L.phone === '08026551234', L)
ok('specialities and emergency flag reach the listing', L?.specialities?.includes('Cardiology') && L.emergency24x7 === true, L)
r = await j('GET', `/app/hospitals/${L.id}?lat=12.9352&lng=77.6245`, null, T(cust))
ok('detail view works, with a distance when a position is sent', r.b.data?.name === 'Arogya Multispeciality Hospital' && typeof r.b.data.distanceKm === 'number', r.b.data)
r = await A('GET', '/catalog/hospitals?limit=200'); const AL = r.b.data?.find((x) => x.code === code)
ok('admin listing shows the login number apart from the contact phone', AL?.loginPhone === '+919877700002' && AL.phone === '08026551234', AL || r.b)
r = await j('GET', '/public/catalog/hospitals'); ok('the website’s Ayushman finder sees it too', r.b.data?.some((x) => x.id === code || x.code === code), r.b.data?.length)

// ---- 7. Beds and availability
r = await j('PUT', '/hospital/beds', { total: 180, available: 12, icu: 3 }, T(hosp))
ok('hospital declares its beds', r.b.data?.beds?.available === 12 && r.b.data.beds.icu === 3, r.b.data)
ok('the server stamps when they were declared', Boolean(r.b.data?.beds?.updatedAt), r.b.data?.beds)
r = await j('PUT', '/hospital/beds', { total: 180, available: -2, icu: 0 }, T(hosp)); ok('negative beds refused', r.s === 422)
r = await j('PUT', '/hospital/beds', { total: 10, available: 20, icu: 0 }, T(hosp)); ok('more free beds than the hospital has is refused', r.s === 422 && r.b.fieldErrors?.available, r.b)
r = await j('PUT', '/hospital/beds', { total: 180, available: 2, icu: 9 }, T(hosp)); ok('more free ICU beds than free beds is refused', r.s === 422 && r.b.fieldErrors?.icu, r.b)
r = await j('GET', '/hospital/beds', null, T(hosp)); ok('a refused save changed nothing', r.b.data?.beds?.available === 12 && r.b.data.beds.icu === 3, r.b.data?.beds)
r = await j('GET', '/app/hospitals', null, T(cust)); L = r.b.data?.find((x) => x.code === code)
ok('bed counts reach the customer listing', L?.beds?.available === 12 && L.beds.icu === 3 && L.beds.total === 180, L?.beds)
r = await j('GET', '/hospital/overview', null, T(hosp))
ok('dashboard loads with a 7-day chart', r.b.data?.hospital?.code === code && r.b.data.week.length === 7, r.b.data)

// ---- 8. The gate: an unverified card cannot ask for admission
const REQ = { patient: { name: 'Ravi Kumar', age: 54, gender: 'Male', relation: 'Self' }, speciality: 'Cardiology', reason: 'Chest pain, angiography advised', preferredDate: soon, urgency: 'Urgent', contactPhone: '9877700001' }
const ask = (extra = {}) => j('POST', `/app/hospitals/${L.id}/requests`, { ...REQ, ...extra }, T(cust))
r = await ask(); ok('rejected card blocks the request', r.s === 403 && r.b.code === 'AYUSHMAN_NOT_VERIFIED', r.b)

r = await postFile(cust, '/app/ayushman/documents/ayushman_card', { number: 'PMJAY1234567', holderName: 'Ravi Kumar' })
ok('customer re-uploads a clearer card', r.b.data?.status === 'pending', r.b.data)
r = await A('GET', '/ayushman?status=pending'); const CARD2 = r.b.data?.find((d) => d.number === 'PMJAY1234567')
r = await A('POST', `/ayushman/${CARD2.id}/review`, { decision: 'approve' })
ok('admin verifies the card', r.b.data?.status === 'approved' && r.b.data.cardStatus === 'verified', r.b.data)
r = await j('GET', '/app/ayushman', null, T(cust)); ok('customer sees a verified card', r.b.data?.status === 'verified' && r.b.data.verifiedAt, r.b.data)
await sleep(300)
r = await j('GET', '/me/notifications', null, T(cust)); ok('customer notified “Ayushman card verified”', r.b.data?.some((n) => n.title === 'Ayushman card verified'))
r = await A('GET', '/users?search=9877700001'); ok('admin sees the card status on the customer', r.b.data?.[0]?.ayushman?.status === 'verified', r.b.data?.[0])

// ---- 8b. The ₹299 verification charge: raised on approval, never before
r = await j('GET', '/app/ayushman', null, T(cust)); const FEE = r.b.data?.fee
ok('the charge falls due once the card is approved', FEE?.status === 'due' && FEE.required === true, FEE)
ok('it is the amount the admin panel sets (₹299 by default)', FEE?.amount === 299, FEE)
r = await j('GET', '/public/bootstrap?app=user'); ok('the apps read the charge from settings, not a constant', r.b.data?.settings?.['ayushman.verificationFee'] === 299, r.b.data?.settings?.['ayushman.verificationFee'])
r = await ask(); ok('an unpaid charge blocks admission requests', r.s === 402 && r.b.code === 'AYUSHMAN_FEE_DUE' && /299/.test(r.b.message), r.b)

// The admin can change it, and a bill already raised keeps its own amount.
r = await A('PATCH', '/settings', { values: { 'ayushman.verificationFee': 499 } }); ok('admin changes the charge', r.s === 200, r.b)
r = await j('GET', '/app/ayushman', null, T(cust))
ok('a charge already raised is not rewritten by the change', r.b.data?.fee?.amount === 299, r.b.data?.fee)
r = await A('PATCH', '/settings', { values: { 'ayushman.verificationFee': 299 } })

r = await j('GET', '/auth/me', null, T(cust)); const CUSTID = r.b.data?.id || r.b.data?.user?.id
r = await j('POST', '/app/payments/start', { service: 'ayushman', bookingId: CUSTID }, T(cust))
ok('the charge can be paid', r.s === 201 && r.b.data?.amount === 299, r.b)
const FEEPAY = r.b.data.paymentId
r = await j('POST', `/app/payments/${FEEPAY}/confirm`, { providerPaymentId: 'mock_pay_ayu', signature: 'mock_success' }, T(cust))
ok('payment confirmed', r.b.data?.status === 'paid' && r.b.data.amount === 299, r.b)
r = await j('GET', '/app/ayushman', null, T(cust)); ok('the card now shows the charge settled', r.b.data?.fee?.status === 'paid' && r.b.data.fee.paidAt, r.b.data?.fee)
r = await j('POST', '/app/payments/start', { service: 'ayushman', bookingId: CUSTID }, T(cust)); ok('it cannot be paid twice', r.s === 409 && r.b.code === 'ALREADY_PAID', r.b)
const stranger = await signIn('9877700099', 'user')
r = await j('POST', '/app/payments/start', { service: 'ayushman', bookingId: CUSTID }, T(stranger)); ok('nobody can pay somebody else’s charge', r.s === 404, r.b)

// ---- 9. The admission request
r = await ask({ reason: '' }); ok('a reason is required', r.s === 422 && r.b.fieldErrors?.reason)
r = await ask({ reason: 'x', patient: { name: 'R' } }); ok('a one-letter name and reason are refused', r.s === 422 && r.b.fieldErrors?.reason && r.b.fieldErrors['patient.name'], r.b.fieldErrors)
const att = await postFile(cust, '/app/hospital-requests/attachments', {})
ok('customer attaches an earlier report', att.s === 201 && att.b.data?.id, att.b)
r = await ask({ attachments: [att.b.data.id] }); const R1 = r.b.data
ok('request raised to the hospital', r.s === 201 && R1.status === 'pending' && R1.hospital.code === code, r.b)
ok('the card is snapshotted on the request', R1.ayushman?.verified === true && R1.ayushman.number === 'PMJAY1234567', R1.ayushman)
await sleep(300)
r = await j('GET', '/me/notifications', null, T(hosp)); ok('hospital notified of the new request', r.b.data?.some((n) => /New admission request/.test(n.title)), r.b.data?.map((n) => n.title))

r = await j('GET', '/hospital/requests?status=pending', null, T(hosp))
ok('hospital sees it with the patient’s contact', r.b.data?.[0]?.code === R1.code && r.b.data[0].requester?.phone === '+919877700001', r.b.data)
r = await fetch(`${B}/hospital/requests/${R1.id}/files/${att.b.data.id}`, { headers: T(hosp) })
ok('hospital can open the attached report', r.ok && r.headers.get('content-type') === 'image/png')
r = await j('POST', `/hospital/requests/${R1.id}/respond`, { decision: 'accept' }, T(hosp))
ok('accepting needs an admission date', r.s === 422 && r.b.fieldErrors?.admitDate, r.b)
r = await j('POST', `/hospital/requests/${R1.id}/respond`, { decision: 'accept', admitDate: soon, department: 'Cardiology', contactPerson: 'Sr. Latha', contactPhone: '08026551234', message: 'Come to the PM-JAY desk at 9am with the card.' }, T(hosp))
ok('hospital accepts with instructions', r.b.data?.status === 'accepted' && r.b.data.response?.department === 'Cardiology', r.b)
r = await j('GET', `/app/hospital-requests/${R1.id}`, null, T(cust))
ok('customer sees the confirmation', r.b.data?.status === 'accepted' && /PM-JAY desk/.test(r.b.data.response?.message || ''), r.b.data)
await sleep(300)
r = await j('GET', '/me/notifications', null, T(cust)); ok('customer notified “Admission confirmed”', r.b.data?.some((n) => n.title === 'Admission confirmed'))
r = await j('POST', `/hospital/requests/${R1.id}/respond`, { decision: 'decline', reason: 'x' }, T(hosp)); ok('can’t answer twice', r.s === 409)
r = await j('POST', `/hospital/requests/${R1.id}/complete`, null, T(hosp)); ok('can’t complete before admitting', r.s === 409)
r = await j('POST', `/hospital/requests/${R1.id}/admitted`, null, T(hosp)); ok('hospital marks the patient admitted', r.b.data?.status === 'admitted' && r.b.data.admittedAt, r.b)
r = await j('POST', `/hospital/requests/${R1.id}/complete`, null, T(hosp)); ok('and completed on discharge', r.b.data?.status === 'completed', r.b)

// ---- 9b. "How many people were treated here on the card"
r = await j('GET', '/app/hospitals', null, T(cust)); L = r.b.data?.find((x) => x.code === code)
ok('the listing counts the patient admitted on a verified card', L?.ayushmanAdmissions === 1, L?.ayushmanAdmissions)
r = await j('GET', `/app/hospitals/${L.id}`, null, T(cust))
ok('the hospital page shows the same count', r.b.data?.ayushmanAdmissions === 1, r.b.data?.ayushmanAdmissions)
r = await j('POST', `/app/hospital-requests/${R1.id}/cancel`, { reason: 'changed my mind' }, T(cust)); ok('a closed request can’t be cancelled', r.s === 409 && r.b.code === 'NOT_CANCELLABLE')

// ---- 10. Decline, cancel, history
r = await ask(); const R2 = r.b.data
r = await j('POST', `/hospital/requests/${R2.id}/respond`, { decision: 'decline' }, T(hosp)); ok('decline needs a reason', r.s === 422 && r.b.fieldErrors?.reason)
r = await j('POST', `/hospital/requests/${R2.id}/respond`, { decision: 'decline', reason: 'No cardiology bed this week' }, T(hosp))
ok('hospital declines with a reason', r.b.data?.status === 'declined')
r = await j('GET', `/app/hospital-requests/${R2.id}`, null, T(cust)); ok('customer sees the reason', r.b.data?.status === 'declined' && /cardiology bed/.test(r.b.data.declineReason), r.b.data)
r = await ask({ urgency: 'Planned' }); const R3 = r.b.data
r = await j('POST', `/app/hospital-requests/${R3.id}/cancel`, { reason: 'Treated elsewhere' }, T(cust)); ok('customer cancels a pending request', r.b.data?.status === 'cancelled')
await sleep(300)
r = await j('GET', '/me/notifications', null, T(hosp)); ok('hospital notified of the cancellation', r.b.data?.some((n) => n.title === 'Request cancelled'))
r = await j('GET', '/hospital/requests?status=history', null, T(hosp))
ok('history lists closed requests', r.b.meta?.total === 3 && r.b.data.every((x) => ['completed', 'declined', 'cancelled'].includes(x.status)), r.b.meta)
r = await j('GET', '/hospital/requests?search=Ravi', null, T(hosp)); ok('search by patient', r.b.meta?.total === 3)
r = await j('GET', '/app/hospital-requests', null, T(cust)); ok('customer sees all of their requests', r.b.data?.length === 3, r.b.data?.length)

// ---- 11. Availability switch and the directory-only case
r = await j('PUT', '/hospital/availability', { accepting: false }, T(hosp)); ok('hospital pauses admissions', r.b.data?.accepting === false)
r = await j('GET', '/app/hospitals?lat=12.93&lng=77.58', null, T(cust)); const around = r.b.data || []
ok('with a position only nearby hospitals are listed, each with its distance', around.some((x) => x.code === code) && around.every((x) => x.distanceKm != null && x.distanceKm <= 30), around.map((x) => [x.name, x.distanceKm]))
r = await j('GET', '/app/hospitals?lat=28.63&lng=77.21', null, T(cust)); ok('from Delhi the Bengaluru hospital is not "nearby"', r.b.data?.length && !r.b.data.some((x) => x.code === code), r.b.data?.map((x) => x.name))
r = await j('GET', '/app/hospitals?lat=28.63&lng=77.21&search=arogya', null, T(cust)); ok('but a search finds it from anywhere', r.b.data?.some((x) => x.code === code && x.distanceKm > 1000), r.b.data)
await A('PATCH', '/settings', { values: { 'ops.hospitalRadiusKm': 300 } }); r = await j('GET', '/app/hospitals?lat=12.3&lng=76.6', null, T(cust)); ok('the admin decides how far "nearby" reaches', r.b.data?.some((x) => x.code === code), r.b.data?.length)
await A('PATCH', '/settings', { values: { 'ops.hospitalRadiusKm': 30 } }); r = await j('GET', '/app/hospitals?lat=12.3&lng=76.6', null, T(cust)); ok('and can narrow it again', !r.b.data?.some((x) => x.code === code))
r = await j('GET', '/app/hospitals', null, T(cust)); ok('customers see it paused', r.b.data?.find((x) => x.code === code)?.accepting === false)
r = await ask(); ok('requests refused while paused', r.s === 409 && r.b.code === 'NOT_ACCEPTING', r.b)
await j('PUT', '/hospital/availability', { accepting: true }, T(hosp))

r = await A('POST', '/catalog/hospitals', { code: 'hsdirect1', name: 'Jan Seva Govt Hospital', state: 'Karnataka', city: 'Bengaluru', area: 'Shivajinagar', address: '1 Hospital Road', phone: '08022221111', beds: 300, specialities: ['General medicine'], emergency24x7: true, bloodBank: false, ayushman: true, active: true, sortOrder: 0 })
ok('admin adds a directory-only hospital', r.s === 201, r.b)
ok('a bed count typed as one number is stored as the total', r.b.data?.beds?.total === 300 && r.b.data.beds.available === 0, r.b.data?.beds)
const DIRECT = r.b.data
r = await j('GET', '/app/hospitals', null, T(cust))
const D = r.b.data?.find((x) => x.code === 'hsdirect1')
ok('customers see it, marked as not registered', D && D.registered === false, D)
r = await j('POST', `/app/hospitals/${DIRECT.id}/requests`, REQ, T(cust))
ok('a directory-only hospital can only be called, not requested', r.s === 409 && r.b.code === 'NOT_REGISTERED', r.b)
// A hospital that does NOT take the card is listed too, plainly marked, so a
// patient can see that the one next door is no use to them.
r = await A('POST', '/catalog/hospitals', { code: 'hsnoayush', name: 'Sunrise Private Clinic', state: 'Karnataka', city: 'Bengaluru', area: 'Jayanagar', address: '7 Main Road', phone: '08022223333', beds: 40, specialities: ['General medicine'], emergency24x7: false, bloodBank: false, ayushman: false, active: true, sortOrder: 0 })
ok('admin adds a hospital that is not empanelled', r.s === 201, r.b)
const NOAYU = r.b.data
r = await j('GET', '/app/hospitals', null, T(cust)); const NL = r.b.data || []
const N = NL.find((x) => x.code === 'hsnoayush')
ok('a non-empanelled hospital is listed, not hidden', Boolean(N), NL.map((x) => x.code))
ok('and is marked as not taking the card', N?.ayushman === false, N)
ok('empanelled hospitals still come first in the list', NL.findIndex((x) => x.ayushman === false) > NL.findIndex((x) => x.ayushman === true), NL.map((x) => `${x.code}:${x.ayushman}`))
ok('a non-empanelled hospital has no Ayushman admissions', N?.ayushmanAdmissions === 0, N?.ayushmanAdmissions)
r = await j('POST', `/app/hospitals/${NOAYU.id}/requests`, REQ, T(cust))
ok('and it cannot be asked for admission on the card', r.s === 409 && r.b.code === 'NOT_EMPANELLED', r.b)
r = await j('GET', '/app/hospitals?ayushmanOnly=1', null, T(cust))
ok('the list can still be narrowed to empanelled hospitals only', r.b.data?.every((x) => x.ayushman) && !r.b.data.some((x) => x.code === 'hsnoayush'), r.b.data?.map((x) => x.code))

r = await j('PUT', '/partner/profile', { ...PROFILE, details: { ...PROFILE.details, bedCount: 200 } }, T(hosp))
ok('raising the sanctioned bed count keeps the panel’s free counts', r.b.data?.partner?.status === 'approved', r.b)
r = await j('GET', '/hospital/beds', null, T(hosp))
ok('profile edit moves the total, not the free beds', r.b.data?.beds?.total === 200 && r.b.data.beds.available === 12, r.b.data?.beds)

r = await j('GET', '/app/hospitals?registered=1', null, T(cust))
ok('the list can be narrowed to hospitals that answer in-app', r.b.data?.every((x) => x.registered) && r.b.data.some((x) => x.code === code), r.b.data?.map((x) => x.code))
await A('DELETE', `/catalog/hospitals/${DIRECT.id}`)

// ---- 12. Isolation, admin oversight, suspension
const other = await signIn('9877700003', 'hospital')
r = await j('GET', `/hospital/requests/${R1.id}`, null, T(other)); ok('another (unapproved) hospital can’t open requests', r.s === 403)
r = await A('GET', `/bookings/hospital/${R2.id}`); ok('admin still sees the request', r.b.data?.code === R2.code, r.b)
r = await A('GET', '/bookings/hospital?status=declined'); ok('admin can filter admission requests', r.b.meta?.total === 1, r.b.meta)
r = await A('POST', `/partners/${P.id}/review`, { decision: 'suspend', reason: 'Empanelment under review' }); ok('admin suspends', r.b.data?.status === 'suspended')
r = await j('GET', '/app/hospitals', null, T(cust)); ok('suspended hospital hidden from customers', !r.b.data?.some((x) => x.code === code))
r = await j('GET', '/hospital/overview', null, T(hosp)); ok('suspended hospital locked out of the panel', r.s === 403)
await A('POST', `/partners/${P.id}/review`, { decision: 'reinstate' })
r = await j('GET', '/app/hospitals', null, T(cust)); ok('reinstated hospital listed again, beds kept', r.b.data?.find((x) => x.code === code)?.beds?.available === 12)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0)
