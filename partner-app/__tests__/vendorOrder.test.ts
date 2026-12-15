/**
 * How a pharmacy's medicine order from the server becomes the app's order
 * (api/vendor.ts → orderFromServer), now that Lifeline delivery riders can
 * carry orders: the rider shown at the counter, and what the pharmacy earns.
 */
import { orderFromServer, vendorEarning, type ServerOrder } from '../src/api/vendor';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const order = (over: Partial<ServerOrder> = {}): ServerOrder => ({
  id: '6b2188b4465f12adcce4996b',
  code: 'LL-M-93376',
  status: 'ready',
  items: [{ medicine: 'm1', name: 'Dolo 650', pack: 'Strip of 15', rx: false, qty: 2, mrp: 34, price: 31, unavailable: false }],
  needsPrescription: false,
  hasPrescription: false,
  prescriptionRead: null,
  paymentMethod: 'cod',
  totals: { items: 62, deliveryFee: 30, total: 92 },
  payment: null,
  createdAt: '2026-12-16T00:06:00.000Z',
  customerName: 'Neha',
  address: { line: '12 Barakhamba Road', area: 'CP', city: 'New Delhi' },
  acceptBy: null,
  distanceKm: 0.1,
  ...over,
});

test('an order a rider has picked up stays in the Ready tab instead of losing its status', () => {
  expect(orderFromServer(order({ status: 'picked_up' })).status).toBe('ready');
});

test('the Lifeline rider collecting it is shown at the counter, without a phone number', () => {
  const o = orderFromServer(order({ rider: { name: 'Ravi Near', vehicle: 'bike', plate: 'DL05RD0001' }, riderHasIt: false }));
  expect(o.rider?.name).toBe('Ravi Near');
  expect(o.rider?.vehicle).toBe('Bike · DL05RD0001');
  expect(o.rider?.phone).toBe('');
  expect(o.riderHasIt).toBe(false);
});

test('an order the pharmacy delivers itself has no rider', () => {
  expect(orderFromServer(order()).rider).toBeUndefined();
});

test('on a rider-delivered order the pharmacy earns the medicines less commission, not the delivery fee', () => {
  const o = orderFromServer(order({ status: 'delivered', totals: { items: 62, deliveryFee: 30, total: 92, commission: 9, commissionPercent: 15, vendorShare: 53 } }));
  expect(vendorEarning(o)).toBe(53);
});

test('on an order the pharmacy delivered itself it keeps the delivery fee', () => {
  const o = orderFromServer(order({ status: 'delivered', totals: { items: 62, deliveryFee: 30, total: 92, commission: 9, commissionPercent: 15, vendorShare: 83 } }));
  expect(vendorEarning(o)).toBe(83);
});
