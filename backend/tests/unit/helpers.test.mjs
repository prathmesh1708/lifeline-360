// Fast checks of pure helpers (no database): node --test tests/unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { _clean } from '../../src/middleware/sanitize.js'
import { makeFileToken, readFileToken } from '../../src/utils/signedLink.js'
import { render } from '../../src/services/notify.service.js'
import { packageDuration, scheduleAllows } from '../../src/services/nursing.service.js'
import { split } from '../../src/services/ledger.service.js'
import { sameCity } from '../../src/services/geo.js'
import { createMedicineOrderSchema } from '../../src/validation/medicineSchemas.js'
import { ALL_PERMISSIONS, SCOPED_ROLE_KEYS } from '../../src/config/permissions.js'
import { roleSchema } from '../../src/validation/authSchemas.js'

test('sanitiser removes MongoDB operators at any depth but keeps dotted setting keys', () => {
  const body = { phone: { $ne: null }, values: { 'ops.ambulanceRequestSeconds': 10 }, ok: 'x', nested: [{ $where: 'sleep(1)', keep: 2 }] }
  _clean(body)
  assert.deepEqual(body, { phone: {}, values: { 'ops.ambulanceRequestSeconds': 10 }, ok: 'x', nested: [{ keep: 2 }] })
})

test('signed file links: valid, tampered, expired', () => {
  const t = makeFileToken('abc123', 60)
  assert.equal(readFileToken(t), 'abc123')
  assert.equal(readFileToken(t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A')), null)
  assert.equal(readFileToken('abc123.1.zzz'), null)
  assert.equal(readFileToken(makeFileToken('abc123', -5)), null)
  assert.equal(readFileToken(''), null)
})

test('notification placeholders fill in and missing ones vanish', () => {
  assert.equal(render('Order {{code}} for {{name}}', { code: 'LL-M-1' }), 'Order LL-M-1 for')
  assert.equal(render('{{ a }}+{{b}}', { a: 1, b: 2 }), '1+2')
})

test('nursing plan names map to hours and days', () => {
  assert.deepEqual(packageDuration({ label: '12-hour day shift' }), { hours: 12, days: 1 })
  assert.deepEqual(packageDuration({ label: '24-hour live-in' }), { hours: 24, days: 1 })
  assert.deepEqual(packageDuration({ label: 'Monthly plan', note: '30 days, day shift' }), { hours: 12, days: 30 })
  assert.deepEqual(packageDuration({ label: 'Nurse visit' }), { hours: 2, days: 1 })
})

test('caretaker schedule and leave days', () => {
  const p = { availability: { schedule: { mon: ['morning'] }, leaveDates: ['2026-12-07'] } }
  assert.equal(scheduleAllows(p, new Date(2026, 11, 14, 7)), true) // Monday 7 AM morning
  assert.equal(scheduleAllows(p, new Date(2026, 11, 14, 9)), true) // Monday morning
  assert.equal(scheduleAllows(p, new Date(2026, 11, 14, 21)), false) // Monday night
  assert.equal(scheduleAllows(p, new Date(2026, 11, 7, 9)), false) // on leave
  assert.equal(scheduleAllows({}, new Date(2026, 11, 13, 3)), true) // no schedule = any time
})

test('commission split rounds in the partner’s favour', () => {
  assert.deepEqual(split(1200, 15), { commission: 180, share: 1020 })
  assert.deepEqual(split(99, 15), { commission: 14, share: 85 })
})

test('city aliases match across Bengaluru/Bangalore and New Delhi/Delhi', () => {
  assert.equal(sameCity('Bengaluru', 'Bangalore'), true)
  assert.equal(sameCity('New Delhi', 'delhi'), true)
  assert.equal(sameCity('Bengaluru', 'Mumbai'), false)
  assert.equal(sameCity('', 'Bengaluru'), false)
})

test('medicine order schema allows prescription-only orders and rejects empty cart without Rx', () => {
  const address = { line: '12 Main Road', city: 'Bengaluru', pincode: '560038' }
  const rxId = '65f0a1b2c3d4e5f60718293a'
  assert.equal(createMedicineOrderSchema.safeParse({ items: [], address, prescriptionFileId: rxId }).success, true)
  assert.equal(createMedicineOrderSchema.safeParse({ items: [], address }).success, false)
})

test('role schema rejects unknown permissions and permissions config protects scoped roles', () => {
  assert.equal(ALL_PERMISSIONS.includes('bookings.refund'), false)
  assert.equal(SCOPED_ROLE_KEYS.includes('lab_staff'), true)
  assert.equal(SCOPED_ROLE_KEYS.includes('blood_bank_staff'), true)
  assert.equal(roleSchema.safeParse({ name: 'Night Ops', permissions: ['dashboard.view', 'bookings.view'] }).success, true)
  assert.equal(roleSchema.safeParse({ name: 'Night Ops', permissions: ['bookings.refund'] }).success, false)
  assert.equal(roleSchema.safeParse({ name: 'A', permissions: [] }).success, false)
})
