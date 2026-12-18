// Phases 1–3: app + admin sign-in (tokens, rotation, reuse detection, blocking, 2FA-less paths),
// roles & permissions, CSRF header, injection attempts, settings & bootstrap, content (zones, banners,
// FAQs, legal), website enquiries (spam checks), catalogue (admin CRUD → public), media uploads.
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5099'
const B = ORIGIN + '/api/v1'
let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

function adminSession() {
  const jar = {}
  const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
  const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ')
  const call = async (m, p, b, { raw, csrf = true } = {}) => {
    const r = await fetch(B + '/admin' + p, { method: m, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), Cookie: ck(), ...(csrf ? { 'X-Requested-With': 'XMLHttpRequest' } : {}) }, body: raw ?? (b ? JSON.stringify(b) : undefined) })
    save(r.headers)
    const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t }
    return { s: r.status, b: body }
  }
  return { call, login: (email, password) => call('POST', '/auth/login', { email, password }), jar }
}
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body, h: r.headers } }
const T = (t) => ({ Authorization: 'Bearer ' + t })

/* ---------------------------------------------------------------- app sign-in */
let r = await j('POST', '/auth/otp/send', { phone: '12345', app: 'user' }); ok('bad phone refused', r.s === 422 && r.b.fieldErrors?.phone, r.b)
r = await j('POST', '/auth/otp/send', { phone: '9811100001', app: 'hacker' }); ok('unknown app refused', r.s === 422)
r = await j('POST', '/auth/otp/send', { phone: '9811100001', app: 'user' }); ok('OTP sent', r.s === 200, r.b)
r = await j('POST', '/auth/otp/verify', { phone: '9811100001', app: 'user', code: '000000' }); ok('wrong code refused', r.s >= 400 && r.s < 500 && !r.b.data, r.b)
r = await j('POST', '/auth/otp/verify', { phone: { $ne: null }, app: 'user', code: '123456' }); ok('operator in phone refused', r.s === 422, r.b)
r = await j('POST', '/auth/otp/verify', { phone: '9811100001', app: 'user', code: '123456' }); const s1 = r.b.data
ok('signed in with tokens', r.s === 200 && s1?.accessToken && s1.refreshToken, r.b)
r = await j('GET', '/auth/me', null, T(s1.accessToken)); ok('me', r.b.data?.user?.phone === '+919811100001', r.b)
r = await j('GET', '/auth/me', null, T(s1.accessToken + 'x')); ok('tampered token refused', r.s === 401)
r = await j('GET', '/auth/me'); ok('no token refused', r.s === 401)
r = await j('PATCH', '/auth/me', { name: 'Asha Verma' }, T(s1.accessToken)); ok('update name', r.b.data?.user?.name === 'Asha Verma' || r.b.data?.name === 'Asha Verma', r.b)
r = await j('POST', '/auth/refresh', { refreshToken: s1.refreshToken }); const s2 = r.b.data
ok('refresh rotates the token', r.s === 200 && s2.refreshToken && s2.refreshToken !== s1.refreshToken, r.b)
r = await j('POST', '/auth/refresh', { refreshToken: s1.refreshToken }); ok('re-using an old refresh token is refused', r.s === 401, r.b)
r = await j('POST', '/auth/refresh', { refreshToken: s2.refreshToken }); ok('…and kills the whole session (stolen-token defence)', r.s === 401, r.b)
await j('POST', '/auth/otp/send', { phone: '9811100001', app: 'user' })
const s3 = (await j('POST', '/auth/otp/verify', { phone: '9811100001', app: 'user', code: '123456' })).b.data
r = await j('POST', '/auth/logout', { refreshToken: s3.refreshToken }, T(s3.accessToken)); ok('logout', r.s === 200)
r = await j('POST', '/auth/refresh', { refreshToken: s3.refreshToken }); ok('logged-out refresh token dead', r.s === 401)
await j('POST', '/auth/otp/send', { phone: '9811100002', app: 'driver' })
r = await j('POST', '/auth/otp/verify', { phone: '9811100002', app: 'driver', code: '123456' }); ok('a new Driver app number must choose its kind', r.s === 422 && r.b.code === 'ROLE_REQUIRED', r.b)
r = await j('POST', '/auth/otp/verify', { phone: '9811100002', app: 'driver', code: '123456', role: 'driver' }); ok('driver app sign-in', r.s === 200 && r.b.data.user.roles.includes('driver'), r.b)
await j('POST', '/auth/otp/send', { phone: '9811100003', app: 'driver' })
r = await j('POST', '/auth/otp/verify', { phone: '9811100003', app: 'driver', code: '123456', role: 'medicine_delivery' }); ok('medicine delivery rider sign-in', r.s === 200 && r.b.data.user.role === 'medicine_delivery', r.b)
await j('POST', '/auth/otp/send', { phone: '9811100003', app: 'driver' })
r = await j('POST', '/auth/otp/verify', { phone: '9811100003', app: 'driver', code: '123456' }); ok('a registered rider needs no second choice', r.s === 200 && r.b.data.user.role === 'medicine_delivery', r.b)
const drvTok = r.b.data.accessToken
r = await j('GET', '/app/membership', null, T(drvTok)); ok('driver token can’t use customer endpoints', r.s === 403, r.s)

/* One number, both Driver-app logins: the role on the call decides which, so a number
   already registered as an ambulance driver can still open (and create) its rider login.
   Without this the web app always landed back in the ambulance panel. */
await j('POST', '/auth/otp/send', { phone: '9811100006', app: 'driver' })
r = await j('POST', '/auth/otp/verify', { phone: '9811100006', app: 'driver', code: '123456', role: 'driver' }); ok('ambulance login for a fresh number', r.s === 200 && r.b.data.user.role === 'driver', r.b)
await j('POST', '/auth/otp/send', { phone: '9811100006', app: 'driver' })
r = await j('POST', '/auth/otp/verify', { phone: '9811100006', app: 'driver', code: '123456', role: 'medicine_delivery' }); ok('…the same number can still open its rider login', r.s === 200 && r.b.data.user.role === 'medicine_delivery', r.b)
await j('POST', '/auth/otp/send', { phone: '9811100006', app: 'driver' })
r = await j('POST', '/auth/otp/verify', { phone: '9811100006', app: 'driver', code: '123456', role: 'driver' }); ok('…and its ambulance login is still its own', r.s === 200 && r.b.data.user.role === 'driver', r.b)
await j('POST', '/auth/otp/send', { phone: '9811100007', app: 'partner' })
r = await j('POST', '/auth/otp/verify', { phone: '9811100007', app: 'partner', code: '123456', role: 'vendor' }); ok('pharmacy login for a fresh number', r.s === 200 && r.b.data.user.role === 'vendor', r.b)
await j('POST', '/auth/otp/send', { phone: '9811100007', app: 'partner' })
r = await j('POST', '/auth/otp/verify', { phone: '9811100007', app: 'partner', code: '123456', role: 'caretaker' }); ok('…the same number can still open its nursing login', r.s === 200 && r.b.data.user.role === 'caretaker', r.b)

/* ---------------------------------------------------------------- admin sign-in & roles */
const A = adminSession()
r = await A.login('admin@lifeline360.in', 'wrong-password'); ok('admin wrong password', r.s === 401, r.b)
r = await A.login({ $gt: '' }, 'Admin@123456'); ok('operator in admin email refused', r.s === 422, r.b)
r = await A.login('admin@lifeline360.in', 'Admin@123456'); ok('admin sign-in sets cookies', r.s === 200 && Object.keys(A.jar).some((k) => k.startsWith('ll_admin')), r.b)
r = await A.call('GET', '/auth/me'); ok('admin me', r.b.data?.email === 'admin@lifeline360.in' || r.b.data?.admin?.email === 'admin@lifeline360.in', r.b)
r = await A.call('PATCH', '/settings', { values: { 'support.phone': '1800 360 911' } }, { csrf: false }); ok('admin change without CSRF header refused', r.s === 403, r.b)
r = await j('GET', '/admin/dashboard', null, T(s3.accessToken)); ok('app token can’t open the admin panel', r.s === 401 || r.s === 403)
r = await A.call('GET', '/dashboard'); ok('dashboard', r.s === 200 && r.b.data?.users, r.b)
const roles = (await A.call('GET', '/roles')).b.data
const roleId = (k) => { const x = roles.find((y) => y.key === k); return x?.id ?? x?._id }
r = await A.call('GET', '/roles/permissions'); ok('permission matrix loads', r.s === 200 && Array.isArray(r.b.data) && r.b.data.length > 0, r.b)
r = await A.call('PUT', `/roles/${roleId('super_admin')}`, { name: 'Super Admin', permissions: [] }); ok('system role cannot be edited', r.s === 400 && r.b.code === 'SYSTEM_ROLE', r.b)
r = await A.call('DELETE', `/roles/${roleId('lab_staff')}`); ok('scoped partner role cannot be deleted', r.s === 400 && r.b.code === 'SYSTEM_ROLE', r.b)
r = await A.call('POST', '/roles', { name: 'Night Desk', description: 'Night operations', permissions: ['dashboard.view', 'bookings.view'] }); ok('custom role created', r.s === 201 && r.b.data?.id, r.b)
const nightRoleId = r.b.data?.id
r = await A.call('POST', '/roles', { name: 'night desk', permissions: ['dashboard.view'] }); ok('duplicate role name refused', r.s === 422 && r.b.fieldErrors?.name, r.b)
r = await A.call('PUT', `/roles/${nightRoleId}`, { name: 'Night Desk Updated', description: 'Updated', permissions: ['dashboard.view', 'bookings.view', 'roles.write'] }); ok('custom role updated', r.s === 200 && r.b.data?.permissions?.includes('roles.write'), r.b)
r = await A.call('DELETE', `/roles/${nightRoleId}`); ok('unused custom role deleted', r.s === 200, r.b)
r = await A.call('POST', '/staff', { name: 'Weak', email: 'weak@x.test', password: 'abc', role: roleId('support') }); ok('weak staff password refused', r.s === 422 && r.b.fieldErrors?.password, r.b)
r = await A.call('POST', '/staff', { name: 'Sunita Support', email: 'support@x.test', password: 'Support@12345', role: roleId('support') }); ok('support staff created', r.s === 201, r.b)
const staffId = r.b.data?.id
r = await A.call('DELETE', `/roles/${roleId('support')}`); ok('role assigned to staff cannot be deleted', r.s === 400 && r.b.code === 'ROLE_IN_USE', r.b)
const S = adminSession(); r = await S.login('support@x.test', 'Support@12345'); ok('support staff signs in', r.s === 200, r.b)
r = await S.call('GET', '/settings'); ok('support can’t read settings', r.s === 403)
r = await S.call('GET', '/partners'); ok('support can’t list partners', r.s === 403 || (r.s === 200 && r.b.data.length === 0), r.b)
r = await S.call('GET', '/staff'); ok('support can’t list staff', r.s === 403)
r = await S.call('POST', '/staff', { name: 'Evil', email: 'evil@x.test', password: 'Evil@1234567', role: roleId('super_admin') }); ok('support can’t create admins', r.s === 403)
r = await S.call('GET', '/enquiries'); ok('support can read enquiries', r.s === 200)
r = await A.call('PATCH', `/staff/${staffId}`, { status: 'disabled' }); ok('disable staff', r.s === 200, r.b)
r = await S.call('GET', '/enquiries'); ok('disabled staff is signed out at once', r.s === 401 || r.s === 403, r.s)
const me = (await A.call('GET', '/auth/me')).b.data
r = await A.call('PATCH', `/staff/${me.id ?? me.admin?.id}`, { status: 'disabled' }); ok('admin can’t disable themselves', r.s === 400, r.b)
r = await A.call('GET', '/audit-logs'); ok('audit log records staff actions', r.b.data?.some((x) => x.action === 'staff.create'), r.b.data?.slice?.(0, 2))
r = await A.call('GET', '/users?status[$ne]=x'); ok('operator in query string is harmless', r.s === 200, r.b)

/* ---------------------------------------------------------------- block a customer */
await j('POST', '/auth/otp/send', { phone: '9811100003', app: 'user' })
const blk = (await j('POST', '/auth/otp/verify', { phone: '9811100003', app: 'user', code: '123456' })).b.data
r = await A.call('PATCH', `/users/${blk.user.id}/status`, { status: 'blocked', reason: 'Abuse' }); ok('admin blocks a customer', r.b.data?.status === 'blocked', r.b)
r = await j('GET', '/auth/me', null, T(blk.accessToken)); ok('blocked customer’s token stops working', r.s === 401 || r.s === 403, r.s)
r = await j('POST', '/auth/refresh', { refreshToken: blk.refreshToken }); ok('…and can’t refresh', r.s === 401)
r = await j('POST', '/auth/otp/send', { phone: '9811100003', app: 'user' }); ok('…or get a new sign-in code (told why)', r.s === 403 && r.b.code === 'ACCOUNT_BLOCKED', r.b)
r = await A.call('PATCH', `/users/${blk.user.id}/status`, { status: 'superuser' }); ok('invalid status refused', r.s === 422)

/* ---------------------------------------------------------------- settings & bootstrap */
r = await A.call('GET', '/settings'); ok('settings with groups', r.s === 200 && r.b.data, r.b)
r = await A.call('PATCH', '/settings', { values: { 'lab.slotCapacity': 0 } }); ok('out-of-range setting refused', r.s === 422, r.b)
r = await A.call('PATCH', '/settings', { values: { 'no.such.key': 1 } }); ok('unknown setting refused', r.s === 422 || r.s === 400, r.b)
r = await A.call('PATCH', '/settings', { values: { 'service.lab.enabled': false } }); ok('switch lab service off', r.s === 200, r.b)
r = await j('GET', '/public/bootstrap?app=user'); ok('apps see it off', r.b.data?.services?.lab === false, r.b.data?.services)
const cust = (await (async () => { await j('POST', '/auth/otp/send', { phone: '9811100004', app: 'user' }); return (await j('POST', '/auth/otp/verify', { phone: '9811100004', app: 'user', code: '123456' })).b.data })())
r = await j('POST', '/app/lab/bookings', { items: ['t1'], slotDate: '2099-01-01', slot: 's1', patient: { name: 'Asha Verma' }, address: { line: '12 Barakhamba Road', city: 'New Delhi' } }, T(cust.accessToken)); ok('booking refused while switched off', r.s === 503 && r.b.code === 'SERVICE_OFF', r.b)
await A.call('PATCH', '/settings', { values: { 'service.lab.enabled': true } })
r = await j('GET', '/public/bootstrap?app=driver'); ok('driver bootstrap has only public driver settings', r.s === 200 && !Object.keys(r.b.data.settings).some((k) => k.startsWith('membership.')), Object.keys(r.b.data?.settings || {}))

/* ---------------------------------------------------------------- content */
r = await A.call('POST', '/zones', { name: 'Test CP', city: 'New Delhi', pincodes: ['110001', '110001', '110002'], services: ['lab', 'medicine'] }); ok('zone created (duplicate pincodes merged)', r.s === 201 && r.b.data.pincodes.length === 2, r.b)
r = await A.call('POST', '/zones', { name: 'Bad', city: 'X', pincodes: ['12'] }); ok('bad pincode refused', r.s === 422)
r = await j('GET', '/public/serviceability?pincode=110002'); ok('serviceability: served', r.b.data?.served === true && r.b.data.services.includes('lab'), r.b)
r = await j('GET', '/public/serviceability?pincode=999999'); ok('serviceability: not served', r.b.data?.served === false)
r = await A.call('POST', '/banners', { title: 'Lab week', apps: ['user'], placement: 'home' }); ok('banner created', r.s === 201, r.b)
r = await j('GET', '/public/banners?app=user'); ok('user app sees banner', r.b.data?.some((x) => x.title === 'Lab week'), r.b)
r = await j('GET', '/public/banners?app=driver'); ok('driver app doesn’t', !r.b.data?.some((x) => x.title === 'Lab week'))
r = await A.call('POST', '/faqs', { audience: 'web', category: 'general', categoryLabel: 'General', question: 'Is it 24/7?', answer: 'Yes, ambulances are.' }); ok('FAQ created', r.s === 201, r.b)
r = await j('GET', '/public/faqs?audience=web'); ok('website sees FAQ', JSON.stringify(r.b).includes('Is it 24/7?'), r.b)
r = await A.call('POST', '/legal-pages', { slug: 'test-terms', title: 'Test terms', sections: [] }); ok('legal page created', r.s === 201, r.b)
r = await j('GET', '/public/legal/test-terms'); ok('website sees legal page', r.b.data?.title === 'Test terms', r.b)
r = await A.call('POST', '/faqs', { audience: 'web', category: 'BAD KEY', categoryLabel: 'x', question: 'q?', answer: 'a' }); ok('FAQ validation', r.s === 422)

/* ---------------------------------------------------------------- website enquiries */
const form = { name: 'Ravi Kumar', phone: '9811100005', topic: 'general', message: 'Please call me about membership plans.' }
r = await j('POST', '/public/enquiries/contact', { ...form, website: 'http://spam.example' }); ok('honeypot catches bots', r.s === 400 && r.b.code === 'SPAM_HONEYPOT', r.b)
r = await j('POST', '/public/enquiries/contact', { ...form, formStartedAt: Date.now() }); ok('too-fast submit refused', r.s === 400 && r.b.code === 'SPAM_TOO_FAST', r.b)
r = await j('POST', '/public/enquiries/contact', { ...form, message: 'short' }); ok('enquiry validation', r.s === 422, r.b)
r = await j('POST', '/public/enquiries/contact', { ...form, formStartedAt: Date.now() - 10000 }); ok('real enquiry accepted', r.s === 201 || r.s === 200, r.b)
r = await A.call('GET', '/enquiries?search=Ravi'); ok('enquiry in admin inbox', r.b.data?.some((x) => JSON.stringify(x).includes('Ravi Kumar')), r.b)

/* ---------------------------------------------------------------- catalogue */
r = await A.call('POST', '/catalog/lab-tests', { code: 'tx1', name: 'Test panel', price: 600, mrp: 500 }); ok('price above MRP refused', r.s === 422 && r.b.fieldErrors?.price, r.b)
r = await A.call('POST', '/catalog/lab-tests', { code: 'tx1', name: 'Test panel', price: 400, mrp: 500, includes: ['Sugar'] }); ok('lab test created', r.s === 201, r.b)
const tx = r.b.data
r = await A.call('POST', '/catalog/lab-tests', { code: 'tx1', name: 'Duplicate', price: 1, mrp: 1 }); ok('duplicate code refused', r.s === 409 || r.s === 422, r.b)
r = await A.call('GET', '/catalog/no-such-list'); ok('unknown catalogue 404', r.s === 404)
r = await j('GET', '/public/catalog/lab-tests'); ok('public catalogue shows it', r.b.data?.some((x) => (x.id ?? x.code) === 'tx1'), r.b.data?.length)
r = await A.call('PUT', `/catalog/lab-tests/${tx.id}`, { ...tx, active: false, id: undefined, _id: undefined }); ok('switched off', r.s === 200, r.b)
r = await j('GET', '/public/catalog/lab-tests'); ok('hidden from apps when off', !r.b.data?.some((x) => (x.id ?? x.code) === 'tx1'))
r = await j('GET', '/public/catalog'); ok('catalogue snapshot (all lists)', r.s === 200 && Object.keys(r.b.data).length >= 10, Object.keys(r.b.data || {}))
r = await A.call('POST', '/catalog/doctors', { code: 'dx1', name: 'Dr. Test', specialty: 'nope', feeClinic: 500 }); ok('doctor with unknown specialty refused', r.s === 422, r.b)

/* ---------------------------------------------------------------- media */
let fd = new FormData(); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'banner.png')
r = await A.call('POST', '/media', null, { raw: fd }); ok('image uploaded', r.s === 201 && r.b.data?.url, r.b)
const url = r.b.data?.url
r = await fetch(url?.startsWith('http') ? url : ORIGIN + url); ok('image served publicly', r.status === 200 && r.headers.get('content-type') === 'image/png', r.status)
fd = new FormData(); fd.append('file', new Blob(['<svg onload=alert(1)>'], { type: 'image/png' }), 'evil.png')
r = await A.call('POST', '/media', null, { raw: fd }); ok('fake image (script) refused', r.s === 422, r.b)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0)
