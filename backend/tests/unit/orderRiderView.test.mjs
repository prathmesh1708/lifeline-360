import test from 'node:test'
import assert from 'node:assert/strict'
import { orderOut } from '../../src/services/medicine.service.js'

/** An order out with a rider: `delivery` is populated, as the app routes populate it. */
const order = (over = {}) => ({
  _id: 'o1',
  code: 'LL-M-10001',
  status: 'picked_up',
  items: [{ medicine: 'm1', name: 'Dolo', qty: 2, price: 31 }],
  paymentMethod: 'cod',
  deliveryOtp: '4321',
  timeline: [],
  totals: { items: 62, deliveryFee: 30, total: 92 },
  address: { line: '12 Barakhamba Road', city: 'New Delhi' },
  vendorSnapshot: { name: 'CP Chemist', area: 'CP' },
  vendor: 'v1',
  delivery: { _id: 'd1', status: 'picked_up', riderSnapshot: { name: 'Ravi Kumar', vehicle: 'bike', plate: 'DL05RD0099' } },
  ...over,
})

test('the customer sees the rider on their order', () => {
  const out = orderOut(order(), 'customer')
  assert.equal(out.rider.name, 'Ravi Kumar')
  assert.equal(out.rider.plate, 'DL05RD0099')
  assert.equal(out.deliveryId, 'd1')
})

test('the rider is never given a phone number on the order', () => {
  const out = orderOut(order({ delivery: { _id: 'd1', riderSnapshot: { name: 'Ravi', vehicle: 'bike', plate: 'DL05RD0099', phone: '+919805000001' } } }), 'customer')
  assert.equal(out.rider.phone, undefined)
  assert.equal(JSON.stringify(out).includes('9805000001'), false)
})

test('an order the pharmacy delivers itself has no rider', () => {
  const out = orderOut(order({ delivery: null, status: 'ready' }), 'customer')
  assert.equal(out.rider, null)
  assert.equal(out.deliveryId, null)
})

test('the customer still sees the delivery code once a rider has picked it up', () => {
  assert.equal(orderOut(order(), 'customer').deliveryOtp, '4321')
})
test('the pharmacy sees which Lifeline rider is collecting its order', () => {
  const out = orderOut(order({ status: 'ready', delivery: { _id: 'd1', status: 'assigned', riderSnapshot: { name: 'Ravi Kumar', vehicle: 'bike', plate: 'DL05RD0099' } } }), 'vendor')
  assert.equal(out.rider.name, 'Ravi Kumar')
  assert.equal(out.rider.plate, 'DL05RD0099')
  assert.equal(out.riderHasIt, false)
})

test('the pharmacy is told once the rider has the medicines', () => {
  const out = orderOut(order(), 'vendor')
  assert.equal(out.riderHasIt, true)
  assert.equal(out.status, 'picked_up')
})

test('while riders are only being asked, the pharmacy sees no rider', () => {
  const out = orderOut(order({ status: 'ready', delivery: { _id: 'd1', status: 'offered', riderSnapshot: {} } }), 'vendor')
  assert.equal(out.rider, null)
})

test('the pharmacy never sees the customer code, even with a rider on it', () => {
  assert.equal(JSON.stringify(orderOut(order(), 'vendor')).includes('4321'), false)
})
