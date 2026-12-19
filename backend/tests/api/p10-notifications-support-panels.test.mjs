// Phase 10: notifications (events, dedupe, templates, broadcast), support tickets, reports + CSV, lab & blood-bank panels.
const B = (process.env.API_ORIGIN || 'http://localhost:5099') + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
/** A cookie-jar per admin login. */
function adminSession() {
  const jar = {}
  const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
  const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ')
  const call = async (m, p, b, raw) => { const r = await fetch(B + '/admin' + p, { method: m, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' }, body: raw ?? (b ? JSON.stringify(b) : undefined) }); save(r.headers); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body, h: r.headers } }
  return { call, login: (email, password) => call('POST', '/auth/login', { email, password }) }
}
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body } }
const signIn = async (phone, app) => { await j('POST', '/auth/otp/send', { phone, app }); return (await j('POST', '/auth/otp/verify', { phone, app, code: '123456' })).b.data.accessToken }
const T = (t) => ({ Authorization: 'Bearer ' + t })
const ADDR = { line: '12 Barakhamba Road, Connaught Place', area: 'CP', city: 'New Delhi', pincode: '110001' }
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

const A = adminSession(); await A.login('admin@lifeline360.in', 'Admin@123456')
const cust = await signIn('9855555901', 'user'), drv = await signIn('9800000001', 'driver')

// ---- notifications from booking events
let r = await j('POST', '/app/lab/bookings', { items: ['t1'], slotDate: day(1), slot: 's2', patient: { name: 'Asha Verma' }, address: ADDR }, T(cust)); const L = r.b.data
await A.call('POST', `/bookings/lab/${L.id}/assign`, { name: 'Sunil Phlebo', phone: '9811122233' })
await A.call('POST', `/bookings/lab/${L.id}/assign`, { name: 'Sunil Phlebo', phone: '9811122233' }) // same status again
await sleep(300)
r = await j('GET', '/me/notifications', null, T(cust)); let inbox = r.b.data || []
ok('booking event lands in the inbox', inbox.some((n) => n.title === 'Collection agent assigned' && n.body.includes('Sunil Phlebo') && n.ref?.type === 'lab'), inbox)
ok('same status notifies only once', inbox.filter((n) => n.title === 'Collection agent assigned').length === 1)
ok('unread count', r.b.meta?.unread >= 1, r.b.meta)
r = await j('GET', '/me/notifications', null, T(drv)); ok('driver app doesn’t see customer notices', !(r.b.data || []).some((n) => n.title === 'Collection agent assigned'))
r = await j('POST', '/me/notifications/read', {}, T(cust)); r = await j('GET', '/me/notifications', null, T(cust)); ok('mark all read', r.b.meta.unread === 0)

// templates
r = await A.call('GET', '/notification-templates'); const tpl = r.b.data?.find((t) => t.key === 'lab.sample_collected')
ok('templates listed with send counts', r.s === 200 && tpl && r.b.meta.pushEnabled === false && r.b.data.find((t) => t.key === 'lab.agent_assigned').sent30d >= 1, r.b.meta)
r = await A.call('PUT', '/notification-templates/lab.sample_collected', { title: 'Sample on its way ({{code}})', body: 'Thanks! Report in 24 h.', active: true, push: false }); ok('template edited', r.s === 200, r.b)
await A.call('POST', `/bookings/lab/${L.id}/collected`); await sleep(300)
r = await j('GET', '/me/notifications', null, T(cust)); ok('edited template text used', r.b.data?.[0]?.title === `Sample on its way (${L.code})` && r.b.data[0].body === 'Thanks! Report in 24 h.', r.b.data?.[0])
await A.call('PUT', '/notification-templates/lab.cancelled', { title: 'x', body: 'y', active: false, push: false })
await A.call('POST', `/bookings/lab/${L.id}/cancel`, { reason: 'Testing switch-off' }); await sleep(300)
r = await j('GET', '/me/notifications', null, T(cust)); ok('switched-off template sends nothing', !r.b.data.some((n) => n.title === 'x'))
r = await A.call('DELETE', '/notification-templates/lab.cancelled'); ok('template reset', r.s === 200)
r = await A.call('PUT', '/notification-templates/nope', { title: 'Hello', body: 'World', active: true, push: true }); ok('unknown template 404', r.s === 404)

// broadcast
r = await A.call('POST', '/campaigns/preview', { audience: 'drivers' }); const n = r.b.data?.recipients
ok('broadcast preview counts approved drivers', n >= 4, r.b)
r = await A.call('POST', '/campaigns', { title: 'Road closure', body: 'MG Road closed tonight — use Ring Road.', audience: 'drivers', push: true }); ok('broadcast sent', r.s === 201 && r.b.data.recipients === n, r.b)
r = await j('GET', '/me/notifications', null, T(drv)); ok('driver receives broadcast', r.b.data?.some((x) => x.title === 'Road closure'))
r = await j('GET', '/me/notifications', null, T(cust)); ok('customer doesn’t', !r.b.data.some((x) => x.title === 'Road closure'))
r = await A.call('POST', '/campaigns', { title: 'x', body: 'y', audience: 'aliens' }); ok('bad audience refused', r.s === 422)
r = await j('POST', '/me/devices', { fcmToken: 'f'.repeat(40), platform: 'android', appVersion: '1.0.0' }, T(cust)); ok('device registered for push', r.s === 200)

// ---- support
r = await j('POST', '/me/support/tickets', { category: 'payment', subject: 'Charged twice', message: 'I was charged twice for LL-L-12345', booking: { service: 'lab', id: L.id, code: L.code } }, T(cust)); const TK = r.b.data
ok('ticket created', r.s === 201 && TK.code.startsWith('LL-T-') && TK.status === 'open', r.b)
r = await j('POST', '/me/support/tickets', { subject: 'x', message: 'y' }, T(cust)); ok('validation on short subject', r.s === 422)
r = await A.call('GET', '/support/tickets?status=active'); ok('admin sees ticket', r.b.data?.some((t) => t.id === TK.id && t.unreadForStaff), r.b)
r = await A.call('POST', `/support/tickets/${TK.id}/reply`, { message: 'Sorry! Refund of ₹299 started — 5–7 days.' }); ok('staff reply → waiting for customer', r.b.data?.status === 'waiting_customer', r.b)
r = await j('GET', '/me/support/tickets', null, T(cust)); ok('customer sees unread reply', r.b.data?.[0]?.unread === true && r.b.data[0].messages.length === 2)
r = await j('GET', '/me/notifications', null, T(cust)); ok('reply also in inbox', r.b.data.some((x) => x.title === `Reply on ${TK.code}`))
r = await j('POST', `/me/support/tickets/${TK.id}/reply`, { message: 'Thanks, got it.' }, T(cust)); ok('customer reply reopens', r.b.data?.status === 'open')
r = await A.call('PATCH', `/support/tickets/${TK.id}`, { status: 'closed', priority: 'high' }); ok('admin closes', r.b.data?.status === 'closed')
r = await j('POST', `/me/support/tickets/${TK.id}/reply`, { message: 'One more thing' }, T(cust)); ok('closed ticket refuses replies', r.s === 409)
r = await j('POST', `/me/support/tickets/${TK.id}/rate`, { rating: 5 }, T(cust)); ok('rate support', r.b.data?.rating === 5)
const other = await signIn('9855555902', 'user'); r = await j('GET', `/me/support/tickets/${TK.id}`, null, T(other)); ok('others can’t read a ticket', r.s === 404)

// ---- reports
r = await A.call('GET', `/reports/summary?from=${day(-1)}&to=${day(1)}`); const rep = r.b.data
ok('report summary', r.s === 200 && rep.bookings.find((b) => b.service === 'lab')?.total >= 1 && typeof rep.totals.collected === 'number', r.b)
r = await A.call('GET', `/reports/summary?from=${day(1)}&to=${day(-1)}`); ok('bad range refused', r.s === 422)
r = await A.call('GET', `/reports/export/bookings-lab?from=${day(-1)}&to=${day(1)}`)
ok('CSV export', r.s === 200 && r.h.get('content-type').startsWith('text/csv') && r.b.includes(L.code) && r.b.split('\n')[0].includes('Code'), String(r.b).slice(0, 200))
r = await A.call('GET', '/reports/export/nope'); ok('unknown dataset 404', r.s === 404)

// ---- blood bank panel
const roles = (await A.call('GET', '/roles')).b.data
const roleId = (k) => (roles.find((x) => x.key === k)?.id ?? roles.find((x) => x.key === k)?._id)
r = await A.call('POST', '/staff', { name: 'Rotary Desk', email: 'rotary@bank.test', password: 'Bank@123456789', role: roleId('blood_bank_staff'), scope: { kind: 'blood_bank', code: 'b1' } })
ok('blood bank login created with scope', r.s === 201 && r.b.data.scope?.name === 'Rotary Blood Centre', r.b)
r = await A.call('POST', '/staff', { name: 'Bad', email: 'bad@bank.test', password: 'Bank@123456789', role: roleId('blood_bank_staff'), scope: { kind: 'blood_bank', code: 'zz' } }); ok('unknown bank refused', r.s === 422)
const B1 = (await j('POST', '/app/blood/requests', { bank: 'b1', group: 'O+', component: 'Whole blood', units: 2, urgency: 'Critical', patient: 'Mohan Lal', hospital: 'Kalindi Care', contactPhone: '9855555901' }, T(cust))).b.data
const B2 = (await j('POST', '/app/blood/requests', { bank: 'b2', group: 'O+', component: 'Whole blood', units: 1, patient: 'Mohan Lal', hospital: 'Kalindi Care', contactPhone: '9855555901' }, T(cust))).b.data
const BB = adminSession(); r = await BB.login('rotary@bank.test', 'Bank@123456789'); ok('bank staff signs in', r.s === 200, r.b)
r = await BB.call('GET', '/panel/blood/requests'); ok('sees only own bank’s requests', r.b.data?.some((x) => x.id === B1.id) && !r.b.data.some((x) => x.id === B2.id) && r.b.meta.pending >= 1, r.b)
r = await BB.call('GET', `/panel/blood/requests/${B2.id}`); ok('other bank’s request is 404', r.s === 404)
r = await BB.call('POST', `/panel/blood/requests/${B2.id}/respond`, { decision: 'accept' }); ok('can’t answer for another bank', r.s === 404)
r = await BB.call('GET', '/bookings/blood'); ok('HQ booking pages closed to bank staff', r.s === 403)
r = await BB.call('GET', '/dashboard'); ok('dashboard closed to bank staff', r.s === 403)
r = await BB.call('GET', '/panel/blood/stock'); const before = r.b.data?.stock?.['O+']
ok('own stock', typeof before === 'number' && r.b.data.name === 'Rotary Blood Centre', r.b)
r = await BB.call('POST', `/panel/blood/requests/${B1.id}/respond`, { decision: 'accept', note: 'Counter 2', reserveHours: 3 }); ok('bank accepts', r.b.data?.status === 'accepted', r.b)
r = await BB.call('GET', '/panel/blood/stock'); ok('stock reduced', r.b.data.stock['O+'] === before - 2)
r = await BB.call('PUT', '/panel/blood/stock', { stock: { 'AB-': 4, 'O+': 40 } }); ok('bank updates stock', r.b.data?.stock?.['AB-'] === 4 && r.b.data.stock['O+'] === 40, r.b)
r = await BB.call('PUT', '/panel/blood/stock', { stock: { 'O+': -3 } }); ok('negative stock refused', r.s === 422)
r = await j('GET', '/public/catalog'); const pub = (r.b.data['blood-banks'] || r.b.data.bloodBanks).find((x) => x.id === 'b1' || x.code === 'b1')
// Customers are told which groups a bank holds, never how many units: the
// counts stay in this panel and the admin panel.
ok('apps see the group the bank has just stocked', pub?.groups?.includes('AB-'), pub?.groups)
ok('apps are not sent the unit counts', pub?.stock === undefined, Object.keys(pub || {}).join(','))
r = await j('GET', '/me/notifications', null, T(cust)); ok('customer notified of reservation', r.b.data.some((x) => x.title === 'Blood units reserved'))
r = await A.call('GET', '/panel/blood/requests'); ok('HQ admin without a bank can’t use the bank panel', r.s === 403)

// ---- lab panel
r = await A.call('POST', '/staff', { name: 'Metro Lab Desk', email: 'metro@lab.test', password: 'Lab@1234567890', role: roleId('lab_staff'), scope: { kind: 'lab', code: 'lab2' } }); ok('lab login created', r.s === 201, r.b)
const L2 = (await j('POST', '/app/lab/bookings', { items: ['l2'], slotDate: day(2), slot: 's1', patient: { name: 'Asha Verma', age: 54 }, address: ADDR }, T(cust))).b.data
await A.call('POST', `/bookings/lab/${L2.id}/assign`, { name: 'Sunil Phlebo', phone: '9811122233' })
const LB = adminSession(); await LB.login('metro@lab.test', 'Lab@1234567890')
r = await LB.call('GET', '/panel/lab/bookings'); ok('nothing until a sample is sent to the lab', !(r.b.data || []).some((x) => x.id === L2.id), r.b)
await A.call('POST', `/bookings/lab/${L2.id}/collected`)
r = await A.call('POST', `/bookings/lab/${L2.id}/send-to-lab`, { code: 'lab2' }); ok('HQ sends sample to Metro', r.b.data?.lab?.code === 'lab2', r.b)
r = await LB.call('GET', '/panel/lab/bookings?status=active'); const row = r.b.data?.find((x) => x.id === L2.id)
ok('lab sees it (no phone/address)', row && !JSON.stringify(row).includes('98555') && !JSON.stringify(row).includes('Barakhamba'), r.b)
r = await LB.call('POST', `/panel/lab/bookings/${L2.id}/processing`); ok('lab marks processing', r.b.data?.status === 'processing', r.b)
const fd = new FormData(); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'r.png'); fd.append('note', 'Normal')
r = await LB.call('POST', `/panel/lab/bookings/${L2.id}/report`, null, fd); ok('lab uploads report', r.b.data?.status === 'report_ready' && r.b.data.report, r.b)
r = await j('GET', `/app/lab/bookings/${L2.id}/report-link`, null, T(cust)); ok('customer can open it', r.s === 200)
r = await LB.call('GET', `/panel/lab/bookings/${L.id}`); ok('lab can’t see bookings not sent to it', r.s === 404)
r = await LB.call('GET', '/panel/blood/stock'); ok('lab staff can’t use the bank panel', r.s === 403)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0)
