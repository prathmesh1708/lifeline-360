const B = (process.env.API_ORIGIN || 'http://localhost:5099') + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const jar = {}
const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ')
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); save(r.headers); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body } }
const A = (m, p, b) => j(m, '/admin' + p, b, { Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' })
const signIn = async (phone, app, role) => { await j('POST', '/auth/otp/send', { phone, app }); return (await j('POST', '/auth/otp/verify', { phone, app, code: '123456', role })).b.data.accessToken }
const T = (t) => ({ Authorization: 'Bearer ' + t })
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')
const upload = async (t, type, fields = {}, bytes = png, mime = 'image/png', name = 'doc.png') => {
  const fd = new FormData(); fd.append('file', new Blob([bytes], { type: mime }), name); for (const [k, v] of Object.entries(fields)) fd.append(k, v)
  const r = await fetch(B + '/partner/documents/' + type, { method: 'POST', headers: T(t), body: fd }); return { s: r.status, b: await r.json() }
}
const future = '2030-01-31'

// ---------- driver
const dt = await signIn('9400000001', 'driver', 'driver')
let r = await j('GET', '/partner/me', null, T(dt)); ok('driver me (draft, 6 docs missing)', r.b.data.partner.status === 'draft' && r.b.data.documents.length === 6 && r.b.data.documents.every(d => d.state === 'missing'), r.b)
ok('blockers listed', r.b.data.blockers.includes('Complete your profile details'))
r = await j('POST', '/partner/submit', null, T(dt)); ok('cannot submit incomplete', r.s === 422 && r.b.code === 'INCOMPLETE')
r = await j('PUT', '/partner/profile', { displayName: '', city: '', details: {} }, T(dt)); ok('profile validation', r.s === 422 && r.b.fieldErrors.displayName && r.b.fieldErrors.city, r.b)
r = await j('PUT', '/partner/profile', { displayName: 'Imran Pasha', city: 'Bengaluru', area: 'Indiranagar', details: { experienceYears: 6, vehicle: { type: 'nope', plate: 'KA 01 AB 1234', model: 'Force Traveller' } } }, T(dt))
ok('unknown ambulance type rejected', r.s === 422 && r.b.fieldErrors['details.vehicle.type'], r.b)
r = await j('PUT', '/partner/profile', { displayName: 'Imran Pasha', city: 'Bengaluru', area: 'Indiranagar', details: { experienceYears: 6, vehicle: { type: 'als', plate: 'XX', model: 'Force' } } }, T(dt))
ok('bad plate rejected', r.s === 422 && r.b.fieldErrors['details.vehicle.plate'], r.b)
r = await j('PUT', '/partner/profile', { displayName: 'Imran Pasha', city: 'Bengaluru', area: 'Indiranagar', details: { experienceYears: 6, languages: ['Kannada'], vehicle: { type: 'als', plate: 'ka 01 ab 1234', model: 'Force Traveller', year: 2022, equipment: ['Oxygen', 'Defibrillator'] } } }, T(dt))
ok('driver profile saved, plate normalised', r.s === 200 && r.b.data.partner.details.vehicle.plate === 'KA01AB1234' && r.b.data.partner.profileCompleted, r.b)
r = await j('PUT', '/partner/profile', { displayName: 'Imran Pasha', city: 'Bengaluru', details: { experienceYears: 7 } }, T(dt)); ok('personal-only save keeps vehicle', r.b.data?.partner.details.vehicle?.plate === 'KA01AB1234', r.b)
r = await j('PUT', '/partner/bank', { holder: 'Imran Pasha', bankName: 'HDFC', ifsc: 'hdfc0001234', accountNumber: '50100012345678' }, T(dt)); ok('bank saved, only last4 returned', r.b.data?.partner.bank.last4 === '5678' && !JSON.stringify(r.b).includes('50100012345678') && !('accountEnc' in r.b.data.partner.bank), r.b)
r = await j('PUT', '/partner/bank', { holder: 'X', bankName: 'Y', ifsc: 'BAD', accountNumber: '12' }, T(dt)); ok('bank validation', r.s === 422 && r.b.fieldErrors.ifsc && r.b.fieldErrors.accountNumber)
r = await upload(dt, 'dl', { expiryDate: future }); ok('licence number required', r.s === 422 && r.b.fieldErrors.number, r.b)
r = await upload(dt, 'dl', { number: 'KA0120210012345' }); ok('expiry required', r.s === 422 && r.b.fieldErrors.expiryDate)
r = await upload(dt, 'dl', { number: 'X', expiryDate: '2020-01-01' }); ok('expired doc rejected', r.s === 422 && r.b.fieldErrors.expiryDate)
r = await upload(dt, 'dl', { number: 'X', expiryDate: future }, Buffer.from('<script>alert(1)</script>'), 'image/png'); ok('fake image rejected by content', r.s === 422 && r.b.fieldErrors.file, r.b)
r = await upload(dt, 'dl', { number: 'X', expiryDate: future }, Buffer.from('MZ...'), 'application/x-msdownload', 'a.exe'); ok('exe rejected', r.s === 422)
r = await upload(dt, 'nope', {}); ok('unknown doc type 404', r.s === 404)
for (const t of ['dl', 'rc', 'insurance', 'puc', 'first_aid']) await upload(dt, t, { number: t.toUpperCase() + '-1', expiryDate: future })
r = await upload(dt, 'police', { number: 'PCC-9', expiryDate: future }, pdf, 'application/pdf', 'pcc.pdf'); ok('pdf upload ok', r.s === 201 && r.b.data.documents.every(d => d.state === 'pending'), r.b)
const policeFile = r.b.data.documents.find(d => d.type === 'police').document.fileId
let f = await fetch(B + '/partner/files/' + policeFile, { headers: T(dt) }); ok('owner can download own file', f.status === 200 && f.headers.get('content-type') === 'application/pdf')
f = await fetch(B + '/public/media/' + policeFile); ok('KYC file NOT public', f.status === 404)
r = await j('POST', '/partner/submit', null, T(dt)); ok('driver submits', r.b.data?.partner.status === 'pending', r.b)
const dt2 = await signIn('9400000002', 'driver', 'driver')
f = await fetch(B + '/partner/files/' + policeFile, { headers: T(dt2) }); ok('other partner cannot download file', f.status === 404)
const ct = await signIn('9400000003', 'user')
r = await j('GET', '/partner/me', null, T(ct)); ok('customer blocked from partner API', r.s === 403)

// ---------- vendor
const vt = await signIn('9400000004', 'partner', 'vendor')
r = await j('GET', '/partner/me', null, T(vt)); ok('vendor sees vendor docs', r.b.data.partner.role === 'vendor' && r.b.data.documents.some(d => d.type === 'gst' && !d.required))
r = await j('PUT', '/partner/profile', { displayName: 'Sri Sai Medicals', city: 'Bengaluru', area: 'Domlur', details: { ownerName: 'Ravi', address: '12 Main Rd', pincode: '560071', gstin: 'bad' } }, T(vt)); ok('gstin validated', r.s === 422 && r.b.fieldErrors['details.gstin'])
r = await j('PUT', '/partner/profile', { displayName: 'Sri Sai Medicals', city: 'Bengaluru', area: 'Domlur', details: { ownerName: 'Ravi', address: '12 Main Rd', pincode: '560071', gstin: '29ABCDE1234F1Z5', opensAt: '08:00', closesAt: '22:30' } }, T(vt)); ok('vendor profile ok', r.s === 200, r.b)
for (const t of ['dl', 'pharmacist']) await upload(vt, t, { number: 'N-1', expiryDate: future })
await upload(vt, 'shop', {}); await upload(vt, 'id', { number: 'ABCDE1234F' })
r = await j('POST', '/partner/submit', null, T(vt)); ok('vendor submits without optional GST', r.b.data?.partner.status === 'pending', r.b)

// ---------- caretaker: certificates can go without a photo, the profile photo can't
const nt = await signIn('9400000005', 'partner', 'caretaker')
const noPhoto = async (t, type, fields) => {
  const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.append(k, v)
  const r = await fetch(B + '/partner/documents/' + type, { method: 'POST', headers: T(t), body: fd }); return { s: r.status, b: await r.json() }
}
const docOf = (r, type) => r.b.data?.documents.find(d => d.type === type)
r = await j('GET', '/partner/me', null, T(nt)); ok('caretaker certificates are photo-optional', ['cert', 'id', 'police'].every(c => docOf(r, c)?.photoOptional) && docOf(r, 'photo')?.photoOptional === false, r.b)
r = await j('GET', '/partner/me', null, T(vt)); ok('pharmacy documents are photo-optional except the shop photo', ['dl', 'gst', 'pharmacist', 'id'].every(c => docOf(r, c)?.photoOptional) && docOf(r, 'shop')?.photoOptional === false, r.b)
r = await noPhoto(nt, 'cert', { number: 'KNC-12345', expiryDate: future }); ok('certificate saved without a photo', r.s === 201 && docOf(r, 'cert').state === 'pending' && docOf(r, 'cert').document.fileId === null, r.b)
r = await noPhoto(nt, 'id', { expiryDate: future }); ok('number still required without a photo', r.s === 422 && r.b.fieldErrors.number, r.b)
r = await noPhoto(nt, 'photo', { number: '' }); ok('profile photo still needs a photo', r.s === 422 && r.b.fieldErrors.file, r.b)
r = await j('GET', '/partner/me', null, T(dt2)); ok('driver documents are all photo-optional', r.b.data.documents.length === 6 && r.b.data.documents.every(d => d.photoOptional), r.b)
r = await noPhoto(dt2, 'dl', { number: 'KA0120210012345', expiryDate: future }); ok('driver licence saved without a photo', r.s === 201 && docOf(r, 'dl').document.fileId === null, r.b)
r = await upload(nt, 'police', { number: 'PCC-1', expiryDate: future }); const pccFile = docOf(r, 'police')?.document.fileId
r = await noPhoto(nt, 'police', { number: 'PCC-2', expiryDate: future })
f = await fetch(B + '/partner/files/' + pccFile, { headers: T(nt) }); ok('re-sending without a photo removes the old one', r.s === 201 && pccFile && docOf(r, 'police').document.fileId === null && f.status === 404, r.b)

// ---------- admin
r = await j('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' }); ok('admin login', r.s === 200)
r = await A('GET', '/dashboard'); ok('dashboard kycPending=2', r.b.data.kycPending === 2, r.b.data)
r = await A('GET', '/partners?status=pending'); ok('queue has 2, oldest first', r.b.meta.total === 2 && r.b.data[0].displayName === 'Imran Pasha', r.b)
const drv = r.b.data[0]
r = await A('GET', '/partners?role=driver&search=KA01AB'); ok('search by plate', r.b.meta.total === 1)
r = await A('GET', '/partners/' + drv.id); ok('detail with docs + blockers', r.b.data.documents.length === 6 && r.b.data.blockers.length === 6 && r.b.data.user.phone === '+919400000001', r.b.data?.blockers)
ok('admin detail hides bank number', !JSON.stringify(r.b).includes('50100012345678') && !JSON.stringify(r.b).includes('accountEnc'))
f = await fetch(B + '/admin/files/' + policeFile, { headers: { Cookie: ck() } }); ok('admin can open KYC file', f.status === 200)
r = await A('POST', `/partners/${drv.id}/review`, { decision: 'approve' }); ok('cannot approve before docs approved', r.s === 422 && r.b.code === 'NOT_READY')
r = await A('POST', `/partners/${drv.id}/documents/dl/review`, { decision: 'reject' }); ok('reject needs reason', r.s === 422 && r.b.fieldErrors.reason)
r = await A('POST', `/partners/${drv.id}/documents/puc/review`, { decision: 'reject', reason: 'Photo is blurry' }); ok('reject document → back to partner', r.b.data?.status === 'rejected' && r.b.data.rejectionReason.includes('blurry'), r.b)
r = await j('GET', '/partner/me', null, T(dt)); ok('driver sees rejection + what to fix', r.b.data.partner.status === 'rejected' && r.b.data.documents.find(d => d.type === 'puc').document.rejectionReason === 'Photo is blurry' && r.b.data.blockers.some(b => b.includes('Re-upload')))
await upload(dt, 'puc', { number: 'PUC-2', expiryDate: future })
r = await j('POST', '/partner/submit', null, T(dt)); ok('driver resubmits', r.b.data?.partner.status === 'pending')
for (const t of ['dl', 'rc', 'insurance', 'puc', 'first_aid', 'police']) await A('POST', `/partners/${drv.id}/documents/${t}/review`, { decision: 'approve' })
r = await A('POST', `/partners/${drv.id}/review`, { decision: 'approve' }); ok('approve driver', r.b.data?.status === 'approved' && r.b.data.blockers.length === 0, r.b)
r = await j('GET', '/partner/me', null, T(dt)); ok('driver app sees approved', r.b.data.partner.status === 'approved')
r = await A('POST', `/partners/${drv.id}/review`, { decision: 'suspend' }); ok('suspend needs reason', r.s === 422)
r = await A('POST', `/partners/${drv.id}/review`, { decision: 'suspend', reason: 'Complaint under review' }); ok('suspend', r.b.data?.status === 'suspended')
r = await upload(dt, 'dl', { number: 'X', expiryDate: future }); ok('suspended partner cannot upload', r.s === 403)
r = await A('POST', `/partners/${drv.id}/review`, { decision: 'reinstate' }); ok('reinstate → approved', r.b.data?.status === 'approved')
await upload(dt, 'insurance', { number: 'INS-NEW', expiryDate: '2031-05-01' })
r = await j('GET', '/partner/me', null, T(dt)); ok('re-uploading a required doc sends approved partner back to review', r.b.data.partner.status === 'pending')
r = await A('GET', '/kyc-doc-types?role=caretaker'); ok('doc types list', r.b.meta.total === 4)
r = await A('POST', '/kyc-doc-types', { role: 'driver', code: 'fitness', title: 'Fitness certificate', numberLabel: 'Certificate number', needsExpiry: true }); ok('add doc type', r.s === 201)
r = await j('GET', '/partner/me', null, T(dt2)); ok('new type appears for drivers', r.b.data.documents.some(d => d.type === 'fitness'))
const roles = (await A('GET', '/roles')).b.data
await A('POST', '/staff', { name: 'Kay', email: 'kay@x.in', role: roles.find(x => x.key === 'kyc_reviewer').id, password: 'Strong@Pass1' })
await A('POST', '/staff', { name: 'Sue', email: 'sue@x.in', role: roles.find(x => x.key === 'support').id, password: 'Strong@Pass1' })
const saved = { ...jar }
for (const k in jar) delete jar[k]; await j('POST', '/admin/auth/login', { email: 'kay@x.in', password: 'Strong@Pass1' })
const vnd = (await A('GET', '/partners?role=vendor')).b.data[0]
r = await A('POST', `/partners/${vnd.id}/documents/dl/review`, { decision: 'approve' }); ok('KYC reviewer approves doc', r.s === 200)
r = await A('POST', `/partners/${drv.id}/review`, { decision: 'suspend', reason: 'x' }); ok('KYC reviewer cannot suspend', r.s === 403)
for (const k in jar) delete jar[k]; await j('POST', '/admin/auth/login', { email: 'sue@x.in', password: 'Strong@Pass1' })
r = await A('GET', '/partners'); ok('support sees no partners', r.s === 200 && r.b.meta.total === 0, r.b.meta)
r = await A('GET', '/partners/' + drv.id); ok('support blocked from detail', r.s === 403)
f = await fetch(B + '/admin/files/' + policeFile, { headers: { Cookie: ck() } }); ok('support cannot open KYC file', f.status === 403)
Object.assign(jar, saved)
r = await A('GET', '/audit-logs?action=kyc'); ok('KYC actions audited', r.b.meta.total >= 7, r.b.meta)
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
