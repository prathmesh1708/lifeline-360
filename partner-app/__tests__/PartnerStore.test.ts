import { DEMO, earningsSummary, initialState, nextOpenSlot, orderTotal, reducer } from '../src/store/PartnerStore';
import { Booking, PartnerState, VendorOrder, WeeklySchedule } from '../src/store/types';
import { isoDate, startOfDay } from '../src/ui/utils/format';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// A Wednesday morning, so schedule-based tests are stable.
const NOW = new Date(2026, 9, 28, 9, 0, 0).getTime();

function approved(role: 'vendor' | 'caretaker'): PartnerState {
  let s = initialState(NOW);
  s = reducer(s, { type: 'LOGIN_PHONE', phone: '9876543210' });
  s = reducer(s, { type: 'VERIFY_OTP', role });
  s = reducer(s, { type: 'SELECT_ROLE', role });
  s = reducer(s, { type: 'SUBMIT_KYC' });
  return reducer(s, { type: 'APPROVE_KYC', now: NOW });
}

/** Tick until the simulator creates something (or give up). */
function tickUntil(s: PartnerState, done: (x: PartnerState) => boolean, from = NOW) {
  let t = from;
  for (let i = 0; i < 400 && !done(s); i++) {
    t += 1000;
    s = reducer(s, { type: 'TICK', now: t, rand: 0.42 });
  }
  return { s, t };
}

const serverOrder = (id: string, status: VendorOrder['status'], extra: Partial<VendorOrder> = {}): VendorOrder => ({
  id, code: 'LL-M-10001', customerName: 'Ravi', customerArea: 'CP', address: '12 Barakhamba Rd, CP', distanceKm: 1.2,
  placedAt: NOW, acceptBy: NOW + 300000, status, payment: 'Cash on delivery', deliveryFee: 30, seen: false, handoverOtp: '',
  items: [
    { medId: 'm1', name: 'Dolo 650', pack: '15 tabs', qty: 2, price: 31, rx: false, packed: false, unavailable: false },
    { medId: 'm2', name: 'Crocin', pack: '20 tabs', qty: 1, price: 42, rx: false, packed: false, unavailable: false },
  ],
  ...extra,
});
const ID1 = 'a'.repeat(24);
const ID2 = 'b'.repeat(24);

test('pharmacy orders come only from the server — the simulator creates none', () => {
  const start = approved('vendor');
  expect(start.orders).toHaveLength(0);
  const { s } = tickUntil(start, () => false);
  expect(s.orders).toHaveLength(0);
});

test('server sync keeps packing ticks and missing items marked on this phone', () => {
  let s = reducer(approved('vendor'), { type: 'VENDOR_SYNC', orders: [serverOrder(ID1, 'packing')] });
  s = reducer(s, { type: 'TOGGLE_PACKED', id: ID1, medId: 'm1' });
  s = reducer(s, { type: 'SET_UNAVAILABLE', id: ID1, medId: 'm2', unavailable: true, substitute: 'Calpol' });
  s = reducer(s, { type: 'VENDOR_SYNC', orders: [serverOrder(ID1, 'packing')] });
  const o = s.orders.find((x) => x.id === ID1)!;
  expect(o.items[0].packed).toBe(true);
  expect(o.items[1]).toMatchObject({ unavailable: true, substitute: 'Calpol' });
  expect(orderTotal(o)).toBe(2 * 31 + 30);
  // Once the server moves on (ready), its version wins.
  s = reducer(s, { type: 'VENDOR_SYNC', orders: [serverOrder(ID1, 'ready')] });
  expect(s.orders[0].items[0].packed).toBe(false);
});

test('an offer that disappears from the server is kept as passed on', () => {
  let s = reducer(approved('vendor'), { type: 'VENDOR_SYNC', orders: [serverOrder(ID1, 'new'), serverOrder(ID2, 'new')] });
  s = reducer(s, { type: 'VENDOR_SYNC', orders: [serverOrder(ID2, 'packing')] });
  expect(s.orders.find((o) => o.id === ID1)).toMatchObject({ status: 'rejected', rejectReason: 'Passed to another pharmacy' });
  expect(s.orders.find((o) => o.id === ID2)!.status).toBe('packing');
});

test('handover of a server order waits for the server (delivery code check)', () => {
  let s = reducer(approved('vendor'), { type: 'VENDOR_SYNC', orders: [serverOrder(ID1, 'ready', { rider: { name: 'x', phone: '', vehicle: '' } })] });
  s = reducer(s, { type: 'HANDOVER', id: ID1, now: NOW, otp: '1234' });
  expect(s.orders[0].status).toBe('ready');
  s = reducer(s, { type: 'VENDOR_ORDER', order: serverOrder(ID1, 'completed', { completedAt: NOW }) });
  expect(s.orders[0].status).toBe('completed');
});

test('store status and catalogue follow the server', () => {
  let s = reducer(approved('vendor'), { type: 'VENDOR_SYNC', open: false, categories: [{ id: 'fever', label: 'Fever & pain' }] });
  expect(s.isStoreOpen).toBe(false);
  expect(s.categories.map((c) => c.id)).toEqual(['fever']);
});

const serverBooking = (id: string, status: Booking['status'], extra: Partial<Booking> = {}): Booking => ({
  id, code: 'LL-N-10001', patientName: 'Kamla Devi', patientAge: 78, patientGender: 'Female', condition: 'Hip fracture', serviceId: 'n1',
  serviceName: 'Elderly care', packageLabel: '12-hour day shift', startAt: NOW + 86400000, hours: 12, address: '12 Barakhamba Rd, CP', area: 'CP',
  distanceKm: 1.1, familyName: 'Ravi', familyRelation: 'Mother', careNotes: ['Diabetic diet'], amount: 1200, payout: 1020, status, requestedAt: NOW,
  respondBy: NOW + 900000, seen: false, notes: '', completionOtp: '',
  tasks: [{ id: 't1', label: 'Vitals', time: 'On arrival', done: false }],
  ...extra,
});

test('caretaker requests come only from the server — the simulator creates none', () => {
  const start = approved('caretaker');
  expect(start.bookings).toHaveLength(0);
  const { s } = tickUntil(start, () => false);
  expect(s.bookings).toHaveLength(0);
});

test('server bookings sync; ratings become reviews; withdrawn requests are kept as passed on', () => {
  let s = reducer(approved('caretaker'), { type: 'CARETAKER_SYNC', bookings: [serverBooking(ID1, 'requested'), serverBooking(ID2, 'completed', { rating: 5, ratingText: 'Very kind', completedAt: NOW })] });
  expect(s.reviews).toEqual([expect.objectContaining({ id: `r-${ID2}`, stars: 5, text: 'Very kind' })]);
  s = reducer(s, { type: 'CARETAKER_SYNC', bookings: [serverBooking(ID2, 'completed', { rating: 5 })] });
  expect(s.bookings.find((b) => b.id === ID1)).toMatchObject({ status: 'declined', declineReason: 'Passed to another caretaker' });
});

test('completing a server booking waits for the server (family code check)', () => {
  let s = reducer(approved('caretaker'), { type: 'CARETAKER_SYNC', bookings: [serverBooking(ID1, 'in_progress')] });
  s = reducer(s, { type: 'COMPLETE_BOOKING', id: ID1, now: NOW, otp: '1234' });
  expect(s.bookings[0].status).toBe('in_progress');
  s = reducer(s, { type: 'CARETAKER_BOOKING', booking: serverBooking(ID1, 'completed', { completedAt: NOW }) });
  expect(s.bookings[0].status).toBe('completed');
});

test('availability, schedule, leave and services follow the server', () => {
  const s = reducer(approved('caretaker'), { type: 'CARETAKER_SYNC', available: false, schedule: { mon: ['night'] }, leaveDates: ['2026-12-01'], services: ['n1'] });
  expect(s.isAvailable).toBe(false);
  expect(s.schedule.mon).toEqual(['night']);
  expect(s.leaveDates).toEqual(['2026-12-01']);
  expect(s.services.filter((x) => x.enabled).map((x) => x.id)).toEqual(['n1']);
});

test('requests only use open slots and skip leave days', () => {
  const onlyFriday: WeeklySchedule = { mon: [], tue: [], wed: [], thu: [], fri: ['afternoon'], sat: [], sun: [] };
  const friday = startOfDay(NOW) + 2 * 86400000; // NOW is a Wednesday
  expect(nextOpenSlot({ schedule: onlyFriday, leaveDates: [] }, NOW)).toBe(friday + 14 * 3600000);
  // Friday on leave leaves no open slot inside the 7-day window.
  expect(nextOpenSlot({ schedule: onlyFriday, leaveDates: [isoDate(friday)] }, NOW)).toBeNull();

  const closed: WeeklySchedule = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };
  let s = { ...approved('caretaker'), schedule: closed };
  ({ s } = tickUntil(s, () => false));
  expect(s.bookings.some((b) => b.status === 'requested')).toBe(false);
});

test('a new partner starts with no earnings — money only ever comes from the server', () => {
  const s = approved('vendor');
  expect(s.ledger).toEqual({ vendor: [], caretaker: [] });
  expect(s.balance).toBe(0);
  expect(s.commissionPercent).toBeNull();
});

test('earnings, fee and balance are the server’s; cash and payouts are not counted as sales', () => {
  const at = new Date(NOW).toISOString();
  const s = reducer(approved('vendor'), {
    type: 'EARNINGS_SYNC',
    earnings: {
      balance: -65, commissionPercent: 15, pendingPayouts: 0,
      entries: [
        { id: 'a', kind: 'earning', amount: 385, bookingCode: 'LL-M-1', gross: 450, commission: 65, at },
        { id: 'b', kind: 'cash_collected', amount: -450, bookingCode: 'LL-M-1', gross: 450, at },
      ],
    },
  });
  expect(s.balance).toBe(-65);
  expect(s.commissionPercent).toBe(15);
  expect(earningsSummary(s.ledger.vendor, NOW)).toMatchObject({ todayGross: 450, todayNet: 385, weekCommission: 65, todayJobs: 1 });
  expect(s.ledger.vendor[1]).toMatchObject({ kind: 'cash', net: -450, gross: 0, commission: 0 });
});

test('a price the admin changes replaces the one on the phone; the switch stays', () => {
  const svc = { id: 'n1', name: 'Elderly care', unit: '12-hour day shift' };
  let s = reducer(approved('caretaker'), { type: 'CARETAKER_SYNC', services: ['n1'], catalog: [{ ...svc, rate: 1200, share: 1020 }] });
  s = reducer(s, { type: 'CARETAKER_SYNC', catalog: [{ ...svc, rate: 1500, share: 1275 }] });
  expect(s.services[0]).toMatchObject({ rate: 1500, share: 1275, enabled: true });
});

test('logout resets the session', () => {
  let s = approved('vendor');
  s = reducer(s, { type: 'LOGOUT', now: NOW });
  expect(s.session.isLoggedIn).toBe(false);
  expect(s.session.role).toBeNull();
});
