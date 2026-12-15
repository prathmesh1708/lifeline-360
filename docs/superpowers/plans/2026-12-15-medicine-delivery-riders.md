# Medicine Delivery Riders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Lifeline delivery riders to medicine orders — a second kind of driver in the Driver app who is dispatched when a pharmacy packs an order, tracked live by the customer, and who closes the order with the customer's OTP.

**Architecture:** A `kind` (`ambulance` | `delivery`) on the existing driver `Partner` profile — no new login role or collection. A new `deliveryDispatch.service.js` mirrors the ambulance dispatcher (one offer at a time, countdown, timeout → next, restart recovery) but ranks riders near the *pharmacy* and locks them with a separate `DriverPresence.busyWithOrder`. `MedicineOrder` gains one status, `picked_up`, and a `delivery` sub-document. If no rider takes the order it stays `ready` and the pharmacy delivers it itself, exactly as today.

**Tech Stack:** Node 20 ESM, Express 4, Mongoose 8, Zod 4, Socket.IO; React 19 + Vite with the `app-kit` React Native compatibility layer for the apps.

**Spec:** `docs/superpowers/specs/2026-12-15-medicine-delivery-rider-design.md`

## Global Constraints

- Delivery rider search radius: **20 km** default, as `ops.deliveryRadiusKm`, min 1, max 100 — its own setting, not a reuse of `ops.maxDispatchRadiusKm` (15) or `medicine.maxRadiusKm` (8).
- Rider offer countdown: **45 seconds** default, as `ops.deliveryOfferSeconds`, min 15, max 180.
- The customer's delivery code stays **4 digits** and is the existing `MedicineOrder.deliveryOtp`. Do not generate a second code.
- Order status order is `searching → new → quote_sent → packing → ready → picked_up → delivered`. `picked_up` is the only new status.
- **The delivery fee goes to the rider**; the pharmacy's commission stays on the medicines only.
- **`kind` is set once** on the first profile save and is read-only to the rider thereafter.
- **An order is never stuck:** if no rider accepts, the order stays `ready` and the pharmacy keeps its existing ability to deliver and close it.
- A rider is never offered an ambulance trip and an ambulance driver is never offered a delivery.
- Phone numbers are not exchanged between rider and customer (match the existing `orderOut` rule).
- App sources under `frontend/src/modules/{driver,user,partner}-app/` are **CRLF** and are **not** Prettier-formatted. Preserve line endings; do not reformat.
- Backend files are Prettier-formatted (`npm run format:check` in `backend/`).
- API tests are plain scripts using the `ok(name, condition, detail)` helper, not `node:test`. Unit tests in `backend/tests/unit/` use `node --test`.
- Every API test suite is run with admin credentials passed in (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` defaults `admin@lifeline360.in` / `Admin@123456`) and must be registered in `ORDER` in `backend/tests/run-api-tests.mjs`.

## Review Focus

1. **A rider goes offline or loses GPS while holding an order** — `busyWithOrder` must be releasable, and the order must return to `ready` so the pharmacy or another rider can take it, not sit forever with a rider who is gone. (code Task 4, test Task 12)
2. **Two riders accept the same offer in the same instant** — only one may win; the loser gets a clear "no longer available" and is freed, not left locked. (code Task 4, test Task 6)
3. **A pharmacy marks an order delivered while a rider holds it** — must be refused, or the pharmacy earning, the stock reduction and the cash record all run twice. (Task 6)
4. **An existing driver row with no `kind`** — written before this feature — must be read as `ambulance` everywhere and must never be matched by the rider search, including on a database that has not run the migration. (code Task 1, tests Task 4 and Task 11)
5. **A COD order that the customer pays online after the rider is assigned** — the rider must be shown ₹0 to collect, and `recordCashPayment` must not run on top of the settled online payment. (Task 6)

---

## Task 1: Driver kind on the partner profile

**Files:**
- Modify: `backend/src/validation/partnerSchemas.js`
- Modify: `backend/src/services/partner.service.js`
- Modify: `backend/src/controllers/partner/partner.controller.js`
- Create: `backend/src/scripts/migrateDriverKind.js`
- Modify: `backend/package.json` (script `migrate:driver-kind`)
- Test: `backend/tests/unit/driverKind.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `driverKind(partner): 'ambulance' | 'delivery'` from `backend/src/services/partner.service.js` — returns `'delivery'` only when `partner.details.kind === 'delivery'`, so a missing `kind` reads as `'ambulance'`.
  - `driverProfileSchema(kind: 'ambulance' | 'delivery'): ZodObject` from `backend/src/validation/partnerSchemas.js`.
  - `PROFILE_SCHEMAS.driver` stays exported and equals `driverProfileSchema('ambulance')`, so existing callers keep working.

- [ ] **Step 1: Write the failing unit tests**

```js
// backend/tests/unit/driverKind.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { driverKind } from '../../src/services/partner.service.js'
import { driverProfileSchema } from '../../src/validation/partnerSchemas.js'

test('a profile with no kind reads as ambulance', () => {
  assert.equal(driverKind({ details: {} }), 'ambulance')
  assert.equal(driverKind({}), 'ambulance')
  assert.equal(driverKind(null), 'ambulance')
})

test('a delivery profile reads as delivery', () => {
  assert.equal(driverKind({ details: { kind: 'delivery' } }), 'delivery')
})

test('the delivery schema requires a vehicle kind, plate and date of birth', () => {
  const r = driverProfileSchema('delivery').safeParse({
    displayName: 'Ravi Kumar', city: 'New Delhi',
    details: { vehicle: { kind: 'bike', plate: 'dl 01 ab 1234', model: 'Splendor' }, dob: '1995-04-02' },
  })
  assert.equal(r.success, true)
  assert.equal(r.data.details.vehicle.plate, 'DL01AB1234')
  assert.equal(r.data.details.kind, 'delivery')
})

test('a rider under 18 is rejected', () => {
  const dob = new Date(Date.now() - 17 * 365.25 * 86400000).toISOString().slice(0, 10)
  const r = driverProfileSchema('delivery').safeParse({
    displayName: 'Too Young', city: 'New Delhi',
    details: { vehicle: { kind: 'bike', plate: 'DL01AB1234', model: 'Splendor' }, dob },
  })
  assert.equal(r.success, false)
  assert.match(JSON.stringify(r.error.issues), /18/)
})

test('the delivery schema rejects an ambulance type', () => {
  const r = driverProfileSchema('delivery').safeParse({
    displayName: 'Ravi', city: 'New Delhi',
    details: { vehicle: { kind: 'als', plate: 'DL01AB1234', model: 'X' }, dob: '1995-04-02' },
  })
  assert.equal(r.success, false)
})

test('the ambulance schema still requires an ambulance type', () => {
  const r = driverProfileSchema('ambulance').safeParse({
    displayName: 'Asha', city: 'New Delhi',
    details: { experienceYears: 3, vehicle: { plate: 'DL01AA0001', model: 'Force Traveller' } },
  })
  assert.equal(r.success, false)
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && node --test tests/unit/driverKind.test.mjs`
Expected: FAIL — `driverKind` and `driverProfileSchema` are not exported.

- [ ] **Step 3: Implement `driverProfileSchema(kind)` in `backend/src/validation/partnerSchemas.js`**

Keep the existing driver object as the `ambulance` branch. The `delivery` branch takes `displayName`, `city`, `area` the same way, and `details`:
`kind` literal `'delivery'` with a default, `email` (same optional-email union as the ambulance branch), `dob` (`YYYY-MM-DD` regex, refined so the date is at least 18 years before today, message mentioning 18), and `vehicle` with `kind` an enum of `bike | scooter | other`, the shared `plate` transform/validator, `model` required, `year` optional with the same bounds. Re-point `PROFILE_SCHEMAS.driver` at `driverProfileSchema('ambulance')`.

- [ ] **Step 4: Implement `driverKind(partner)` in `backend/src/services/partner.service.js`, and widen `blockers`**

In `blockers`, replace the single driver line with a branch on `driverKind`: ambulance keeps `'Add your ambulance details'`; delivery pushes `'Add your vehicle details'` when there is no `details.vehicle.plate` and `'Add your date of birth'` when there is no `details.dob`.

- [ ] **Step 5: Run the unit tests to verify they pass**

Run: `cd backend && node --test tests/unit/driverKind.test.mjs`
Expected: PASS (6 tests).

- [ ] **Step 6: Wire the kind into `updateProfile` in `backend/src/controllers/partner/partner.controller.js`**

Before parsing: for role `driver`, resolve the kind as the profile's existing `details.kind` when it has one, otherwise `req.body.details?.kind === 'delivery' ? 'delivery' : 'ambulance'`; parse with `driverProfileSchema(thatKind)` and force `body.details.kind = thatKind`, so a later request cannot change it. Keep the existing `AmbulanceType.exists` check and the `DriverPresence.ambulanceType` write for the ambulance kind only.

- [ ] **Step 7: Write the migration script `backend/src/scripts/migrateDriverKind.js`**

Connects with `MONGODB_URI`, runs `Partner.updateMany({ role: 'driver', 'details.kind': { $exists: false } }, { $set: { 'details.kind': 'ambulance' } })`, logs the modified count, disconnects. Follow the shape of the existing `migrateHospitalBeds.js`. Add `"migrate:driver-kind": "node src/scripts/migrateDriverKind.js"` to `backend/package.json`.

- [ ] **Step 8: Verify formatting and commit**

Run: `cd backend && npx prettier --write src/validation/partnerSchemas.js src/services/partner.service.js src/controllers/partner/partner.controller.js src/scripts/migrateDriverKind.js && node --test tests/unit`
Expected: all unit tests PASS.

```bash
git add backend/src/validation/partnerSchemas.js backend/src/services/partner.service.js backend/src/controllers/partner/partner.controller.js backend/src/scripts/migrateDriverKind.js backend/package.json backend/tests/unit/driverKind.test.mjs
git commit -m "Add ambulance/delivery kind to the driver partner profile

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 2: KYC document types per driver kind

**Files:**
- Modify: `backend/src/models/partners/index.js`
- Modify: `backend/src/services/partner.service.js` (`documentChecklist`)
- Modify: `backend/src/scripts/seed.js`
- Modify: `frontend/src/modules/admin-panel/pages/partners/PartnerPages.jsx`
- Test: `backend/tests/api/p4-kyc.test.mjs` (extend)

**Interfaces:**
- Consumes: `driverKind(partner)` from Task 1.
- Produces: `KycDocType.kind: '' | 'ambulance' | 'delivery'` (`''` = applies to every kind of that role). `documentChecklist(partner)` keeps its signature and return shape.

- [ ] **Step 1: Write the failing API assertions**

Append to `backend/tests/api/p4-kyc.test.mjs`, after its existing driver registration block, using that file's `j` / `ok` / `signIn` helpers:

```js
// delivery riders get their own document list
const rider = await signIn('9800000099', 'driver')
await j('PUT', '/partner/profile', { displayName: 'Ravi Rider', city: 'New Delhi', details: { kind: 'delivery', dob: '1995-04-02', vehicle: { kind: 'bike', plate: 'DL05RD0099', model: 'Splendor' } } }, T(rider))
let rd = (await j('GET', '/partner/me', null, T(rider))).b.data
const codes = (rd.documents || []).map((d) => d.type)
ok('rider is asked for Aadhaar', codes.includes('aadhaar'), codes)
ok('rider is not asked for a PUC or BLS certificate', !codes.includes('puc') && !codes.includes('first_aid'), codes)
ok('rider is still asked for a driving licence', codes.includes('dl'), codes)
ok('rider kind is fixed after the first save', rd.partner.details.kind === 'delivery', rd.partner.details)
await j('PUT', '/partner/profile', { displayName: 'Ravi Rider', city: 'New Delhi', details: { kind: 'ambulance', dob: '1995-04-02', vehicle: { kind: 'bike', plate: 'DL05RD0099', model: 'Splendor' } } }, T(rider))
rd = (await j('GET', '/partner/me', null, T(rider))).b.data
ok('rider cannot switch itself to ambulance', rd.partner.details.kind === 'delivery', rd.partner.details)
```

- [ ] **Step 2: Run the suite to verify the new assertions fail**

Run: `cd backend && npm run test:api 2>&1 | grep -E "FAIL.*(Aadhaar|PUC|rider)"`
Expected: FAIL lines for the Aadhaar and PUC assertions.

- [ ] **Step 3: Add `kind` to `kycDocTypeSchema` in `backend/src/models/partners/index.js`**

`kind: { type: String, enum: ['', 'ambulance', 'delivery'], default: '' }`, documented as "empty = every kind of this role; drivers only".

- [ ] **Step 4: Filter the checklist by kind in `documentChecklist`**

For role `driver`, add `kind: { $in: ['', driverKind(partner)] }` to the `KycDocType.find` filter. Other roles are unaffected.

- [ ] **Step 5: Seed the rider document types in `backend/src/scripts/seed.js`**

Add one idempotent block next to the other document-type blocks: set `kind: 'ambulance'` on driver types `puc` and `first_aid` where `kind` is unset; retitle `rc` to `Vehicle registration (RC)` so it reads correctly for a bike; upsert a driver type `aadhaar` — title `Aadhaar card`, `numberLabel: 'Aadhaar number'`, `kind: 'delivery'`, `required: true`, `photoOptional: false`, `sortOrder: 15`. Log what changed, as the neighbouring blocks do.

- [ ] **Step 6: Add the Kind field to the admin Document types editor**

In `frontend/src/modules/admin-panel/pages/partners/PartnerPages.jsx`, add `kind: ''` to `EMPTY_TYPE`, a `Kind` select (`All kinds` / `Ambulance` / `Delivery`) shown only when the type's role is `driver`, and a Kind column in that table.

- [ ] **Step 7: Re-seed and run the suite**

Run: `cd backend && npm run seed && npm run test:api 2>&1 | tail -20`
Expected: no FAIL lines; the new rider assertions PASS.

- [ ] **Step 8: Commit**

```bash
git add backend/src/models/partners/index.js backend/src/services/partner.service.js backend/src/scripts/seed.js backend/tests/api/p4-kyc.test.mjs frontend/src/modules/admin-panel/pages/partners/PartnerPages.jsx
git commit -m "Ask delivery riders for their own KYC documents

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 3: Order and presence schema for a rider leg

**Files:**
- Modify: `backend/src/models/bookings/MedicineOrder.js`
- Modify: `backend/src/models/partners/DriverPresence.js`
- Modify: `backend/src/services/medicine.service.js` (`orderOut`)
- Test: `backend/tests/unit/orderOut.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `MEDICINE_STATUSES` includes `'picked_up'`; `MEDICINE_ACTIVE` includes `'picked_up'`.
  - `MedicineOrder.delivery` — `{ rider, riderSnapshot: { name, vehicle, plate }, offer: { rider, expiresAt }, offers: [{ rider, distanceKm, etaMinutes, offeredAt, response, reason, at }], assignedAt, pickedUpAt, noRiderAt }`.
  - `DriverPresence.kind: 'ambulance' | 'delivery'` (default `'ambulance'`) and `DriverPresence.busyWithOrder` (`ref: 'MedicineOrder'`, default `null`).
  - `orderOut(o, viewer)` accepts a new viewer `'rider'`.

- [ ] **Step 1: Write the failing unit tests**

```js
// backend/tests/unit/orderOut.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { orderOut } from '../../src/services/medicine.service.js'

const base = () => ({
  _id: 'o1', code: 'LL-M-10001', status: 'picked_up', items: [{ medicine: 'm1', name: 'Dolo', qty: 2, price: 31 }],
  paymentMethod: 'cod', deliveryOtp: '4321', timeline: [],
  totals: { items: 62, deliveryFee: 30, total: 92, commission: 9 },
  address: { line: '12 Barakhamba Road', area: 'CP', city: 'New Delhi', location: { lat: 28.63, lng: 77.21 } },
  vendorSnapshot: { name: 'CP Chemist', area: 'CP', phone: '+911100000000' },
  customer: { name: 'Neha Sharma' },
  delivery: { rider: 'r1', riderSnapshot: { name: 'Ravi Kumar', vehicle: 'bike', plate: 'DL05RD0099' }, pickedUpAt: new Date() },
})

test('the customer sees the rider but not their phone', () => {
  const out = orderOut(base(), 'customer')
  assert.equal(out.rider.name, 'Ravi Kumar')
  assert.equal(out.rider.plate, 'DL05RD0099')
  assert.equal(out.rider.phone, undefined)
})

test('the customer still sees the delivery code once picked up', () => {
  assert.equal(orderOut(base(), 'customer').deliveryOtp, '4321')
})

test('the rider sees the pickup, the drop and what to collect, but never the code', () => {
  const out = orderOut(base(), 'rider')
  assert.equal(out.pickup.name, 'CP Chemist')
  assert.equal(out.drop.line, '12 Barakhamba Road')
  assert.equal(out.collectAmount, 92)
  assert.equal(out.customerName, 'Neha')
  assert.equal(out.deliveryOtp, undefined)
})

test('a prepaid order tells the rider to collect nothing', () => {
  const o = { ...base(), paymentMethod: 'online', payment: { status: 'paid', method: 'online', amount: 92 } }
  assert.equal(orderOut(o, 'rider').collectAmount, 0)
})

test('the pharmacy never sees the delivery code', () => {
  assert.equal(JSON.stringify(orderOut(base(), 'vendor')).includes('4321'), false)
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && node --test tests/unit/orderOut.test.mjs`
Expected: FAIL — no `rider` block and no `'rider'` viewer.

- [ ] **Step 3: Extend the schemas**

In `MedicineOrder.js` add `'picked_up'` to `MEDICINE_STATUSES` (between `ready` and `delivered`) and to `MEDICINE_ACTIVE`, add the `delivery` sub-document from the Interfaces block with the `offers[].response` enum `['accepted', 'declined', 'timeout', 'withdrawn']`, and add indexes on `{ 'delivery.rider': 1, status: 1 }` and `{ 'delivery.offer.rider': 1, status: 1 }`. In `DriverPresence.js` add `kind` and `busyWithOrder`, and an index `{ online: 1, kind: 1, busyWithOrder: 1 }`.

- [ ] **Step 4: Extend `orderOut` in `backend/src/services/medicine.service.js`**

Customer view: add `rider` (`{ name, vehicle, plate }` from `delivery.riderSnapshot`, `null` when unassigned) and extend the `deliveryOtp` status list to `['packing', 'ready', 'picked_up']`. Add a `'rider'` viewer returning `{ id, code, status, paymentMethod, items, pickup: { name, area, phone, location } from vendorSnapshot/the vendor's partner location, drop: the address, customerName: first name only, collectAmount: 0 when payment.status is 'paid' or paymentMethod is 'online', else totals.total, deliveryFee: totals.deliveryFee, acceptBy: delivery.offer?.expiresAt, distanceKm, pickedUpAt }` and no `deliveryOtp`.

- [ ] **Step 5: Run the unit tests to verify they pass**

Run: `cd backend && node --test tests/unit/orderOut.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add backend/src/models/bookings/MedicineOrder.js backend/src/models/partners/DriverPresence.js backend/src/services/medicine.service.js backend/tests/unit/orderOut.test.mjs
git commit -m "Add the picked_up status, the delivery sub-document and the rider view

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 4: Rider dispatch service

**Files:**
- Create: `backend/src/services/deliveryDispatch.service.js`
- Modify: `backend/src/config/settingsRegistry.js`
- Modify: `backend/src/config/notificationTemplates.js`
- Modify: `backend/src/services/medicine.service.js` (`markReady` triggers dispatch)
- Modify: `backend/src/services/dispatch.service.js` (`setOnline` sets `presence.kind`; releases the order lock when a rider goes offline)
- Modify: `backend/src/server.js`
- Test: `backend/tests/unit/deliveryDispatch.test.mjs`

**Interfaces:**
- Consumes: `driverKind` (Task 1); `MedicineOrder.delivery`, `DriverPresence.kind`/`busyWithOrder`, `orderOut(o, 'rider')` (Task 3).
- Produces, from `backend/src/services/deliveryDispatch.service.js`:
  - `riderCandidates(order, from: {lat,lng}, radiusKm: number): Promise<Array<{ rider: ObjectId, presence, km: number, etaMinutes: number }>>` — approved `delivery` partners, online, `busyWithOrder: null`, GPS newer than 3 minutes, within `radiusKm`, nearest first.
  - `offerToNextRider(orderId): Promise<void>` — offers to the nearest candidate not yet asked; sets `delivery.noRiderAt` and stops when none is left.
  - `endRiderOffer(orderId, riderId, response: 'declined'|'timeout'|'withdrawn', reason?): Promise<boolean>`
  - `acceptDelivery(riderId, orderId): Promise<MedicineOrder>`
  - `markPickedUp(riderId, orderId): Promise<MedicineOrder>`
  - `releaseRider(riderId): Promise<void>` — clears `busyWithOrder` and withdraws any live offer, returning the order to `ready`.
  - `offerReadyOrdersTo(riderId): Promise<void>` — called when a rider goes online; re-offers nearby `ready` orders that have `delivery.noRiderAt` and no rider.
  - `recoverDelivery(): Promise<void>`
- New settings: `ops.deliveryRadiusKm` (number, default 20, min 1, max 100) and `ops.deliveryOfferSeconds` (number, default 45, min 15, max 180, `public: true`, `apps: ['driver']`).
- New notification template key: `driver.new_delivery`.

- [ ] **Step 1: Write the failing unit test for candidate filtering**

```js
// backend/tests/unit/deliveryDispatch.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { rankRiders } from '../../src/services/deliveryDispatch.service.js'

const now = Date.now()
const fresh = new Date(now - 10_000)
const stale = new Date(now - 10 * 60_000)
const shop = { lat: 28.6315, lng: 77.2167 }

const rows = [
  { user: 'near', kind: 'delivery', online: true, busyWithOrder: null, location: { lat: 28.635, lng: 77.22 }, locationAt: fresh },
  { user: 'far', kind: 'delivery', online: true, busyWithOrder: null, location: { lat: 29.5, lng: 77.9 }, locationAt: fresh },
  { user: 'stale', kind: 'delivery', online: true, busyWithOrder: null, location: { lat: 28.633, lng: 77.218 }, locationAt: stale },
  { user: 'busy', kind: 'delivery', online: true, busyWithOrder: 'o9', location: { lat: 28.632, lng: 77.217 }, locationAt: fresh },
  { user: 'ambulance', kind: 'ambulance', online: true, busyWithOrder: null, location: { lat: 28.632, lng: 77.217 }, locationAt: fresh },
  { user: 'nokind', online: true, busyWithOrder: null, location: { lat: 28.632, lng: 77.217 }, locationAt: fresh },
]

test('only free, online, fresh delivery riders inside the radius are ranked', () => {
  const ranked = rankRiders(rows, shop, 20, [])
  assert.deepEqual(ranked.map((r) => String(r.rider)), ['near'])
})

test('a presence row with no kind is never treated as a rider', () => {
  assert.equal(rankRiders(rows, shop, 20, []).some((r) => String(r.rider) === 'nokind'), false)
})

test('riders already asked are skipped', () => {
  assert.deepEqual(rankRiders(rows, shop, 20, ['near']), [])
})

test('a wider radius reaches the far rider, nearest first', () => {
  assert.deepEqual(rankRiders(rows, shop, 200, []).map((r) => String(r.rider)), ['near', 'far'])
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && node --test tests/unit/deliveryDispatch.test.mjs`
Expected: FAIL — the module does not exist.

- [ ] **Step 3: Implement `rankRiders(presenceRows, from, radiusKm, excludeRiderIds)` in `backend/src/services/deliveryDispatch.service.js`**

A pure function: keep rows with `kind === 'delivery'`, `online`, `busyWithOrder` falsy, `locationAt` newer than the 3-minute staleness window `dispatch.service.js` already uses, `isPoint(location)`, `distanceKm(location, from) <= radiusKm`, and whose `user` is not in `excludeRiderIds`; return `[{ rider: row.user, presence: row, km, etaMinutes }]` sorted by `km`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd backend && node --test tests/unit/deliveryDispatch.test.mjs`
Expected: PASS (4 tests).

- [ ] **Step 5: Implement the rest of `deliveryDispatch.service.js`**

Follow `backend/src/services/dispatch.service.js` for structure: a module-level `timers` map with `clearTimer`, in-process `setTimeout`, and a `recoverDelivery()` that re-arms or expires anything mid-offer on boot.

- `riderCandidates` loads approved `delivery` partners (`Partner.find({ role: 'driver', status: 'approved', 'details.kind': 'delivery' })`), their `DriverPresence` rows, and passes them through `rankRiders`.
- `offerToNextRider(orderId)` loads the order (must be `status: 'ready'` with no `delivery.rider`), reads `ops.deliveryRadiusKm` and `ops.deliveryOfferSeconds`, uses the **pharmacy's** location (`Partner.details.location` for `order.vendor`, falling back to the delivery address) as `from`, excludes every rider already in `delivery.offers`, and on a candidate sets `delivery.offer = { rider, expiresAt }` and pushes an `delivery.offers` entry in one atomic `findOneAndUpdate` guarded by `{ status: 'ready', 'delivery.offer': { $exists: false } }`. It then emits `emitToUser(rider, 'delivery:offer', orderOut(order, 'rider'))`, sends the `driver.new_delivery` push, emits `emitToOps('ops:order', …)`, and arms the timeout. With no candidate it sets `delivery.noRiderAt` and pushes a timeline entry `{ status: 'ready', by: 'system', note: 'no_rider' }`, leaving the status `ready`.
- `endRiderOffer` mirrors medicine's `endOffer`: clears `delivery.offer`, stamps the offer's `response`/`reason`/`at`, then calls `offerToNextRider`.
- `acceptDelivery(riderId, orderId)` is a single atomic `findOneAndUpdate` filtered on `{ _id, status: 'ready', 'delivery.offer.rider': riderId, 'delivery.offer.expiresAt': { $gt: new Date() } }` setting `delivery.rider`, `delivery.riderSnapshot`, `delivery.assignedAt`, unsetting `delivery.offer`, and stamping the offer `accepted`. It throws `new ApiError(409, 'This delivery is no longer available.', { code: 'OFFER_GONE' })` when the update matches nothing, so a losing rider is told clearly. On success it sets `DriverPresence.busyWithOrder` for that rider and notifies the customer.
- `markPickedUp(riderId, orderId)` moves `ready → picked_up`, sets `delivery.pickedUpAt`, pushes a timeline entry, and notifies.
- `releaseRider(riderId)` clears `busyWithOrder`, and for any order that rider holds in `ready` (assigned but not picked up) clears `delivery.rider`/`riderSnapshot` and re-runs `offerToNextRider`; an order already `picked_up` keeps its rider.
- `offerReadyOrdersTo(riderId)` finds `ready` orders with `delivery.noRiderAt` set, no `delivery.rider` and no live `delivery.offer`, and calls `offerToNextRider` on each.

- [ ] **Step 6: Register the settings and the push template**

Add `ops.deliveryRadiusKm` and `ops.deliveryOfferSeconds` to the Operations group in `backend/src/config/settingsRegistry.js` with the values from Global Constraints. Add to `backend/src/config/notificationTemplates.js`: `{ key: 'driver.new_delivery', to: 'driver', service: 'medicine', title: 'New delivery nearby', body: 'Pick up order {{code}} from {{vendor}}, {{km}} km away. Respond in {{seconds}}s.' }`.

- [ ] **Step 7: Trigger dispatch from `markReady`, and wire presence, offline release and boot recovery**

In `markReady` (`backend/src/services/medicine.service.js`), after the existing `notify(o)`, call `offerToNextRider(o._id)` without awaiting the timer chain (`.catch(console.error)`), imported lazily if needed to avoid a circular import. In `setOnline` (`backend/src/services/dispatch.service.js`): set `presence.kind` from the partner's `driverKind`; when a rider goes **online** call `offerReadyOrdersTo`; when a rider goes **offline** call `releaseRider`. In `backend/src/server.js` add `await recoverDelivery()` next to `await recoverMedicine()`.

- [ ] **Step 8: Verify and commit**

Run: `cd backend && npx prettier --write src/services/deliveryDispatch.service.js src/services/medicine.service.js src/services/dispatch.service.js src/config/settingsRegistry.js src/config/notificationTemplates.js src/server.js && node --test tests/unit`
Expected: all unit tests PASS.

```bash
git add backend/src/services/deliveryDispatch.service.js backend/src/services/medicine.service.js backend/src/services/dispatch.service.js backend/src/config/settingsRegistry.js backend/src/config/notificationTemplates.js backend/src/server.js backend/tests/unit/deliveryDispatch.test.mjs
git commit -m "Offer packed medicine orders to the nearest delivery rider

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 5: Rider endpoints in the Driver app API

**Files:**
- Create: `backend/src/controllers/driver/delivery.controller.js`
- Create: `backend/src/validation/deliverySchemas.js`
- Modify: `backend/src/routes/v1/driver.routes.js`
- Modify: `backend/src/controllers/driver/driver.controller.js`
- Modify: `backend/src/services/partner.service.js`

**Interfaces:**
- Consumes: `acceptDelivery`, `endRiderOffer`, `markPickedUp` (Task 4); `orderOut(o, 'rider')` (Task 3); `driverKind` (Task 1).
- Produces:
  - `requireDriverKind(kind)` from `backend/src/services/partner.service.js` — an async guard taking `req`, throwing `ApiError(403, …, { code: 'WRONG_DRIVER_KIND' })` when the signed-in driver's profile kind differs, and `ApiError(403, …, { code: 'NOT_APPROVED' })` when the profile is not `approved`.
  - Routes under `/api/v1/driver/delivery`: `GET /state`, `POST /offers/:id/accept`, `POST /offers/:id/decline`, `POST /jobs/:id/pickup`, `POST /jobs/:id/delivered`, `GET /jobs`.
  - `riderDeliveredSchema` from `backend/src/validation/deliverySchemas.js` — `{ otp: 4-digit string (required), cashCollected: boolean optional }`.

- [ ] **Step 1: Write the failing API assertions**

Create `backend/tests/api/p16-medicine-delivery.test.mjs` with the header helpers copied from `p7-medicine.test.mjs`, and this first block (the rest of the suite arrives in Task 13):

```js
const amb = await signIn('9800000001', 'driver')       // an approved ambulance driver
const rider = await signIn('9805000001', 'driver')     // an approved delivery rider (see the setup script)
let r = await j('GET', '/driver/delivery/state', null, T(amb))
ok('an ambulance driver cannot open the delivery console', r.s === 403 && r.b.code === 'WRONG_DRIVER_KIND', r.b)
r = await j('GET', '/driver/state', null, T(rider))
ok('a rider cannot open the ambulance console', r.s === 403 && r.b.code === 'WRONG_DRIVER_KIND', r.b)
r = await j('GET', '/driver/delivery/state', null, T(rider))
ok('a rider sees an empty delivery console', r.s === 200 && r.b.data.offer === null && r.b.data.job === null, r.b)
r = await j('POST', '/driver/delivery/jobs/000000000000000000000000/delivered', { otp: '12' }, T(rider))
ok('a 2-digit code is rejected', r.s === 422 && r.b.fieldErrors?.otp, r.b)
```

Create `backend/tests/api/delivery-riders.setup.mjs` modelled on `drivers.setup.mjs`: approved `delivery` partners on `+919805000001` (near the seeded CP pharmacy), `+919805000002` and `+919805000003` (further away, both inside 20 km), and `+919805000099` (status `pending`), each with `details: { kind: 'delivery', dob: '1995-04-02', vehicle: { kind: 'bike', plate, model: 'Splendor' } }`.

The suite's preamble — written once here and used by Tasks 6, 7 and 12 — signs in `rider` (`9805000001`), `rider2` (`9805000002`), `rider3` (`9805000003`) and `riderPending` (`9805000099`) to the `driver` app, signs in `cust` and the pharmacy `v1` exactly as `p7-medicine.test.mjs` does, and defines:

```js
import { io as ioClient } from 'socket.io-client'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5099'
/** Polls the rider console until this order is the offer on screen. */
const waitRiderOffer = async (tok, id) => {
  for (let i = 0; i < 30; i++) {
    const o = (await j('GET', '/driver/delivery/state', null, T(tok))).b.data?.offer
    if (o?.id === id) return o
    await sleep(200)
  }
  return null
}
/** A packed COD order ready to be marked `ready`; `online: true` means the given riders are brought online first. */
const packedOrder = async ({ paymentMethod = 'cod' } = {}) => { /* create → wait for the vendor offer → accept → approve → returns the order */ }
```

`o2` (COD, used in Task 6), `o3` (the customer's own order, used in Task 7), `o4`, `o5` and `o6` (Task 12) each come from one `packedOrder()` call; `o3` is created with `paymentMethod: 'online'` and paid, so Task 6's prepaid assertion and Task 7's tracking both have a prepaid job. Orders belonging to the *other* customer (`other`) are used where an assertion needs an order the signed-in customer may not see.

- [ ] **Step 2: Register the suite and run it to verify it fails**

Add `'p16'` to the end of `ORDER` in `backend/tests/run-api-tests.mjs`, and run the setup script alongside the others.
Run: `cd backend && npm run test:api 2>&1 | grep -E "p16|delivery console"`
Expected: FAIL — the routes return 404.

- [ ] **Step 3: Implement `requireDriverKind(kind)` in `backend/src/services/partner.service.js`**

Loads the signed-in driver's `Partner` row, compares `driverKind(partner)` with the argument, and checks `status === 'approved'`.

- [ ] **Step 4: Implement `backend/src/validation/deliverySchemas.js` and `backend/src/controllers/driver/delivery.controller.js`**

`state(req, res)` returns `{ presence, offer, job }`: `presence` in the same shape `driver.controller.js` already uses; `offer` is the order whose `delivery.offer.rider` is this rider and whose `expiresAt` is in the future, as `orderOut(o, 'rider')` plus `{ offer: { expiresAt, seconds } }`; `job` is the order where `delivery.rider` is this rider and the status is `ready` or `picked_up`. Like the ambulance `state`, clear an orphaned `busyWithOrder` when neither is found. The remaining handlers are thin wrappers over `acceptDelivery`, `endRiderOffer(…, 'declined', reason)`, `markPickedUp` and (Task 6) `riderDelivered`; `jobs` lists this rider's `delivered` orders, newest first, capped at 100.

- [ ] **Step 5: Mount the routes and guard both consoles**

In `backend/src/routes/v1/driver.routes.js` add the six delivery routes with `validate(riderDeliveredSchema)` on `delivered` and `validate(reasonSchema)` on `decline`, behind a `requireDriverKind('delivery')` middleware; put `requireDriverKind('ambulance')` on the existing `/state`, `/status`, `/offers/*` and `/trips/*` routes. `POST /driver/status` stays shared by both kinds.

- [ ] **Step 6: Run the suite to verify the block passes**

Run: `cd backend && npm run test:api 2>&1 | grep -E "p16|FAIL" | head -20`
Expected: the four p16 assertions PASS; no new FAIL lines elsewhere.

- [ ] **Step 7: Commit**

```bash
git add backend/src/controllers/driver/delivery.controller.js backend/src/validation/deliverySchemas.js backend/src/routes/v1/driver.routes.js backend/src/controllers/driver/driver.controller.js backend/src/services/partner.service.js backend/tests/api/p16-medicine-delivery.test.mjs backend/tests/api/delivery-riders.setup.mjs backend/tests/run-api-tests.mjs
git commit -m "Add the delivery rider console endpoints

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 6: Completion, earnings and cash

**Files:**
- Modify: `backend/src/services/medicine.service.js`
- Modify: `backend/src/services/deliveryDispatch.service.js`
- Modify: `backend/src/config/notificationTemplates.js`
- Modify: `backend/src/controllers/driver/delivery.controller.js`

**Interfaces:**
- Consumes: `markPickedUp`, `releaseRider` (Task 4); `recordJobEarning` / `split` / `commissionPercent` from `ledger.service.js`; `recordCashPayment` from `payments.service.js`.
- Produces:
  - `settleOrder(order, { cashCollected, collectedBy, collectedByRole, byRider }): Promise<MedicineOrder>` exported from `backend/src/services/medicine.service.js` — the single place that moves an order to `delivered`, records the pharmacy earning and commission, reduces stock and records cash. `byRider: true` sets `totals.vendorShare = totals.items - commission` (the delivery fee leaves the pharmacy); `false` keeps today's `totals.total - commission`.
  - `riderDelivered(riderId, orderId, { otp, cashCollected }): Promise<MedicineOrder>` from `backend/src/services/deliveryDispatch.service.js`.
  - New template keys `medicine.picked_up` (to the customer) and `vendor.order_delivered` (to the pharmacy).

- [ ] **Step 1: Write the failing API assertions**

Append to `backend/tests/api/p16-medicine-delivery.test.mjs`:

```js
// a rider carries a COD order from ready to delivered
// (o2 is a packed COD order from the shared setup; v1 is its pharmacy)
r = await j('POST', `/partner/vendor/orders/${o2.id}/ready`, null, T(v1)); ok('order ready', r.b.data?.status === 'ready', r.b)
const off2 = await waitRiderOffer(rider, o2.id); ok('nearest rider offered', Boolean(off2), 'no offer')
ok('the rider never sees the delivery code', !JSON.stringify(off2).includes('deliveryOtp'), off2)
ok('the rider is told what to collect', off2?.collectAmount === off2?.total || off2?.collectAmount > 0, off2)
r = await j('POST', `/driver/delivery/offers/${o2.id}/accept`, {}, T(rider2))
ok('a rider who was not offered it cannot accept', r.s === 409 && r.b.code === 'OFFER_GONE', r.b)
r = await j('POST', `/driver/delivery/offers/${o2.id}/accept`, {}, T(rider)); ok('rider accepts', r.s === 200, r.b)
const otp2 = (await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))).b.data.deliveryOtp
r = await j('POST', `/partner/vendor/orders/${o2.id}/delivered`, { otp: otp2 }, T(v1))
ok('the pharmacy cannot close an order a rider holds', r.s === 409 && r.b.code === 'RIDER_ASSIGNED', r.b)
r = await j('POST', `/driver/delivery/jobs/${o2.id}/pickup`, null, T(rider)); ok('picked up', r.b.data?.status === 'picked_up', r.b)
r = await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))
ok('the customer sees the rider', r.b.data?.rider?.name && !JSON.stringify(r.b.data.rider).includes('98050'), r.b.data?.rider)
r = await j('POST', `/driver/delivery/jobs/${o2.id}/delivered`, { otp: otp2 === '1111' ? '2222' : '1111', cashCollected: true }, T(rider))
ok('a wrong code is refused', r.s === 422 && r.b.fieldErrors?.otp, r.b)
r = await j('POST', `/driver/delivery/jobs/${o2.id}/delivered`, { otp: otp2, cashCollected: true }, T(rider))
ok('delivered by the rider, cash taken', r.b.data?.status === 'delivered' && r.b.data.payment?.method === 'cash', r.b)
r = await j('GET', '/partner/earnings', null, T(rider))
ok('the rider earned the delivery fee', (r.b.data?.entries || []).some((e) => e.bookingCode === o2.code && e.net === 30), r.b.data)
r = await A('GET', `/bookings/medicine/${o2.id}`)
ok('the pharmacy share excludes the delivery fee', r.b.data?.totals?.vendorShare === r.b.data.totals.items - r.b.data.totals.commission, r.b.data?.totals)
// a prepaid order asks the rider for nothing
// o3 is the prepaid order; bring rider3 online, let them accept it, then check the console
r = await j('GET', '/driver/delivery/state', null, T(rider3))
ok('a prepaid job shows nothing to collect', r.b.data?.job?.collectAmount === 0, r.b.data?.job)
r = await j('POST', `/driver/delivery/jobs/${o3.id}/delivered`, { otp: otp3 }, T(rider3))
ok('a prepaid order needs no cash', r.b.data?.status === 'delivered' && r.b.data.payment?.method === 'online', r.b)
```

- [ ] **Step 2: Run the suite to verify these fail**

Run: `cd backend && npm run test:api 2>&1 | grep -E "RIDER_ASSIGNED|rider earned|delivered by the rider"`
Expected: FAIL.

- [ ] **Step 3: Extract `settleOrder` from `markDelivered` in `backend/src/services/medicine.service.js`**

Move the body of `markDelivered` after its OTP check into `settleOrder` with the signature above, and have `markDelivered` call it with `byRider: false`. Add a guard at the top of `markDelivered`: when `current.delivery?.rider` is set, throw `new ApiError(409, 'A Lifeline rider is delivering this order.', { code: 'RIDER_ASSIGNED' })`.

- [ ] **Step 4: Implement `riderDelivered` in `backend/src/services/deliveryDispatch.service.js`**

Loads the order for this rider in status `picked_up`, checks `deliveryOtp` with the same `ApiError.validation` message `markDelivered` uses, calls `settleOrder(order, { cashCollected, collectedBy: riderId, collectedByRole: 'driver', byRider: true })`, then records the rider's earning with `recordJobEarning({ user: riderId, role: 'driver', service: 'medicine', bookingId, bookingCode, gross: totals.deliveryFee, percent: 0, commission: 0, cashCollected })`, clears `busyWithOrder`, and notifies. Cash is only taken when the order's `payment.status` is not already `paid` — a prepaid order collects nothing.

- [ ] **Step 5: Add the two notification templates and send them**

In `backend/src/config/notificationTemplates.js`:
`{ key: 'medicine.picked_up', to: 'customer', service: 'medicine', title: 'Your medicines are on the way', body: '{{rider}} picked up order {{code}}. Give them your 4-digit code on delivery.' }` and
`{ key: 'vendor.order_delivered', to: 'vendor', service: 'medicine', title: 'Order delivered', body: 'Order {{code}} was delivered to the customer.' }`.
Add `'picked_up'` to the `medicine` entry's `statuses` in `EVENTS` in `notify.service.js` and add `rider` to its `vars`. Send `vendor.order_delivered` to `order.vendor` from `settleOrder`.

- [ ] **Step 6: Run the suite to verify it passes**

Run: `cd backend && npm run test:api 2>&1 | tail -20`
Expected: no FAIL lines.

- [ ] **Step 7: Commit**

```bash
git add backend/src/services/medicine.service.js backend/src/services/deliveryDispatch.service.js backend/src/services/notify.service.js backend/src/config/notificationTemplates.js backend/src/controllers/driver/delivery.controller.js backend/tests/api/p16-medicine-delivery.test.mjs
git commit -m "Let the rider close the order, and pay them the delivery fee

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 7: Live tracking of the rider

**Files:**
- Modify: `backend/src/sockets/index.js`
- Modify: `backend/src/services/dispatch.service.js` (`updateLocation`)

**Interfaces:**
- Consumes: `MedicineOrder.delivery.rider` (Task 3).
- Produces: `emitToOrder(orderId, event, data)` from `backend/src/sockets/index.js`; socket events `order:watch` / `order:unwatch` (acking `{ ok }` like `booking:watch`); the rider's position is emitted as `driver:location` into `order:<id>`.

- [ ] **Step 1: Write the failing API assertion**

Append to `backend/tests/api/p16-medicine-delivery.test.mjs`, using `socket.io-client` as `p5-dispatch.test.mjs` does:

```js
const cs = ioClient(ORIGIN, { path: '/api/socket.io', auth: { token: cust }, transports: ['websocket'] })
await new Promise((res) => cs.on('connect', res))
let ack = await cs.emitWithAck('order:watch', o3.id)
ok('the customer may follow their own order', ack?.ok === true, ack)
ack = await cs.emitWithAck('order:watch', o2.id)
ok('a customer may not follow someone else’s order', ack?.ok === false, ack)
const seen = new Promise((res) => cs.on('driver:location', res))
await j('POST', '/driver/location', { lat: 28.6322, lng: 77.2178 }, T(rider3))
ok('the rider’s position reaches the customer', Boolean(await Promise.race([seen, sleep(3000)])) !== false, 'no location event')
cs.close()
```

- [ ] **Step 2: Run the suite to verify it fails**

Run: `cd backend && npm run test:api 2>&1 | grep -E "follow|position reaches"`
Expected: FAIL — `order:watch` is not handled, so the ack is undefined.

- [ ] **Step 3: Add `order:watch` / `order:unwatch` and `emitToOrder` in `backend/src/sockets/index.js`**

Mirror `booking:watch`: validate the 24-hex id, allow ops admins, and for a user allow only when `MedicineOrder.exists({ _id, $or: [{ customer: d.userId }, { 'delivery.rider': d.userId }] })`; join `order:<id>`.

- [ ] **Step 4: Emit the rider's position from `updateLocation` in `backend/src/services/dispatch.service.js`**

After the existing presence write, when the presence row has a `busyWithOrder`, also `emitToOrder(busyWithOrder, 'driver:location', { lat, lng, heading })`.

- [ ] **Step 5: Run the suite to verify it passes**

Run: `cd backend && npm run test:api 2>&1 | grep -E "follow|position reaches"`
Expected: three PASS lines.

- [ ] **Step 6: Commit**

```bash
git add backend/src/sockets/index.js backend/src/services/dispatch.service.js backend/tests/api/p16-medicine-delivery.test.mjs
git commit -m "Stream the rider's position to the customer's order room

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 8: Driver app — choosing a kind and signing up as a rider

**Files:**
- Modify: `frontend/src/modules/driver-app/api/partner.ts`
- Create: `frontend/src/modules/driver-app/screens/auth/DriverKindScreen.tsx`
- Create: `frontend/src/modules/driver-app/screens/kyc/RiderVehicleScreen.tsx`
- Modify: `frontend/src/modules/driver-app/navigation/registration.ts`
- Modify: `frontend/src/modules/driver-app/navigation/RootNavigator.tsx`
- Modify: `frontend/src/modules/driver-app/screens/kyc/DriverDetailsScreen.tsx`
- Modify: `frontend/src/modules/driver-app/store/DriverStore.tsx`

**Interfaces:**
- Consumes: `GET /partner/me` with `partner.details.kind` (Task 1), the kind-filtered document checklist (Task 2).
- Produces:
  - `DriverKind = 'ambulance' | 'delivery'` exported from `api/partner.ts`; `PartnerState['partner']['details']` typed to include `kind?: DriverKind`.
  - `registrationStack(state, kind)` in `navigation/registration.ts` — the delivery stack is `DriverDetails → RiderVehicle → DocumentList`.
  - Routes `DriverKind` and `RiderVehicle` on the root stack, both in the `skip` list of `LINKING`.

- [ ] **Step 1: Add the kind to the API types and the store**

In `api/partner.ts` export `DriverKind` and add `kind?: DriverKind` to the partner details type. In `store/DriverStore.tsx` expose `kind` derived from `kyc?.partner.details?.kind ?? null` (null while the profile has none), so screens branch on one value.

- [ ] **Step 2: Build `DriverKindScreen`**

Two full-width cards — **Ambulance driver** ("Emergency trips, patient transport") and **Medicine delivery** ("Deliver medicines from partner pharmacies") — styled with the existing `components/ui` `Button`/`T` and `theme/colors`. Choosing one navigates to `DriverDetails` with `{ kind }` as a param. The screen has no Back; a Back action signs out, as `DriverDetailsScreen` already does.

- [ ] **Step 3: Branch step 1 and build `RiderVehicleScreen`**

`DriverDetailsScreen` reads the kind from its route param or the store: for `delivery` it titles itself "Personal Details (Step 1/3)", drops the "Ambulance Driving Experience" field, adds a **Date of birth** field (`YYYY-MM-DD`), sends `details.kind` and `details.dob`, and navigates to `RiderVehicle`. `RiderVehicleScreen` is `VehicleDetailsScreen` with the four ambulance types replaced by **Bike / Scooter / Other**, titled "Vehicle Details (Step 2/3)", and navigating on to `DocumentList`.

- [ ] **Step 4: Route by kind after sign-in**

In `navigation/registration.ts`, take the kind and return the delivery stack (`DriverDetails → RiderVehicle → DocumentList`) or the existing ambulance stack. Wherever the app resets to the registration stack after sign-in, send a driver with **no** profile and no `kind` to `DriverKind` first, and a driver **with** a kind straight into that kind's stack or `MainTabs` — that is the "registered number goes directly to delivery" behaviour. Register both new screens in `RootNavigator.tsx` and add them to `LINKING.skip`.

- [ ] **Step 5: Verify the app builds and the screens render**

Run: `cd frontend && npx tsc --noEmit -p tsconfig.json && npm run build`
Expected: no type errors; build succeeds. Then open `/driver` and confirm a fresh number reaches the kind choice and a saved delivery profile skips it.

- [ ] **Step 6: Commit (preserving CRLF — do not run Prettier on these files)**

```bash
git add frontend/src/modules/driver-app/api/partner.ts frontend/src/modules/driver-app/screens/auth/DriverKindScreen.tsx frontend/src/modules/driver-app/screens/kyc/RiderVehicleScreen.tsx frontend/src/modules/driver-app/screens/kyc/DriverDetailsScreen.tsx frontend/src/modules/driver-app/navigation/registration.ts frontend/src/modules/driver-app/navigation/RootNavigator.tsx frontend/src/modules/driver-app/store/DriverStore.tsx
git commit -m "Driver app: choose ambulance or medicine delivery, and sign up as a rider

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 9: Driver app — the delivery console

**Files:**
- Create: `frontend/src/modules/driver-app/api/delivery.ts`
- Create: `frontend/src/modules/driver-app/screens/delivery/IncomingDeliveryModal.tsx`
- Create: `frontend/src/modules/driver-app/screens/delivery/ActiveDeliveryScreen.tsx`
- Create: `frontend/src/modules/driver-app/screens/home/DeliveryHomeScreen.tsx`
- Modify: `frontend/src/modules/driver-app/screens/home/HomeScreen.tsx`
- Modify: `frontend/src/modules/driver-app/navigation/RootNavigator.tsx`
- Modify: `frontend/src/modules/driver-app/store/DriverStore.tsx`

**Interfaces:**
- Consumes: the six `/driver/delivery/*` routes (Task 5) and the `delivery:offer` socket event (Task 4).
- Produces: `deliveryApi` from `api/delivery.ts` with `state()`, `accept(id)`, `decline(id, reason)`, `pickup(id)`, `delivered(id, { otp, cashCollected })`, `jobs()`, and a `DeliveryJob` type matching the `'rider'` view from Task 3.

- [ ] **Step 1: Write `api/delivery.ts`**

Follow `api/dispatch.ts`: typed wrappers over the six routes, and reuse that file's `connectLive` socket so `delivery:offer` and `order:update` land in the store.

- [ ] **Step 2: Build the offer modal**

`IncomingDeliveryModal` mirrors `screens/request/IncomingRequestModal.tsx`: a countdown from `offer.seconds`, the pharmacy's name and distance, the drop area, the amount to collect, and Accept / Decline. It reuses `DeclineSheet` for the reason.

- [ ] **Step 3: Build the active delivery screen**

`ActiveDeliveryScreen` mirrors `screens/trip/ActiveTripScreen.tsx` with two stages: **go to the pharmacy** (pickup address, a "Picked up" button) and **go to the customer** (drop address, cash-to-collect when any, and a 4-digit code entry that calls `delivered`). It uses the existing `components/LiveMap.tsx`.

- [ ] **Step 4: Branch the home tab and the request watcher**

`HomeScreen` renders `DeliveryHomeScreen` when the store's `kind` is `delivery` — the same online switch and earnings summary, with today's deliveries in place of trips. Extend `RequestWatcher` in `RootNavigator.tsx` to open `IncomingDelivery` for a delivery offer, and relabel the Trips tab "Deliveries" with a `Package` icon for riders.

- [ ] **Step 5: Verify**

Run: `cd frontend && npx tsc --noEmit -p tsconfig.json && npm run build`
Expected: no type errors; build succeeds. Then, with the backend running, take an order end to end in the browser at `/driver` and confirm the offer, pickup and code entry work.

- [ ] **Step 6: Commit (preserve CRLF)**

```bash
git add frontend/src/modules/driver-app/api/delivery.ts frontend/src/modules/driver-app/screens/delivery frontend/src/modules/driver-app/screens/home frontend/src/modules/driver-app/navigation/RootNavigator.tsx frontend/src/modules/driver-app/store/DriverStore.tsx
git commit -m "Driver app: the delivery console

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 10: User app — rider card and live tracking

**Files:**
- Modify: `frontend/src/modules/user-app/api/medicine.ts`
- Modify: `frontend/src/modules/user-app/screens/medicine.tsx`

**Interfaces:**
- Consumes: the customer view's `rider` block and `picked_up` status (Task 3); `order:watch` and `driver:location` (Task 7).
- Produces: `MedicineStatus` includes `'picked_up'`; `MedicineOrder.rider: { name: string; vehicle: string; plate: string } | null`; `MEDICINE_STEP.picked_up`.

- [ ] **Step 1: Extend the types and the step map in `api/medicine.ts`**

Add `'picked_up'` to `MedicineStatus`, add `rider` to `MedicineOrder`, and add
`picked_up: { title: 'On the way to you', badge: 'Out for delivery', step: 3 }` to `MEDICINE_STEP`, renumbering `delivered` to step 4 as today. Add a `watchOrder(id, handlers)` helper beside the existing socket code that joins `order:watch` and forwards `driver:location`.

- [ ] **Step 2: Show the rider and the map in `screens/medicine.tsx`**

When the order is `picked_up` and `rider` is set, show a rider card (name, vehicle and plate) above the existing delivery-code card, and render `components/LiveMap.tsx` with the rider's live position and the delivery address, following the pattern the ambulance screen already uses. Keep the 5-second polling fallback.

- [ ] **Step 3: Verify**

Run: `cd frontend && npx tsc --noEmit -p tsconfig.json && npm run build`
Expected: no type errors; build succeeds. Then follow a live order at `/app` while the rider moves and confirm the marker updates.

- [ ] **Step 4: Commit (preserve CRLF)**

```bash
git add frontend/src/modules/user-app/api/medicine.ts frontend/src/modules/user-app/screens/medicine.tsx
git commit -m "User app: follow the medicine rider on the map

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 11: Admin — riders in the fleet list and on the order

**Files:**
- Modify: `frontend/src/modules/admin-panel/pages/partners/PartnerPages.jsx`
- Modify: `frontend/src/modules/admin-panel/components/bookings/MedicineOrderDetail.jsx`
- Modify: `backend/src/controllers/admin/partners.controller.js`

**Interfaces:**
- Consumes: `Partner.details.kind` (Task 1); `MedicineOrder.delivery` (Task 3).
- Produces: `GET /api/v1/admin/partners?role=driver&kind=delivery` filters by kind.

- [ ] **Step 1: Filter by kind on the server**

In `backend/src/controllers/admin/partners.controller.js`, map a `kind` query parameter to `'details.kind'`, treating `ambulance` as "`ambulance` or unset" so pre-migration rows still appear.

- [ ] **Step 2: Add the filter and the summary to Drivers & fleet**

In `PartnerPages.jsx`, add an Ambulance / Delivery tab or select to the drivers page passed through as `kind`, and extend `roleSummary` so a delivery rider reads `BIKE · DL05RD0099` instead of an ambulance type.

- [ ] **Step 3: Show the rider on the order**

In `MedicineOrderDetail.jsx`, add a Delivery section: the rider's name, vehicle and plate, pickup and delivery times, how many riders were offered it, and a plain "No rider was available — the pharmacy delivered it" line when `delivery.noRiderAt` is set and no rider was assigned.

- [ ] **Step 4: Verify**

Run: `cd frontend && npm run build`
Expected: build succeeds. Then check Drivers & fleet filters and a delivered order's detail view in the admin panel.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/modules/admin-panel/pages/partners/PartnerPages.jsx frontend/src/modules/admin-panel/components/bookings/MedicineOrderDetail.jsx backend/src/controllers/admin/partners.controller.js
git commit -m "Admin: filter drivers by kind and show the rider on an order

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 12: End-to-end suite for the awkward cases

**Files:**
- Modify: `backend/tests/api/p16-medicine-delivery.test.mjs`
- Modify: `backend/README.md`
- Modify: `docs/BACKEND-MASTER-PLAN.md`

**Interfaces:**
- Consumes: everything above.
- Produces: no new code interfaces; the suite is the deliverable.

- [ ] **Step 1: Write the remaining failing assertions**

Append to `backend/tests/api/p16-medicine-delivery.test.mjs`:

```js
// nobody available → the pharmacy still delivers
await j('POST', '/driver/status', { online: false }, T(rider))
await j('POST', '/driver/status', { online: false }, T(rider2))
r = await j('POST', `/partner/vendor/orders/${o4.id}/ready`, null, T(v1)); ok('ready with no rider online', r.b.data?.status === 'ready', r.b)
await sleep(1500)
r = await A('GET', `/bookings/medicine/${o4.id}`); ok('order marked as having found no rider', Boolean(r.b.data?.delivery?.noRiderAt), r.b.data?.delivery)
ok('order is not stuck — still ready', r.b.data?.status === 'ready', r.b.data?.status)
const otp4 = (await j('GET', `/app/medicine/orders/${o4.id}`, null, T(cust))).b.data.deliveryOtp
r = await j('POST', `/partner/vendor/orders/${o4.id}/delivered`, { otp: otp4, cashCollected: true }, T(v1))
ok('the pharmacy can still close it itself', r.b.data?.status === 'delivered', r.b)

// a rider who goes offline mid-offer releases the order
r = await j('POST', `/partner/vendor/orders/${o5.id}/ready`, null, T(v1))
await j('POST', '/driver/status', { online: true }, T(rider))
const off5 = await waitRiderOffer(rider, o5.id); ok('offered again once a rider comes online', Boolean(off5), 'no offer')
r = await j('POST', `/driver/delivery/offers/${o5.id}/accept`, {}, T(rider)); ok('accepted', r.s === 200, r.b)
await j('POST', '/driver/status', { online: false }, T(rider))
await sleep(500)
r = await A('GET', `/bookings/medicine/${o5.id}`)
ok('going offline releases the order', r.b.data?.status === 'ready' && !r.b.data.delivery?.rider, r.b.data?.delivery)
r = await j('GET', '/driver/delivery/state', null, T(rider)); ok('the rider is no longer locked', r.b.data?.job === null, r.b.data)

// an unapproved rider is never offered or allowed in
r = await j('POST', '/driver/status', { online: true }, T(riderPending))
ok('an unapproved rider cannot go online as a rider', r.s === 403, r.b)

// a declined offer moves to the next rider
r = await j('POST', `/partner/vendor/orders/${o6.id}/ready`, null, T(v1))
await j('POST', '/driver/status', { online: true }, T(rider))
await j('POST', '/driver/status', { online: true }, T(rider2))
const off6 = await waitRiderOffer(rider, o6.id)
r = await j('POST', `/driver/delivery/offers/${o6.id}/decline`, { reason: 'Too far' }, T(rider)); ok('declined', r.s === 200, r.b)
ok('passed to the next rider', Boolean(await waitRiderOffer(rider2, o6.id)), 'not re-offered')
```

- [ ] **Step 2: Run the suite to verify these fail or pass honestly**

Run: `cd backend && npm run test:api 2>&1 | tail -30`
Expected: the new assertions FAIL where behaviour from Tasks 4 and 6 is missing; fix the service code until every line PASSes. Report any that cannot pass rather than relaxing the assertion.

- [ ] **Step 3: Run the whole suite and the unit tests**

Run: `cd backend && node --test tests/unit && npm run test:api 2>&1 | tail -5`
Expected: zero FAIL lines across every suite, p1 through p16.

- [ ] **Step 4: Document it**

Add a short "Medicine delivery riders" section to `backend/README.md` covering the two new settings, the `migrate:driver-kind` script and the rider endpoints. In `docs/BACKEND-MASTER-PLAN.md` §0.1, replace the open "Vendor — delivery handover … → decide" row with the decision taken and a pointer to the spec.

- [ ] **Step 5: Commit**

```bash
git add backend/tests/api/p16-medicine-delivery.test.mjs backend/README.md docs/BACKEND-MASTER-PLAN.md
git commit -m "Cover the delivery rider edge cases end to end

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```
