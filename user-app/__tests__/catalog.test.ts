/**
 * The catalogue loader fills data/catalog.ts from the API in the shapes the
 * screens use. Fixtures are real responses from the backend
 * (GET /api/v1/public/catalog and /public/bootstrap?app=user).
 */

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const snapshot = require('./fixtures/catalog-snapshot.json');
const bootstrap = require('./fixtures/bootstrap-user.json');

function mockServer(ok = true) {
  (globalThis as any).fetch = jest.fn(async (url: string) => {
    if (!ok) throw new Error('offline');
    const body = url.includes('/public/catalog') ? snapshot : bootstrap;
    return { ok: true, status: 200, json: async () => body };
  });
}

beforeEach(() => {
  jest.resetModules();
});

test('fills the screens’ lists from the server', async () => {
  mockServer();
  const C = require('../src/data/catalog');
  const builtInDoctor = C.doctors.find((d: any) => d.id === 'd2');
  const { catalogReady } = require('../src/api/catalog');
  await catalogReady();

  const api = snapshot.data;
  expect(C.doctors.map((d: any) => d.id)).toEqual(api.doctors.map((d: any) => d.id));
  const d2 = C.doctors.find((d: any) => d.id === 'd2');
  expect(d2.photo).toBe(builtInDoctor.photo); // no photo uploaded → keeps the bundled one
  expect(typeof d2.rating).toBe('string');
  expect(typeof d2.languages).toBe('string');
  expect(d2.exp).toBe(api.doctors.find((d: any) => d.id === 'd2').experienceYears);

  expect(C.medCategories[0].tint).toEqual({ bg: api['medicine-categories'][0].tintBg, fg: api['medicine-categories'][0].tintFg });
  expect(C.labItems[0]).toMatchObject({ tests: api['lab-tests'][0].testsCount, tat: api['lab-tests'][0].turnaround });
  expect(C.labSlots).toEqual(api['lab-slots'].map((s: any) => s.label));
  expect(C.nursingServices[0].packages[0].id).toBe(api['nursing-services'][0].packages[0].code);
  expect(C.ambulanceTypes[0].fare).toMatch(/^₹[\d,]+ – [\d,]+$/);
  expect(C.hospitals.length).toBe(api.hospitals.length);
  expect(C.bloodBanks[0].groups).toEqual(api['blood-banks'][0].groups);
  expect(C.bloodBanks[0]).not.toHaveProperty('stock');
  expect(C.membershipPlans.map((p: any) => p.id)).toEqual(api['membership-plans'].map((p: any) => p.id));
});

test('reads service switches from bootstrap', async () => {
  mockServer();
  const { catalogReady, serviceOn } = require('../src/api/catalog');
  await catalogReady();
  for (const [key, on] of Object.entries(bootstrap.data.services)) expect(serviceOn(key)).toBe(on);
});

test('keeps the built-in catalogue when offline', async () => {
  mockServer(false);
  const C = require('../src/data/catalog');
  const before = C.doctors.map((d: any) => d.id);
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const { catalogReady, serviceOn } = require('../src/api/catalog');
  await catalogReady();
  expect(C.doctors.map((d: any) => d.id)).toEqual(before);
  expect(serviceOn('ambulance')).toBe(true);
  warn.mockRestore();
});

test('uses the saved copy on the next launch, even offline', async () => {
  mockServer();
  require('../src/data/catalog');
  await require('../src/api/catalog').catalogReady();

  // "Restart the app": fresh modules, but the same phone storage.
  const storage = require('@react-native-async-storage/async-storage');
  jest.resetModules();
  jest.doMock('@react-native-async-storage/async-storage', () => storage);
  mockServer(false);
  const C = require('../src/data/catalog');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await require('../src/api/catalog').catalogReady();
  expect(C.doctors.map((d: any) => d.id)).toEqual(snapshot.data.doctors.map((d: any) => d.id));
  warn.mockRestore();
});
