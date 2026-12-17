import test from 'node:test'
import assert from 'node:assert/strict'
import { deliveryOut } from '../../src/services/delivery.view.js'
import MedicineDelivery, { DELIVERY_STATUSES } from '../../src/models/bookings/MedicineDelivery.js'

const base = () => ({
  _id: 'd1',
  code: 'LL-D-10001',
  status: 'picked_up',
  paymentMethod: 'cod',
  collectAmount: 92,
  deliveryFee: 30,
  pickup: { name: 'CP Chemist', area: 'CP', line: '5 Janpath', phone: '+911100000000', location: { lat: 28.6315, lng: 77.2167 } },
  drop: { line: '12 Barakhamba Road', area: 'CP', city: 'New Delhi', pincode: '110001', location: { lat: 28.63, lng: 77.21 } },
  riderSnapshot: { name: 'Ravi Kumar', vehicle: 'bike', plate: 'DL05RD0099' },
  times: { assignedAt: new Date('2026-12-15T10:00:00Z'), pickedUpAt: new Date('2026-12-15T10:12:00Z') },
  timeline: [],
  offers: [{ rider: 'r1', distanceKm: 1.2 }],
})

test('the delivery statuses are the ones the plan names', () => {
  assert.deepEqual(DELIVERY_STATUSES, ['searching', 'offered', 'assigned', 'picked_up', 'delivered', 'no_rider', 'cancelled'])
})

test('one order can have only one delivery', () => {
  assert.equal(MedicineDelivery.schema.path('order').options.unique, true)
})

test('the rider sees the pickup, the drop and what to collect', () => {
  const out = deliveryOut(base(), 'rider')
  assert.equal(out.pickup.name, 'CP Chemist')
  assert.equal(out.drop.line, '12 Barakhamba Road')
  assert.equal(out.collectAmount, 92)
  assert.equal(out.pickedUpAt.toISOString(), '2026-12-15T10:12:00.000Z')
})

test('the rider is told which order to collect', () => {
  // `order` populated (the dispatcher populates it when offering).
  const out = deliveryOut({ ...base(), order: { _id: 'o1', code: 'LL-M-10001' } }, 'rider')
  assert.equal(out.orderCode, 'LL-M-10001')
})

test('an unpopulated order leaves the code empty rather than printing an id', () => {
  const out = deliveryOut({ ...base(), order: 'o1' }, 'rider')
  assert.equal(out.orderCode, null)
})

test('a prepaid delivery tells the rider to collect nothing', () => {
  assert.equal(deliveryOut({ ...base(), paymentMethod: 'online', collectAmount: 0 }, 'rider').collectAmount, 0)
})

test('the customer sees the rider but never their phone', () => {
  const out = deliveryOut(base(), 'customer')
  assert.equal(out.rider.name, 'Ravi Kumar')
  assert.equal(out.rider.plate, 'DL05RD0099')
  assert.equal(out.rider.phone, undefined)
  assert.equal(JSON.stringify(out).includes('+9111'), false, 'pharmacy phone leaked to the customer view')
})

test('the admin sees the offer history and the times', () => {
  const out = deliveryOut(base(), 'admin')
  assert.equal(out.offers.length, 1)
  assert.ok(out.times.assignedAt)
})
test('the rider is shown what they keep, not the gross fee', () => {
  const out = deliveryOut({ ...base(), deliveryFee: 30, commissionPercent: 10 }, 'rider')
  assert.equal(out.deliveryFee, 30)
  assert.equal(out.earning, 27)
})

test('with no commission set the rider keeps the whole fee', () => {
  assert.equal(deliveryOut({ ...base(), deliveryFee: 30 }, 'rider').earning, 30)
})
