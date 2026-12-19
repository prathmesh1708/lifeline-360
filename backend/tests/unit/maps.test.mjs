// Maps helpers and the no-key fallback (no network): node --test tests/unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { env } from '../../src/config/env.js'
import {
  addressLocation,
  autocomplete,
  computeRoute,
  decodePolyline,
  distanceToPathM,
  geocode,
  pathLengthM,
  remainingAlongPathM,
  routeMatrix,
} from '../../src/services/maps.service.js'
import { billedKm, estimateFare } from '../../src/services/dispatch.service.js'

test('decodes Google’s documented example polyline', () => {
  const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')
  assert.deepEqual(pts, [
    { lat: 38.5, lng: -120.2 },
    { lat: 40.7, lng: -120.95 },
    { lat: 43.252, lng: -126.453 },
  ])
})

test('distance left along a path and distance off it', () => {
  // ~1.1 km due north in two equal steps.
  const path = [
    { lat: 12.97, lng: 77.6 },
    { lat: 12.975, lng: 77.6 },
    { lat: 12.98, lng: 77.6 },
  ]
  const total = pathLengthM(path)
  assert.ok(Math.abs(total - 1105) < 5, `total ${total}`)
  const half = remainingAlongPathM({ lat: 12.975, lng: 77.6 }, path)
  assert.ok(Math.abs(half - total / 2) < 5, `half ${half}`)
  assert.ok(remainingAlongPathM(path[2], path) < 1)
  // 0.001° east ≈ 108 m off the route.
  const off = distanceToPathM({ lat: 12.974, lng: 77.601 }, path)
  assert.ok(off > 100 && off < 115, `off ${off}`)
})

test('road fares skip the ×1.3 straight-line factor', () => {
  const type = { baseFare: 500, perKm: 20, fareMin: 0, fareMax: 0 }
  assert.equal(estimateFare(type, 10).estimate, 760)
  assert.equal(estimateFare(type, 10, { byRoad: true }).estimate, 700)
})

test('fares follow the admin prices: minimum, maximum (0 = none) and a split that adds up', () => {
  const fare = (type, km) => estimateFare(type, km, { byRoad: true })
  // No maximum set: distance still counts (it used to stop at the minimum).
  assert.equal(fare({ baseFare: 500, perKm: 20, fareMin: 600, fareMax: 0 }, 50).estimate, 1500)
  assert.equal(fare({ baseFare: 500, perKm: 20, fareMin: 600, fareMax: 0 }, 1).estimate, 600)
  assert.equal(fare({ baseFare: 500, perKm: 20, fareMin: 0, fareMax: 900 }, 50).estimate, 900)
  // Distance unknown: the base fare, never ₹0.
  assert.equal(fare({ baseFare: 500, perKm: 20, fareMin: 0, fareMax: 0 }, null).estimate, 500)
  // Only a range filled in: a flat fare with no distance part.
  assert.deepEqual(fare({ fareMin: 1200, fareMax: 1500 }, 12), { estimate: 1200, min: 1200, max: 1500, breakdown: { base: 1200, distance: 0 } })
  for (const km of [null, 0, 3.3, 41.7]) {
    const f = fare({ baseFare: 450, perKm: 17.5, fareMin: 600, fareMax: 1100 }, km)
    assert.equal(f.breakdown.base + f.breakdown.distance, f.estimate)
    assert.ok(Number.isInteger(f.estimate) && f.breakdown.distance >= 0)
  }
})

test('the distance on the bill is the distance charged for', () => {
  assert.equal(billedKm(null), null)
  assert.equal(billedKm({ distanceMeters: 8300, source: 'google' }), 8.3)
  assert.equal(billedKm({ distanceMeters: 8300, source: 'estimate' }), 10.8)
})

test('without a key every call degrades instead of failing', async () => {
  const saved = env.maps.googleApiKey
  env.maps.googleApiKey = ''
  try {
    const a = { lat: 12.97, lng: 77.6 }
    const b = { lat: 12.98, lng: 77.6 }
    const r = await computeRoute(a, b)
    assert.equal(r.source, 'estimate')
    assert.equal(r.polyline, null)
    assert.ok(r.distanceMeters > 1000 && r.durationSec >= 120)
    assert.equal(await computeRoute(a, null), null)
    const m = await routeMatrix([a, null], b)
    assert.equal(m[0].source, 'estimate')
    assert.equal(m[1], null)
    assert.deepEqual(await autocomplete('Indiranagar'), [])
    assert.equal(await geocode('Indiranagar, Bengaluru'), null)
    // Booking addresses keep their own point; without one (and no key) they stay unplaced.
    assert.deepEqual(await addressLocation({ line: 'x', location: { lat: 12.9, lng: 77.6, extra: 1 } }), { lat: 12.9, lng: 77.6 })
    assert.equal(await addressLocation({ line: '12th Main', city: 'Bengaluru' }), undefined)
  } finally {
    env.maps.googleApiKey = saved
  }
})
