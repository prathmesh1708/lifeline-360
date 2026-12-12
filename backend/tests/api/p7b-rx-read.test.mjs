// Prescription auto-read, end to end: customer uploads a printed prescription → free OCR reads it →
// medicines matched to the catalogue → pharmacy gets the order with them pre-filled → quote →
// customer approves → packing → ready → delivered. (No ANTHROPIC_API_KEY in tests: the OCR path runs.)
import { readFileSync } from 'node:fs'
const B = (process.env.API_ORIGIN || 'http://localhost:5099') + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 400)}`); if (!c) fails++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body } }
const signIn = async (phone, app) => { await j('POST', '/auth/otp/send', { phone, app }); return (await j('POST', '/auth/otp/verify', { phone, app, code: '123456' })).b.data.accessToken }
const T = (t) => ({ Authorization: 'Bearer ' + t })
const ADDR = { line: '12 Barakhamba Road, Connaught Place', area: 'CP', city: 'New Delhi', pincode: '110001', location: { lat: 28.6315, lng: 77.2167 } }

const cust = await signIn('9855555511', 'user')
const v1 = await signIn('9700000001', 'partner'), v2 = await signIn('9700000002', 'partner')

// 1. customer uploads the prescription photo
const fd = new FormData()
fd.append('file', new Blob([readFileSync(new URL('./fixtures/rx-printed.png', import.meta.url))], { type: 'image/png' }), 'rx.png')
let r = await fetch(B + '/app/medicine/prescriptions', { method: 'POST', headers: T(cust), body: fd }); const up = await r.json()
ok('customer uploads the prescription', r.status === 201 && up.data?.fileId, up)

// 1b. the cart shows what was read, with an estimate, before ordering
let pre
for (let i = 0; i < 150; i++) { pre = (await j('GET', `/app/medicine/prescriptions/${up.data.fileId}`, null, T(cust))).b.data; if (pre?.status && pre.status !== 'pending') break; await sleep(400) }
ok('cart can fetch the reading', pre?.status === 'done' && pre.lines.length === 3, pre)
ok('cart shows names, packs and prices', pre?.lines.every((l) => l.name && l.pack && l.price > 0), pre?.lines)
ok('estimate = catalogue price × suggested strips', pre?.estimate === pre?.lines.reduce((n, l) => n + l.price * l.qty, 0) && pre.estimate > 0, pre?.estimate)
const stranger = await signIn('9855555512', 'user')
r = await fetch(`${B}/app/medicine/prescriptions/${up.data.fileId}`, { headers: T(stranger) }); ok('another customer can’t see it', r.status === 404, r.status)

// 2. prescription-only order (no items), placed straight away: the photo is still being read
r = await j('POST', '/app/medicine/orders', { items: [], address: ADDR, paymentMethod: 'cod', prescriptionFileId: up.data.fileId }, T(cust))
ok('prescription-only order placed', r.s === 201 && r.b.data.items.length === 0, r.b); const order = r.b.data

// 3. the pharmacy receives it, and the medicines appear once OCR finishes (first run downloads OCR data)
let offer, read
for (let i = 0; i < 150 && read?.status !== 'done' && read?.status !== 'failed'; i++) {
  const list = (await j('GET', '/partner/vendor/orders', null, T(v1))).b.data || []
  offer = list.find((x) => x.id === order.id)
  read = offer?.prescriptionRead
  if (read?.status !== 'done') await sleep(400)
}
ok('offered to the pharmacy that stocks the matched medicines (V1)', offer?.status === 'new', offer?.status)
r = await j('GET', '/partner/vendor/orders', null, T(v2)); ok('not offered to V2 at the same time', !(r.b.data || []).some((x) => x.id === order.id))
ok('prescription read', read?.status === 'done', read)
const lines = read?.lines || []
console.log('      read:', lines.map((l) => `${l.text} → ${l.status}${l.medicine ? ' ' + l.medicine : ''} ×${l.qty}`).join(' | '))
const line = (code) => lines.find((l) => l.medicine === code)
ok('Dolo 650 matched to m1, 1 strip (2/day × 5 days ÷ 15)', line('m1')?.status === 'matched' && line('m1')?.qty === 1, line('m1'))
ok('Glycomet 500 SR matched to m4, 3 strips (2/day × 30 ÷ 20)', line('m4')?.status === 'matched' && line('m4')?.qty === 3, line('m4'))
ok('Telma 40 matched to m6, 1 strip (1/day × 30 ÷ 30)', line('m6')?.status === 'matched' && line('m6')?.qty === 1, line('m6'))
ok('doctor, patient and advice lines left out', lines.length === 3 && !lines.some((l) => /patient|advice|clinic|verma/i.test(l.text)), lines.map((l) => l.text))
ok('dosage and days carried through', line('m4')?.dosage === '1-0-1' && line('m4')?.days === 30, line('m4'))
ok('pharmacy sees the doctor read off the photo', /Anita Verma/.test(read?.doctor || ''), read?.doctor)

// 4. customer side sees the same reading
r = await j('GET', `/app/medicine/orders/${order.id}`, null, T(cust)); ok('customer sees what was read', r.b.data?.prescriptionRead?.lines?.length === 3, r.b.data?.prescriptionRead)

// 5. pharmacy accepts with the pre-filled items (what the Build quote screen sends): V1 stocks m1 + m4, not m6
const catalogue = (await j('GET', '/partner/vendor/catalogue', null, T(v1))).b.data.items
const prefill = lines.filter((l) => l.status === 'matched' && catalogue.some((m) => m.id === l.medicine && m.stocked && m.inStock && m.stock > 0)).map((l) => ({ medicine: l.medicine, qty: l.qty }))
ok('app would pre-fill the in-stock ones (m1, m4) and leave Telma out of stock', prefill.map((p) => p.medicine).sort().join() === 'm1,m4', prefill)
r = await j('POST', `/partner/vendor/orders/${order.id}/accept`, { items: prefill }, T(v1))
ok('pharmacy sends the quote', r.s === 200 && r.b.data.status === 'quote_sent', r.b)
ok('quote has the prescription medicines and quantities', r.b.data?.items?.length === 2 && r.b.data.items.find((i) => i.medicine === 'm4')?.qty === 3, r.b.data?.items)
const total = r.b.data?.totals?.total

// 6. customer approves → packing → ready → delivered with the code
r = await j('POST', `/app/medicine/orders/${order.id}/quote`, { accept: true }, T(cust)); ok('customer approves the quote', r.b.data?.status === 'packing', r.b)
r = await j('POST', `/partner/vendor/orders/${order.id}/ready`, null, T(v1)); ok('pharmacy marks it ready', r.b.data?.status === 'ready', r.b)
r = await j('GET', `/app/medicine/orders/${order.id}`, null, T(cust)); const otp = r.b.data?.deliveryOtp; ok('customer has the delivery code', /^\d{4}$/.test(otp || ''), r.b.data)
r = await j('POST', `/partner/vendor/orders/${order.id}/delivered`, { otp, cashCollected: true }, T(v1)); ok('delivered with the code', r.b.data?.status === 'delivered', r.b)
r = await j('GET', `/app/medicine/orders/${order.id}`, null, T(cust)); ok('customer sees it delivered with the quoted total', r.b.data?.status === 'delivered' && r.b.data.totals.total === total, r.b.data)

process.exit(fails ? 1 : 0)
