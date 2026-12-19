// Pricing: whatever the admin changes (fares, prices, charges, discounts, commission) is what customers are
// quoted and partners are paid from then on, while bookings already made keep the price they were made at.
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
const ADDR = { line: '12 Barakhamba Road, Connaught Place', area: 'CP', city: 'New Delhi', pincode: '110001', location: { lat: 28.6315, lng: 77.2167 } }
const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d) }
const weekday = (n) => { const d = new Date(); d.setDate(d.getDate() + n); while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1); return ymd(d) }
const at = (daysAhead, hour) => { const d = new Date(); d.setDate(d.getDate() + daysAhead); d.setHours(hour, 0, 0, 0); return d.toISOString() }
const PATIENT = { name: 'Asha Verma', age: 54, gender: 'Female', relation: 'Self' }
await j('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })
const cust = await signIn('9855555181', 'user')

const row = async (resource, code) => (await A('GET', `/catalog/${resource}?limit=200`)).b.data.find((x) => x.code === code)
/** What the admin's edit form does: the whole row with the changed prices. */
const edit = async (resource, code, patch) => { const cur = await row(resource, code); return A('PUT', `/catalog/${resource}/${cur.id}`, { ...cur, ...patch }) }
const settings = (values) => A('PATCH', '/settings', { values })
const commission = async (service, percent) => { const rule = (await A('GET', '/commission-rules')).b.data.find((x) => x.service === service && !x.partner); return rule ? A('PUT', `/commission-rules/${rule.id}`, { service, percent, active: true }) : A('POST', '/commission-rules', { service, percent }) }
const snapshot = async () => (await j('GET', '/public/catalog')).b.data
const listed = async (list, id) => (await snapshot())[list].find((x) => x.id === id)
const poll = async (fn) => { for (let i = 0; i < 40; i++) { const x = await fn(); if (x) return x; await sleep(200) } return null }

// ---------- the apps are never handed an old price list
let r = await fetch(`${B}/public/catalog`); ok('catalogue is re-checked on every load', r.headers.get('cache-control') === 'no-cache' && r.headers.get('etag'), r.headers.get('cache-control'))
const tag = r.headers.get('etag')
r = await fetch(`${B}/public/catalog`, { headers: { 'If-None-Match': tag, 'Cache-Control': 'max-age=0' } }); ok('unchanged catalogue costs nothing (304)', r.status === 304, r.status)
r = await fetch(`${B}/public/bootstrap?app=user`); ok('charges are re-checked on every load', r.headers.get('cache-control') === 'no-cache')

// ---------- ambulance fares
const HOSPITAL = 'kalindi-care'
const estimate = async () => (await j('POST', '/app/ambulance/estimate', { hospital: HOSPITAL, pickupLocation: ADDR.location }, T(cust))).b.data.types.find((x) => x.code === 'als' || x.id === 'als')
r = await edit('ambulance-types', 'als', { baseFare: 500, perKm: 50, fareMin: 0, fareMax: 0 }); ok('admin sets base + per km', r.s === 200, r.b)
const e1 = await estimate()
ok('distance now counts towards the fare', e1.estimate > 500, e1)
const shown = (await j('POST', '/app/ambulance/estimate', { hospital: HOSPITAL, pickupLocation: ADDR.location }, T(cust))).b.data
ok('fare = base + shown km × rate, exactly', e1.estimate === Math.round(500 + 50 * shown.distanceKm), { e1, km: shown.distanceKm })
await edit('ambulance-types', 'als', { baseFare: 500, perKm: 100, fareMin: 0, fareMax: 0 }); const e2 = await estimate()
ok('doubling the per-km rate doubles the distance part', Math.abs((e2.estimate - 500) - 2 * (e1.estimate - 500)) <= 1, { e1, e2 })
await edit('ambulance-types', 'als', { baseFare: 500, perKm: 100, fareMin: 9000, fareMax: 0 }); ok('minimum fare applies', (await estimate()).estimate === 9000)
await edit('ambulance-types', 'als', { baseFare: 500, perKm: 100, fareMin: 0, fareMax: 600 }); ok('maximum fare applies', (await estimate()).estimate === 600)
r = await edit('ambulance-types', 'als', { baseFare: 900, perKm: 10, fareMin: 0, fareMax: 600 }); ok('maximum below the base fare refused', r.s === 422 && r.b.fieldErrors?.fareMax, r.b)
await edit('ambulance-types', 'als', { baseFare: 500, perKm: 100.5, fareMin: 0, fareMax: 0 }); ok('per-km rate may have paise; the fare is whole rupees', Number.isInteger((await estimate()).estimate))
await edit('ambulance-types', 'als', { baseFare: 500, perKm: 100, fareMin: 0, fareMax: 0 })

// a trip already booked keeps its fare when the price changes mid-trip; commission follows the admin's rate
for (const x of (await A('GET', '/commission-rules?limit=100')).b.data.filter((y) => y.service === 'ambulance' && y.partner)) await A('DELETE', `/commission-rules/${x.id}`) // rates other suites gave this driver
await commission('ambulance', 25)
const drv = await signIn('9800000001', 'driver')
await j('POST', '/driver/status', { online: true }, T(drv)); await j('POST', '/driver/location', { lat: 28.633, lng: 77.219 }, T(drv))
r = await j('POST', '/app/ambulance/bookings', { ambulanceType: 'als', hospital: HOSPITAL, pickup: { address: 'Pricing test, CP', location: ADDR.location } }, T(cust)); const t1 = r.b.data
ok('customer is charged what was quoted', t1?.fare?.estimate === e2.estimate, r.b)
const offer = await poll(async () => (await j('GET', '/driver/state', null, T(drv))).b.data.offer)
ok('driver sees their share after the new commission', offer?.fare?.driverShare === t1.fare.estimate - Math.floor(t1.fare.estimate * 0.25) && offer.fare.commissionPercent === 25, offer?.fare)
await j('POST', `/driver/offers/${t1.id}/accept`, null, T(drv))
await edit('ambulance-types', 'als', { baseFare: 5000, perKm: 900, fareMin: 0, fareMax: 0 })
for (let i = 0; i < 3; i++) await j('POST', `/driver/trips/${t1.id}/advance`, {}, T(drv))
r = await j('POST', `/driver/trips/${t1.id}/advance`, { paymentCollected: true }, T(drv)); const f = r.b.data?.fare
ok('trip under way keeps its booked fare', f?.final === t1.fare.estimate, f)
ok('and its bill is split at the booked prices', f?.breakdown?.base === 500 && f.breakdown.base + f.breakdown.distance === f.final, f)
r = await j('GET', '/driver/earnings', null, T(drv)); ok('driver app is told the commission', r.b.data.commissionPercent === 25, r.b.data.commissionPercent)
await j('POST', '/driver/status', { online: false }, T(drv))

// ---------- medicines: price, delivery charge, free-delivery limit, commission
const cart = async (qty = 1) => (await j('POST', '/app/medicine/cart', { items: [{ medicine: 'm1', qty }] }, T(cust))).b.data.totals
r = await edit('medicines', 'm1', { price: 40, mrp: 50 }); ok('admin changes a medicine price', r.s === 200, r.b)
ok('app catalogue shows it', (await listed('medicines', 'm1')).price === 40)
ok('cart charges it', (await cart(2)).items === 80)
await settings({ 'medicine.deliveryFee': 45, 'medicine.freeDeliveryAbove': 200 })
ok('new delivery charge', (await cart(2)).deliveryFee === 45 && (await cart(2)).total === 125, await cart(2))
ok('free at the new limit', (await cart(5)).deliveryFee === 0)
await settings({ 'medicine.freeDeliveryAbove': 0 }); ok('limit 0 = delivery is never free', (await cart(20)).deliveryFee === 45)
r = (await j('GET', '/public/bootstrap?app=user')).b.data.settings; ok('apps are told the delivery charge', r['medicine.deliveryFee'] === 45 && r['medicine.freeDeliveryAbove'] === 0, r)
r = await settings({ 'medicine.deliveryFee': 12.5 }); ok('charges are whole rupees', r.s === 422 && r.b.fieldErrors?.['medicine.deliveryFee'], r.b)
r = await settings({ 'medicine.deliveryFee': '' }); ok('an emptied charge is not read as ₹0', r.s === 422, r.b)
r = await edit('medicines', 'm1', { price: 40.5, mrp: 50 }); ok('prices are whole rupees', r.s === 422 && r.b.fieldErrors?.price, r.b)

await commission('medicine', 20)
const shop = await signIn('9700000001', 'partner'); await j('POST', '/partner/vendor/store', { open: true }, T(shop))
const before = (await j('GET', '/partner/earnings', null, T(shop))).b.data; ok('pharmacy app is told the commission', before.commissionPercent === 20, before.commissionPercent)
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 5 }], address: ADDR, paymentMethod: 'cod' }, T(cust)); const o = r.b.data
ok('order placed at the shown total', o?.totals.total === 245, r.b)
await poll(async () => ((await j('GET', '/partner/vendor/orders', null, T(shop))).b.data || []).find((x) => x.id === o.id && x.status === 'new'))
await settings({ 'medicine.deliveryFee': 99 })
r = await j('POST', `/partner/vendor/orders/${o.id}/accept`, {}, T(shop)); ok('delivery charge raised after ordering doesn’t change the bill', r.b.data?.totals.total === 245 && r.b.data.status === 'packing', r.b)
await j('POST', `/partner/vendor/orders/${o.id}/ready`, null, T(shop))
const otp = (await j('GET', `/app/medicine/orders/${o.id}`, null, T(cust))).b.data.deliveryOtp
r = await j('POST', `/partner/vendor/orders/${o.id}/delivered`, { cashCollected: true, otp }, T(shop))
ok('commission is 20% of the medicines', r.b.data?.totals.commission === 40 && r.b.data.totals.commissionPercent === 20 && r.b.data.totals.vendorShare === 205, r.b.data?.totals)
r = (await j('GET', '/partner/earnings', null, T(shop))).b.data; ok('ledger: share earned, cash held', r.balance - before.balance === 205 - 245, r.balance)

// ---------- nursing
await commission('nursing', 30)
const svc = await row('nursing-services', 'n1')
r = await edit('nursing-services', 'n1', { packages: svc.packages.map((p, i) => (i ? p : { ...p, price: 1501 })) }); ok('admin changes a nursing price', r.s === 200, r.b)
ok('app shows it', (await listed('nursing-services', 'n1')).packages[0].price === 1501)
const nurse = await signIn('9600000001', 'partner')
r = (await j('GET', '/partner/caretaker/state', null, T(nurse))).b.data; const s1 = r.catalog.find((x) => x.id === 'n1')
ok('caretaker sees the price and their take-home', s1.rate === 1501 && s1.share === 1501 - Math.floor(1501 * 0.3) && r.commissionPercent === 30, s1)
r = await j('POST', '/app/nursing/bookings', { service: 'n1', package: svc.packages[0].code, startAt: at(3, 9), patient: PATIENT, address: ADDR }, T(cust)); ok('booking charges it', r.b.data?.amount === 1501, r.b)
await j('POST', `/app/nursing/bookings/${r.b.data.id}/cancel`, {}, T(cust))

// ---------- lab tests
await settings({ 'lab.collectionFee': 60 })
const test = await row('lab-tests', 'l2')
await edit('lab-tests', 'l2', { price: 850, mrp: Math.max(test.mrp || 0, 1000) })
r = (await j('POST', '/app/lab/price', { items: ['l2'] }, T(cust))).b.data?.totals; ok('lab price and collection charge', r?.total === 910, r)

// ---------- doctors, member discounts and free consultations
await edit('doctors', 'd1', { feeVideo: 700, feeClinic: 900 })
const D = weekday(2); const appoint = (mode, time) => j('POST', '/app/doctor/appointments', { doctor: 'd1', mode, date: D, time, patient: PATIENT }, T(cust))
r = await appoint('video', '10:00'); ok('video fee', r.b.data?.total === 700, r.b)
r = await appoint('clinic', '10:15'); ok('clinic fee', r.b.data?.total === 900, r.b)

const plan = await row('membership-plans', 'monthly')
r = await edit('membership-plans', 'monthly', { price: 0 }); ok('a plan can’t cost ₹0', r.s === 422 && r.b.fieldErrors?.price, r.b)
await edit('membership-plans', 'monthly', { price: plan.price + 50 })
r = await j('POST', '/app/membership', { plan: 'monthly' }, T(cust)); const m = r.b.data
const started = (await j('POST', '/app/payments/start', { service: 'membership', bookingId: m.id }, T(cust))).b.data
ok('membership is sold at the new price', started?.amount === plan.price + 50, started)
await j('POST', `/app/payments/${started.paymentId}/confirm`, { providerPaymentId: 'mock_pay_p18', signature: 'mock_success' }, T(cust))
await settings({ 'membership.labDiscountPercent': 25, 'membership.consultDiscountPercent': 100 })
r = (await j('POST', '/app/lab/price', { items: ['l2'] }, T(cust))).b.data.totals; ok('new member discount on lab tests', r.memberDiscount === Math.floor(850 * 0.25) && r.total === 850 - r.memberDiscount + 60, r)
r = await appoint('video', '10:30'); const free = r.b.data
ok('free consultation needs no payment', free?.total === 0 && free.payment?.status === 'paid', r.b)
r = await j('POST', '/app/payments/start', { service: 'doctor', bookingId: free.id }, T(cust)); ok('nothing is sent to the gateway for ₹0', r.s === 409, r.b)

// ---------- whose medicine price: the pharmacy's own until an admin sets one, then the admin's
await settings({ 'medicine.deliveryFee': 30, 'medicine.freeDeliveryAbove': 100 })
const stockRow = async (id) => (await j('GET', '/partner/vendor/catalogue', null, T(shop))).b.data.items.find((x) => x.id === id)
const restock = (id, price) => j('PUT', `/partner/vendor/catalogue/${id}`, { price, stock: 50, lowStockAt: 5, inStock: true }, T(shop))
const cat = (await j('GET', '/partner/vendor/catalogue', null, T(shop))).b.data.categories[0].id
r = await j('POST', '/partner/vendor/catalogue', { name: 'Pricing Test Syrup', maker: 'Test Labs', pack: '100 ml', category: cat, mrp: 200, price: 150, stock: 50, lowStockAt: 5, inStock: true, rx: false }, T(shop)); const own = r.b.data
ok('pharmacy sets the price of a medicine it adds', r.s === 201 && own.price === 150 && own.priceLocked === false, r.b)
await edit('medicines', own.id, { active: true })
ok('approving it at that price leaves the price with the pharmacy', (await stockRow(own.id)).priceLocked === false)
r = await restock(own.id, 140); ok('pharmacy changes its price', r.s === 200 && r.b.data.price === 140, r.b)
const pub = await listed('medicines', own.id)
ok('customers pay the new pharmacy price', pub.price === 140)
ok('who set the price stays internal', !('adminPrice' in pub) && !('addedBy' in pub), pub)
await edit('medicines', own.id, { price: 120 })
r = await stockRow(own.id); ok('admin sets a price: pharmacy sees it, locked', r.price === 120 && r.priceLocked === true, r)
r = await restock(own.id, 180); ok('pharmacy can still save stock, not the price', r.s === 200 && r.b.data.price === 120 && r.b.data.stock === 50, r.b)
ok('customers pay the admin price', (await listed('medicines', own.id)).price === 120)
await edit('medicines', own.id, { price: 130 }); ok('a later admin change applies too', (await listed('medicines', own.id)).price === 130 && (await stockRow(own.id)).price === 130)
ok('catalogue medicines are admin-priced', (await stockRow('m1')).priceLocked === true)
r = await restock('m1', 45); ok('a pharmacy can’t change them', r.b.data.price === 40 && (await listed('medicines', 'm1')).price === 40, r.b)
const buy = async (items) => { const x = (await j('POST', '/app/medicine/orders', { items, address: ADDR, paymentMethod: 'cod' }, T(cust))).b.data; await poll(async () => ((await j('GET', '/partner/vendor/orders', null, T(shop))).b.data || []).find((y) => y.id === x?.id && y.status === 'new')); return x }
const q = await buy([{ medicine: own.id, qty: 1 }])
r = await j('POST', `/partner/vendor/orders/${q.id}/accept`, { items: [{ medicine: own.id, price: 190, qty: 1 }, { medicine: 'm1', price: 50, qty: 1 }] }, T(shop))
ok('a quote can’t go above the set prices', r.b.data?.totals.items === 170, r.b)
await j('POST', `/app/medicine/orders/${q.id}/cancel`, { reason: 'test' }, T(cust))

// ---------- riders are paid when delivery is free, at the admin's amount
await commission('medicine_delivery', 10)
const riders = []; for (const n of [1, 2, 3]) riders.push(await signIn(`980500000${n}`, 'driver'))
for (const x of riders) await j('POST', '/delivery/status', { online: false }, T(x))
// An earlier suite may have left one of them in the middle of a job.
let rider; for (const x of riders) if (!(await j('GET', '/delivery/state', null, T(x))).b.data.job) { rider = x; break }
await j('POST', '/delivery/status', { online: true }, T(rider)); await j('POST', '/delivery/location', { lat: 28.633, lng: 77.218 }, T(rider))
// Going online can bring orders earlier suites left waiting; a rider busy with one isn't offered ours.
for (let i = 0, quiet = 0; i < 40 && quiet < 5; i++) { const x = (await j('GET', '/delivery/state', null, T(rider))).b.data?.offer; quiet = x ? 0 : quiet + 1; if (x) await j('POST', `/delivery/offers/${x.id}/decline`, { reason: 'clearing' }, T(rider)); await sleep(200) }
const offered = (code) => poll(async () => { const x = (await j('GET', '/delivery/state', null, T(rider))).b.data?.offer; if (x && x.orderCode !== code) await j('POST', `/delivery/offers/${x.id}/decline`, { reason: 'Not this one' }, T(rider)); return x?.orderCode === code ? x : null })
const carry = async (items, between) => {
  const x = await buy(items)
  await j('POST', `/partner/vendor/orders/${x.id}/accept`, {}, T(shop)); await j('POST', `/partner/vendor/orders/${x.id}/ready`, null, T(shop))
  const of = await offered(x.code); await between?.()
  await j('POST', `/delivery/offers/${of?.id}/accept`, {}, T(rider)); await j('POST', `/delivery/jobs/${of?.id}/pickup`, null, T(rider))
  const code = (await j('GET', `/app/medicine/orders/${x.id}`, null, T(cust))).b.data.deliveryOtp
  const done = await j('POST', `/delivery/jobs/${of?.id}/delivered`, { otp: code, cashCollected: true }, T(rider))
  const led = (await j('GET', '/partner/earnings', null, T(rider))).b.data.entries.filter((e) => e.bookingCode === x.code)
  return { x, of, done, earned: led.find((e) => e.kind === 'earning')?.amount, cash: led.find((e) => e.kind === 'cash_collected')?.amount }
}
await settings({ 'medicine.riderPayWhenFree': 50 })
let c = await carry([{ medicine: own.id, qty: 1 }], () => settings({ 'medicine.riderPayWhenFree': 80 }))
ok('delivery is free for the customer', c.x.totals.deliveryFee === 0 && c.x.totals.total === 130, c.x.totals)
ok('rider is offered the admin’s amount less commission', c.of?.earning === 45, c.of)
ok('a job already offered keeps its amount', c.earned === 45, c)
ok('rider hands over only what the customer paid', c.cash === -130, c.cash)
c = await carry([{ medicine: own.id, qty: 1 }]); ok('the next job pays the new amount', c.earned === 72, c)
c = await carry([{ medicine: 'm1', qty: 1 }]); ok('with a delivery fee the rider earns from the fee', c.x.totals.deliveryFee === 30 && c.earned === 27, c)
await j('POST', '/delivery/status', { online: false }, T(rider))

// ---------- the lab and Lifeline share the member discount, at the admin's split
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const upload = async (path, fields = {}) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.append(k, v); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'doc.png'); return fetch(B + path, { method: 'POST', headers: T(lab), body: fd }) }
const lab = await signIn('9722200091', 'lab')
await j('PUT', '/partner/profile', { displayName: 'Split Diagnostics', city: 'New Delhi', area: 'Connaught Place', details: { ownerName: 'Dr Meera Kapoor', pathologist: 'Dr Arjun Rao, MD', registrationNo: 'DL-CEA-2299', accreditation: 'NABL MC-5529', gstin: '', phone: '01123456780', email: 'split@example.com', address: '15 Janpath, Connaught Place', pincode: '110001', homeCollection: true, collectionRadiusKm: 12, slotCapacity: 5 } }, T(lab))
for (const [type, x] of [['cea', { number: 'DL-CEA-2299', expiryDate: day(400) }], ['pathologist', { number: 'DMC-88239' }], ['owner_id', { number: 'ABCDE1239F' }], ['lab_photo', {}]]) await upload(`/partner/documents/${type}`, x)
const labId = (await j('POST', '/partner/submit', {}, T(lab))).b.data?.partner.id
for (const t of ['cea', 'pathologist', 'owner_id', 'lab_photo']) await A('POST', `/partners/${labId}/documents/${t}/review`, { decision: 'approve' })
r = await A('POST', `/partners/${labId}/review`, { decision: 'approve' }); ok('lab approved', r.s === 200, r.b)
const exam = (await j('POST', '/lab/tests', { name: 'Split test', category: 'diabetes', price: 1000, mrp: 1200, sample: 'Blood' }, T(lab))).b.data
const helper = (await j('POST', '/lab/collectors', { name: 'Ravi', phone: '9811122291' }, T(lab))).b.data
await commission('lab', 20); await settings({ 'membership.labDiscountPercent': 25, 'membership.labDiscountLabShare': 40 })
const bookLab = async () => (await j('POST', '/app/lab/bookings', { items: [exam.code], slotDate: day(1), slot: 's1', patient: PATIENT, address: ADDR, paymentMethod: 'cash' }, T(cust))).b.data
const finishLab = async (b) => {
  await j('POST', `/lab/bookings/${b.id}/assign`, { collectorId: helper.id }, T(lab))
  for (const step of ['collected', 'processing', 'cash']) await j('POST', `/lab/bookings/${b.id}/${step}`, {}, T(lab))
  await upload(`/lab/bookings/${b.id}/report`, { note: 'ok' })
  return (await j('GET', '/lab/transactions', null, T(lab))).b.data.ledger.find((e) => e.kind === 'earning' && e.bookingCode === b.code)
}
const b1 = await bookLab(); ok('member pays 25% less', b1?.totals.memberDiscount === 250 && b1.totals.total === 1000 - 250 + (b1.totals.collectionFee || 0), b1)
const full = Math.floor((b1.totals.total + 250) * 0.2)
await settings({ 'membership.labDiscountLabShare': 100 })
r = (await j('GET', '/lab/transactions', null, T(lab))).b.data; ok('lab panel is told the split', r.discountLabShare === 100, r.discountLabShare)
let e = await finishLab(b1); ok('lab bears 40% of the discount, Lifeline 60%, as booked', e?.commission === full - 150 && e.amount === b1.totals.total - e.commission, e)
e = await finishLab(await bookLab()); ok('new booking: the lab bears it all', e?.commission === full, e)
await settings({ 'membership.labDiscountLabShare': 0 })
e = await finishLab(await bookLab()); ok('0%: Lifeline bears it all, topping the lab up', e?.commission === full - 250 && e.amount === b1.totals.total + 250 - full, e)
r = await settings({ 'membership.labDiscountLabShare': 101 }); ok('more than 100% refused', r.s === 422, r.b)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0)
