import test from 'node:test'
import assert from 'node:assert/strict'
import { rankRiders } from '../../src/services/deliveryDispatch.service.js'

const fresh = new Date(Date.now() - 10_000)
const stale = new Date(Date.now() - 10 * 60_000)
const shop = { lat: 28.6315, lng: 77.2167 }
const rows = [
  { user: 'near', online: true, busyWith: null, location: { lat: 28.635, lng: 77.22 }, locationAt: fresh },
  { user: 'far', online: true, busyWith: null, location: { lat: 29.5, lng: 77.9 }, locationAt: fresh },
  { user: 'stale', online: true, busyWith: null, location: { lat: 28.633, lng: 77.218 }, locationAt: stale },
  { user: 'busy', online: true, busyWith: 'd9', location: { lat: 28.632, lng: 77.217 }, locationAt: fresh },
  { user: 'offline', online: false, busyWith: null, location: { lat: 28.632, lng: 77.217 }, locationAt: fresh },
  { user: 'nogps', online: true, busyWith: null, locationAt: fresh },
]

test('only free, online riders with a fresh fix inside the radius are ranked', () => {
  assert.deepEqual(rankRiders(rows, shop, 20, []).map((r) => String(r.rider)), ['near'])
})

test('riders already asked are skipped', () => {
  assert.deepEqual(rankRiders(rows, shop, 20, ['near']), [])
})

test('a wider radius reaches the far rider, nearest first', () => {
  assert.deepEqual(rankRiders(rows, shop, 200, []).map((r) => String(r.rider)), ['near', 'far'])
})

test('every ranked rider carries a distance and an ETA', () => {
  const [r] = rankRiders(rows, shop, 20, [])
  assert.equal(typeof r.km, 'number')
  assert.equal(typeof r.etaMinutes, 'number')
})
import { newDeliveryCode } from '../../src/services/deliveryDispatch.service.js'

test('a delivery code already in use is not reused', async () => {
  const taken = new Set(['LL-D-10000', 'LL-D-10001'])
  const seq = [0, 1 / 90000, 2 / 90000] // → 10000, 10001, 10002
  let i = 0
  const code = await newDeliveryCode((c) => taken.has(c), () => seq[i++])
  assert.equal(code, 'LL-D-10002')
})

test('it gives up loudly rather than colliding forever', async () => {
  await assert.rejects(newDeliveryCode(() => true, () => 0), /delivery code/i)
})
