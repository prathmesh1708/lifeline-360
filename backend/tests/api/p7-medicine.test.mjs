// Phase 7: medicine orders — routing, accept/quote/reject, timeout, delivery, ledger, COD + online pay, admin, files.
const B = (process.env.API_ORIGIN || 'http://localhost:5099') + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const jar = {}
const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
const ck = () => Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ')
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); save(r.headers); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body, ct: r.headers.get('content-type') } }
const A = (m, p, b) => j(m, '/admin' + p, b, { Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' })
const signIn = async (phone, app) => { await j('POST', '/auth/otp/send', { phone, app }); return (await j('POST', '/auth/otp/verify', { phone, app, code: '123456' })).b.data.accessToken }
const T = (t) => ({ Authorization: 'Bearer ' + t })
const ADDR = { line: '12 Barakhamba Road, Connaught Place', area: 'CP', city: 'New Delhi', pincode: '110001', location: { lat: 28.6315, lng: 77.2167 } }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

await j('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })
const cust = await signIn('9855555501', 'user'), other = await signIn('9855555502', 'user')
const v1 = await signIn('9700000001', 'partner'), v2 = await signIn('9700000002', 'partner'), v4 = await signIn('9700000004', 'partner'), v5 = await signIn('9700000005', 'partner')
const waitOffer = async (tok, id) => { for (let i = 0; i < 25; i++) { const l = (await j('GET', '/partner/vendor/orders', null, T(tok))).b.data || []; const o = l.find((x) => x.id === id && x.status === 'new'); if (o) return o; await sleep(200) } return null }

// cart + validation
let r = await j('POST', '/app/medicine/cart', { items: [{ medicine: 'm1', qty: 2 }, { medicine: 'm2', qty: 1 }] }, T(cust))
ok('cart priced from catalogue', r.s === 200 && r.b.data.totals.items === 31 * 2 + 42, r.b)
ok('delivery fee under free threshold', r.b.data?.totals.deliveryFee === 30, r.b.data?.totals)
r = await j('POST', '/app/medicine/cart', { items: [{ medicine: 'nope', qty: 1 }] }, T(cust)); ok('unknown medicine rejected', r.s === 422 || r.s === 404, r)
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm4', qty: 1 }], address: ADDR }, T(cust)); ok('Rx item needs a prescription', r.s === 422 && r.b.fieldErrors?.prescriptionFileId, r.b)
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 1 }], address: { ...ADDR, line: '' } }, T(cust)); ok('address required', r.s === 422, r.b)

// prescription upload
const fd = new FormData(); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'rx.png')
r = await fetch(B + '/app/medicine/prescriptions', { method: 'POST', headers: T(cust), body: fd }); const up = await r.json()
ok('prescription uploaded', r.status === 201 && up.data.fileId, up); const rxFile = up.data?.fileId
const fd2 = new FormData(); fd2.append('file', new Blob(['hello'], { type: 'image/png' }), 'fake.png')
r = await fetch(B + '/app/medicine/prescriptions', { method: 'POST', headers: T(cust), body: fd2 }); ok('fake image rejected', r.status === 422, r.status)
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm4', qty: 1 }], address: ADDR, prescriptionFileId: rxFile }, T(other)); ok('someone else’s prescription refused', r.s === 422, r.b)

// order 1: Rx + edits → quote → approve → ready → delivered (COD)
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 2 }, { medicine: 'm2', qty: 1 }, { medicine: 'm4', qty: 1 }], address: ADDR, paymentMethod: 'cod', prescriptionFileId: rxFile }, T(cust))
ok('order created', r.s === 201 && r.b.data.code?.startsWith('LL-M-'), r.b); const o1 = r.b.data
let off = await waitOffer(v1, o1.id); ok('offered to the nearest pharmacy with most items (V1)', Boolean(off), 'no offer')
ok('vendor sees first name only, no phone', off && !JSON.stringify(off).includes('98555'), off)
ok('vendor sees accept deadline', Boolean(off?.acceptBy))
r = await j('GET', '/partner/vendor/orders', null, T(v2)); ok('other pharmacy not offered at the same time', !(r.b.data || []).some((x) => x.id === o1.id), r.b)
r = await fetch(`${B}/partner/vendor/orders/${o1.id}/prescription`, { headers: T(v1) }); ok('offered pharmacy can open the prescription', r.status === 200 && r.headers.get('content-type').includes('image'), r.status)
r = await fetch(`${B}/partner/vendor/orders/${o1.id}/prescription`, { headers: T(v2) }); ok('other pharmacy can’t', r.status === 404, r.status)
r = await j('POST', `/partner/vendor/orders/${o1.id}/accept`, {}, T(v5)); ok('unapproved pharmacy blocked', r.s === 403, r.b)
r = await j('POST', `/partner/vendor/orders/${o1.id}/accept`, { items: [{ medicine: 'm2', unavailable: true }, { medicine: 'm1', price: 28 }] }, T(v1))
ok('accept with changes → quote sent', r.s === 200 && r.b.data.status === 'quote_sent', r.b)
r = await j('GET', `/app/medicine/orders/${o1.id}`, null, T(cust)); const q = r.b.data
ok('customer sees revised total', q.totals.items === 28 * 2 + 47 && q.totals.total === q.totals.items + q.totals.deliveryFee, q.totals)
ok('customer doesn’t see commission', q.totals.commission === undefined)
r = await j('POST', `/app/medicine/orders/${o1.id}/quote`, { accept: true }, T(other)); ok('other customer can’t approve', r.s >= 400, r.s)
r = await j('POST', `/app/medicine/orders/${o1.id}/quote`, { accept: true }, T(cust)); ok('customer approves quote → packing', r.b.data?.status === 'packing', r.b)
r = await j('POST', `/partner/vendor/orders/${o1.id}/delivered`, { otp: '0000' }, T(v1)); ok('can’t deliver before ready', r.s === 409 || r.s === 400, r.s)
r = await j('POST', `/partner/vendor/orders/${o1.id}/ready`, null, T(v1)); ok('ready', r.b.data?.status === 'ready', r.b)
r = await j('GET', `/app/medicine/orders/${o1.id}`, null, T(cust)); const otp1 = r.b.data.deliveryOtp
ok('customer sees 4-digit delivery code once ready', /^\d{4}$/.test(otp1 || ''), r.b.data)
r = await j('GET', '/partner/vendor/orders', null, T(v1)); ok('pharmacy never sees the code', !JSON.stringify(r.b).includes('deliveryOtp'))
r = await j('POST', `/partner/vendor/orders/${o1.id}/delivered`, { cashCollected: true, otp: otp1 === '1111' ? '2222' : '1111' }, T(v1)); ok('wrong delivery code refused', r.s === 422 && r.b.fieldErrors?.otp, r.b)
r = await j('POST', `/partner/vendor/orders/${o1.id}/delivered`, { cashCollected: true, otp: otp1 }, T(v1)); const d1 = r.b.data
ok('delivered with cash', d1?.status === 'delivered' && d1.payment?.status === 'paid' && d1.payment.method === 'cash', r.b)
r = await j('GET', '/partner/payments', null, T(v1)); const vp = r.b.data?.items?.find((x) => x.bookingCode === d1.code)
ok('pharmacy lists the cash payment with its items', vp?.method === 'cash' && vp.details?.items?.length >= 1 && r.b.data.totals.cash >= vp.amount, r.b.data)
r = await A('GET', `/payments?service=medicine&search=${d1.code}`); ok('medicine payment knows which pharmacy took the cash', r.b.data?.[0]?.collectedByRole === 'vendor' && r.b.data[0].details?.vendor?.name, r.b.data?.[0])
r = await j('GET', '/partner/earnings', null, T(v1)); const e1 = r.b.data
ok('vendor ledger: earning minus cash held', e1 && typeof e1.balance === 'number' && e1.balance < 0, e1)
r = await j('GET', '/partner/vendor/catalogue', null, T(v1)); const m1 = r.b.data.items.find((x) => x.id === 'm1')
ok('stock reduced after delivery', m1.stock === 48, m1)

// order 2: V1 rejects → passed to V2; V2 accepts as-is → packing; online pay after delivery
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 1 }], address: ADDR, paymentMethod: 'online' }, T(cust)); const o2 = r.b.data
ok('order 2 offered to V1', Boolean(await waitOffer(v1, o2.id)))
await j('POST', `/partner/vendor/orders/${o2.id}/reject`, { reason: 'busy' }, T(v1))
ok('rejected → passed to V2', Boolean(await waitOffer(v2, o2.id)))
r = await j('POST', `/partner/vendor/orders/${o2.id}/accept`, {}, T(v2)); ok('accept unchanged → packing', r.b.data?.status === 'packing', r.b)
r = await j('POST', `/partner/vendor/orders/${o2.id}/quote`, { items: [{ medicine: 'm1', qty: 1, price: 25 }] }, T(v2)); ok('change while packing → back to customer', r.b.data?.status === 'quote_sent' && r.b.data.totals.items === 25, r.b)
await j('POST', `/app/medicine/orders/${o2.id}/quote`, { accept: true }, T(cust))
await j('POST', `/partner/vendor/orders/${o2.id}/ready`, null, T(v2))
const otp2 = (await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))).b.data.deliveryOtp
r = await j('POST', '/payments/start', { service: 'medicine', bookingId: o2.id }, T(cust)); ok('can’t pay before delivery', r.s === 409 || r.s === 404, r)
r = await j('POST', `/partner/vendor/orders/${o2.id}/delivered`, { otp: otp2 }, T(v2)); ok('online order delivered, payment due', r.b.data?.payment?.status === 'due', r.b)
r = await j('POST', '/app/payments/start', { service: 'medicine', bookingId: o2.id }, T(cust)); const pay = r.b.data
ok('online payment started', r.s === 200 || r.s === 201, r.b)
r = await j('POST', `/app/payments/${pay?.paymentId}/confirm`, { providerPaymentId: 'mock_pay_p7', signature: 'mock_success' }, T(cust))
ok('payment confirmed', r.b.data?.status === 'paid', r.b)
r = await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust)); ok('order shows paid', r.b.data.payment?.status === 'paid', r.b.data.payment)

// order 3: quote declined → cancelled; order 4: no one has it → no_vendor; retry
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm2', qty: 1 }, { medicine: 'm1', qty: 1 }], address: ADDR }, T(cust)); const o3 = r.b.data
await waitOffer(v1, o3.id); r = await j('POST', `/partner/vendor/orders/${o3.id}/accept`, { items: [{ medicine: 'm2', unavailable: true }, { medicine: 'm4', qty: 2 }] }, T(v1))
const m4Price = (await j('GET', '/public/catalog/medicines')).b.data.find((x) => x.id === 'm4').price
ok('pharmacy can add a catalogue medicine to the quote, at the catalogue price', r.b.data?.items?.some((i) => i.medicine === 'm4' && i.qty === 2 && i.price === m4Price), r.b)
r = await j('POST', `/app/medicine/orders/${o3.id}/quote`, { accept: false }, T(cust)); ok('declined quote → cancelled', r.b.data?.status === 'cancelled', r.b)
// Availability: only codes a reachable open store stocks; never counts.
r = await j('POST', '/app/medicine/availability', { address: { city: ADDR.city, pincode: ADDR.pincode, location: ADDR.location } }, T(cust))
ok('availability lists what nearby stores stock', r.s === 200 && r.b.data.available.includes('m1') && r.b.data.available.includes('m4') && !r.b.data.available.includes('m3') && r.b.data.stores === 2 && r.b.data.reason === null, r.b)
r = await j('POST', '/app/medicine/availability', { address: { city: 'Shillong', pincode: '793001', location: { lat: 25.57, lng: 91.88 } } }, T(cust))
ok('far address → out of range', r.b.data?.stores === 0 && r.b.data.reason === 'out_of_range' && r.b.data.available.length === 0, r.b)
r = await j('POST', '/app/medicine/availability', { address: { city: ADDR.city, location: ADDR.location }, items: ['m3'] }, T(cust)); ok('unstocked item → not_stocked', r.b.data?.reason === 'not_stocked', r.b)
r = await j('PUT', '/partner/location', { lat: 28.6321, lng: 77.2181 }, T(v4)); ok('store saves its GPS location in one step', r.s === 200 && r.b.data?.partner.details.location?.lat === 28.6321 && r.b.data.partner.details.pincode === '110001', r.b)
r = await j('PUT', '/partner/location', { lat: 0, lng: 0 }, T(v4)); ok('blank GPS position refused', r.s === 422, r.b)
// Nobody nearby stocks it: the order is refused up front with the reason, instead of failing after it's placed.
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm3', qty: 1 }], address: ADDR }, T(cust)); ok('order nobody can fill is refused', r.s === 422 && r.b.code === 'NOT_AVAILABLE_NEARBY' && /m3|in stock/i.test(r.b.message), r.b)
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 1 }], address: { ...ADDR, city: 'Shillong', pincode: '793001', location: { lat: 25.57, lng: 91.88 } } }, T(cust)); ok('address no store reaches is refused', r.s === 422 && /delivers to this address/.test(r.b.message), r.b)
// Every store that has it passes → no_vendor, with the reason; retry tries again.
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm2', qty: 1 }], address: ADDR }, T(cust)); const o4 = r.b.data
await waitOffer(v1, o4.id); await j('POST', `/partner/vendor/orders/${o4.id}/reject`, { reason: 'busy' }, T(v1))
await sleep(500); r = await j('GET', `/app/medicine/orders/${o4.id}`, null, T(cust))
ok('all who stock it declined → no_vendor with reason', r.b.data.status === 'no_vendor' && r.b.data.noVendorReason === 'all_declined' && /couldn’t take/.test(r.b.data.noVendorMessage), r.b.data)
r = await A('GET', `/bookings/medicine/${o4.id}`); ok('admin sees the no-store reason', r.b.data?.noVendorReason === 'all_declined', r.b.data?.noVendorReason)
r = await j('POST', `/app/medicine/orders/${o4.id}/retry`, null, T(cust)); ok('retry allowed', r.s === 200 && !r.b.data.noVendorReason, r.b)
await waitOffer(v1, o4.id); await j('POST', `/partner/vendor/orders/${o4.id}/reject`, { reason: 'busy' }, T(v1)); await sleep(300)

// store closed passes offers on; customer cancel; closed store gets no offers
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 1 }], address: ADDR }, T(cust)); const o5 = r.b.data
await waitOffer(v1, o5.id); await j('POST', '/partner/vendor/store', { open: false }, T(v1))
ok('closing store passes the order to V2', Boolean(await waitOffer(v2, o5.id)))
r = await j('POST', `/app/medicine/orders/${o5.id}/cancel`, { reason: 'changed mind' }, T(cust)); ok('customer cancels', r.b.data?.status === 'cancelled', r.b)
r = await j('GET', '/partner/vendor/orders', null, T(v2)); ok('cancelled order leaves V2 waiting list', !(r.b.data || []).some((x) => x.id === o5.id && x.status === 'new'))
r = await j('GET', '/partner/vendor/orders', null, T(v4)); ok('closed pharmacy never offered', !(r.b.data || []).length, r.b)
await j('POST', '/partner/vendor/store', { open: true }, T(v1))

// catalogue
r = await j('PUT', '/partner/vendor/catalogue/m1', { price: 999, stock: 5 }, T(v1)); ok('price above MRP rejected', r.s === 422 && r.b.fieldErrors?.price, r.b)
r = await j('PUT', '/partner/vendor/catalogue/m5', { price: 950, stock: 3 }, T(v1)); ok('vendor stocks new item', r.s === 200 && r.b.data.inStock, r.b)
r = await j('PUT', '/partner/vendor/catalogue/zzz', { price: 1 }, T(v1)); ok('non-catalogue item refused', r.s === 404)

// a pharmacy adds a medicine the catalogue doesn't have: hidden from customers until an admin approves it
r = await j('GET', '/partner/vendor/catalogue', null, T(v1)); const medCat = r.b.data.categories[0].id
const NEW_MED = { name: 'Zincovit Tablet', maker: 'Apex Labs', pack: 'Strip of 15 tablets', category: medCat, mrp: 110, price: 99, stock: 12, lowStockAt: 3, inStock: true, rx: false }
const pubHas = async (code) => ((await j('GET', '/public/catalog/medicines')).b.data || []).some((x) => x.id === code || x.code === code)
r = await j('POST', '/partner/vendor/catalogue', { ...NEW_MED, category: 'no-such-cat' }, T(v1)); ok('new medicine needs a real category', r.s === 422 && r.b.fieldErrors?.category, r.b)
r = await j('POST', '/partner/vendor/catalogue', { ...NEW_MED, price: 120 }, T(v1)); ok('new medicine price above MRP rejected', r.s === 422 && r.b.fieldErrors?.price, r.b)
r = await j('POST', '/partner/vendor/catalogue', NEW_MED, T(v1)); const added = r.b.data
ok('pharmacy adds a medicine, waiting for approval', r.s === 201 && added?.pending === true && added.stocked && added.price === 99 && added.stock === 12, r.b)
r = await j('POST', '/partner/vendor/catalogue', { ...NEW_MED, name: 'zincovit tablet' }, T(v1)); ok('same medicine twice refused', r.s === 409, r.b)
r = await j('GET', '/partner/vendor/catalogue', null, T(v1)); ok('it shows in that pharmacy’s catalogue', r.b.data.items.some((x) => x.id === added.id && x.pending))
r = await j('GET', '/partner/vendor/catalogue', null, T(v2)); ok('other pharmacies don’t see it yet', !r.b.data.items.some((x) => x.id === added.id))
ok('customers don’t see it yet', !(await pubHas(added.id)))
r = await j('POST', '/app/medicine/cart', { items: [{ medicine: added.id, qty: 1 }] }, T(cust)); ok('customers can’t order it yet', r.s === 422 || r.s === 404, r.b)
r = await j('PUT', `/partner/vendor/catalogue/${added.id}`, { price: 95, stock: 10, name: 'Zincovit Tablets' }, T(v1)); ok('pharmacy can correct it while waiting', r.s === 200 && r.b.data.name === 'Zincovit Tablets' && r.b.data.price === 95, r.b)
r = await j('PUT', `/partner/vendor/catalogue/${added.id}`, { price: 90 }, T(v2)); ok('other pharmacy can’t stock it yet', r.s === 404, r.b)
r = await A('GET', '/catalog/medicines?limit=200'); const m1Row = (r.b.data || []).find((x) => x.code === 'm1'), m3Row = (r.b.data || []).find((x) => x.code === 'm3')
ok('admin sees how many stores stock each medicine', m1Row?.stockedBy >= 2 && m3Row?.stockedBy === 0, { m1: m1Row?.stockedBy, m3: m3Row?.stockedBy })
r = await A('GET', '/catalog/medicines?active=false'); const pendingRow = (r.b.data || []).find((x) => x.code === added.id)
ok('admin sees it hidden, with the pharmacy name', pendingRow && pendingRow.active === false && pendingRow.addedByName, r.b.data)
const { id: _id, createdAt: _c, updatedAt: _u, addedBy: _a, addedByName: _n, __v: _v, ...pendingBody } = pendingRow
r = await A('PUT', `/catalog/medicines/${pendingRow.id}`, { ...pendingBody, active: true }); ok('admin approves it', r.s === 200, r.b)
ok('customers see it after approval', await pubHas(added.id))
r = await j('PUT', `/partner/vendor/catalogue/${added.id}`, { price: 95, stock: 10, name: 'Renamed by pharmacy' }, T(v1)); ok('after approval only admins change the details', r.s === 200 && r.b.data.name === 'Zincovit Tablets' && r.b.data.pending === false, r.b)

// admin
r = await A('GET', '/bookings/medicine?status=active'); ok('admin list', r.s === 200 && Array.isArray(r.b.data), r.b)
r = await A('GET', `/bookings/medicine/${o1.id}`); ok('admin detail has commission + offers', r.b.data?.totals?.commission >= 0 && r.b.data.offers?.length >= 1, r.b.data?.totals)
r = await fetch(`${B}/admin/files/${rxFile}`, { headers: { Cookie: ck(), 'X-Requested-With': 'XMLHttpRequest' } }); ok('admin opens prescription', r.status === 200, r.status)
r = await A('POST', `/bookings/medicine/${o4.id}/cancel`, { reason: 'Out of stock everywhere' }); ok('admin cancels', r.b.data?.status === 'cancelled', r.b)
r = await A('GET', '/dashboard'); ok('dashboard counts medicine', typeof r.b.data?.medicineActive === 'number' || typeof r.b.data?.stats?.medicineActive === 'number', r.b.data)

// timeout (accept window 1 min)
await A('PATCH', '/settings', { values: { 'ops.orderAcceptMinutes': 1 } })
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 1 }], address: ADDR }, T(cust)); const o6 = r.b.data
await waitOffer(v1, o6.id); console.log('… waiting 62s for the accept window')
await sleep(62000); ok('unanswered offer moves to V2', Boolean(await waitOffer(v2, o6.id)))
await j('POST', `/app/medicine/orders/${o6.id}/cancel`, {}, T(cust)); await A('PATCH', '/settings', { values: { 'ops.orderAcceptMinutes': 5 } })

r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 1 }], address: ADDR, paymentMethod: 'cash' }, T(cust)); ok("'cash' accepted as cash on delivery", r.s === 201 && r.b.data.paymentMethod === 'cod', r.b)
if (r.b.data?.id) await j('POST', `/app/medicine/orders/${r.b.data.id}/cancel`, {}, T(cust))
r = await j('POST', '/app/medicine/orders', { items: [{ medicine: 'm1', qty: 1 }], address: ADDR, paymentMethod: 'card' }, T(cust)); ok('unknown medicine payment method rejected', r.s === 422, r.b)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0)
