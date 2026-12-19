// Google Maps proxy (/api/v1/maps): auth, validation, and answers with or without a key.
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5099', B = ORIGIN + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const j = async (m, p, b, h = {}) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body } }
const signIn = async (phone, app) => { await j('POST', '/auth/otp/send', { phone, app }); return (await j('POST', '/auth/otp/verify', { phone, app, code: '123456' })).b.data }

const CP = { lat: 28.6315, lng: 77.2167 } // Connaught Place
const KALINDI = { lat: 28.6074, lng: 77.297 }

let r = await j('POST', '/maps/route', { from: CP, to: KALINDI })
ok('maps need sign-in', r.s === 401, r)

const T = { Authorization: 'Bearer ' + (await signIn('9814141414', 'user')).accessToken }
r = await j('GET', '/maps/status', null, T)
const enabled = r.b.data?.enabled
ok('status says whether Google is configured', r.s === 200 && typeof enabled === 'boolean', r.b)

r = await j('POST', '/maps/route', { from: CP, to: { lat: 200, lng: 0 } }, T)
ok('route rejects an impossible point', r.s === 422, r.b)
r = await j('POST', '/maps/route', { from: CP, to: KALINDI }, T)
ok('route: distance, duration and source', r.s === 200 && r.b.data.distanceMeters > 5000 && r.b.data.durationSec > 0 && ['google', 'estimate'].includes(r.b.data.source), r.b)
ok(enabled ? 'route has a road polyline' : 'no key: straight-line estimate without polyline', enabled ? r.b.data.source === 'google' && r.b.data.polyline?.length > 10 : r.b.data.polyline === null, r.b.data)

r = await j('POST', '/maps/autocomplete', { input: '' }, T)
ok('autocomplete needs input', r.s === 422)
r = await j('POST', '/maps/autocomplete', { input: 'Connaught Place', sessionToken: 'test-1', near: CP }, T)
ok('autocomplete answers a list', r.s === 200 && Array.isArray(r.b.data) && (enabled ? r.b.data.length > 0 && r.b.data[0].placeId : r.b.data.length === 0), r.b)

r = await j('POST', '/maps/reverse-geocode', { location: CP }, T)
ok('reverse geocode', r.s === 200 && (enabled ? /Delhi/i.test(r.b.data?.formattedAddress || '') && r.b.data.location : r.b.data === null), r.b)

r = await j('POST', '/maps/hospitals', { location: { lat: 200, lng: 0 } }, T); ok('nearby hospitals reject an impossible point', r.s === 422, r.b)
r = await j('POST', '/maps/hospitals', { location: CP }, T); const near = r.b.data || []
ok('hospitals around a point, nearest first', r.s === 200 && (enabled ? near.length > 3 && near.every((h, i) => h.placeId && h.main && h.distanceKm <= 15 && (!i || h.distanceKm >= near[i - 1].distanceKm)) : near.length === 0), near.map?.((h) => [h.main, h.distanceKm]))
let t0 = Date.now(); await j('POST', '/maps/hospitals', { location: { lat: CP.lat + 0.001, lng: CP.lng } }, T); ok('a neighbour reuses the same lookup', Date.now() - t0 < 100, Date.now() - t0)

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1) } else console.log('\nALL PASSED')
