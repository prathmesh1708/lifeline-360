# Medicine Delivery Riders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Lifeline medicine delivery riders — their own login collection, their own KYC, their own delivery-job collection — dispatched when a pharmacy packs an order, tracked live by the customer, closing the order with the customer's OTP.

**Architecture:** `medicine_delivery` becomes the seventh app login role with its own `medicine_delivery_logins` collection, signing in to the Driver app alongside `driver` through the two-role mechanism the Partner app already uses. Because `Partner`, KYC and the admin queue are keyed by `role`, the rider gets a profile, a document checklist and an approval queue for free. The delivery itself is a separate `medicine_deliveries` collection holding the rider, the pickup, the drop and the times; `MedicineOrder` gains one status (`picked_up`) and a pointer to it. A new `deliveryDispatch.service.js` mirrors the ambulance dispatcher.

**Tech Stack:** Node 20 ESM, Express 4, Mongoose 8, Zod 4, Socket.IO; React 19 + Vite with the `app-kit` React Native compatibility layer for the apps.

**Spec:** `docs/superpowers/specs/2026-12-15-medicine-delivery-rider-design.md`

## Global Constraints

- The new login role is spelled **`medicine_delivery`** everywhere; its collection is **`medicine_delivery_logins`**; its Mongoose model is **`MedicineDeliveryAccount`**. The delivery-job model is **`MedicineDelivery`** in collection **`medicine_deliveries`**.
- **Sign-in is phone + OTP. The login collection has no password**, no reset token and no lockout fields. Do not add them.
- Delivery rider search radius: **20 km** default, as `ops.deliveryRadiusKm`, min 1, max 100 — its own setting, not a reuse of `ops.maxDispatchRadiusKm` (15) or `medicine.maxRadiusKm` (8).
- Rider offer countdown: **45 seconds** default, as `ops.deliveryOfferSeconds`, min 15, max 180.
- The customer's delivery code stays the existing 4-digit `MedicineOrder.deliveryOtp`. Do not generate a second code.
- Order status order is `searching → new → quote_sent → packing → ready → picked_up → delivered`. `picked_up` is the only new order status.
- Delivery status order is `searching → offered → assigned → picked_up → delivered`, plus `no_rider` and `cancelled`.
- **The delivery fee goes to the rider**; the pharmacy's commission stays on the medicines only.
- **An order is never stuck:** if no rider accepts, the delivery becomes `no_rider`, the order stays `ready`, and the pharmacy keeps its existing ability to deliver and close it.
- A rider is never offered an ambulance trip and an ambulance driver is never offered a delivery.
- **Nothing is migrated.** `driver_logins` and existing driver `Partner` rows are not touched; the new collection starts empty.
- Phone numbers are not exchanged between rider and customer (match the existing `orderOut` rule).
- App sources under `frontend/src/modules/{driver,user,partner}-app/` are **CRLF** and are **not** Prettier-formatted. Preserve line endings; do not reformat.
- Backend files are Prettier-formatted (`npm run format:check` in `backend/`).
- API tests are plain scripts using the `ok(name, condition, detail)` helper, not `node:test`. Unit tests in `backend/tests/unit/` use `node --test`.
- Every API suite runs with admin credentials passed in (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`, defaults `admin@lifeline360.in` / `Admin@123456`) and must be registered in `ORDER` in `backend/tests/run-api-tests.mjs`.

## Review Focus

1. **A role registry missed in one place.** The role must be added to `APP_ROLES`, `ACCOUNT_COLLECTIONS`, `ACCOUNT_MODEL_NAMES`, `APP_ACCOUNT_ROLES.driver`, `ROLE_APP`, `PARTNER_ACCOUNT_ROLES`, `PARTNER_ROLES` and the ledger `role` enum. Miss one and sign-in, pushes, payouts or the KYC queue silently skip riders. (code and test: Task 1)
2. **An ambulance driver's phone signing in as a rider, or the reverse.** A phone with a `driver` login must be signed back into `driver` with no choice screen, and must be refused the rider endpoints. (code Tasks 1 and 5, test Task 5)
3. **A pharmacy marks an order delivered while a rider holds it** — must be refused, or the pharmacy earning, the stock reduction and the cash record all run twice. (code Task 6, test Task 6)
4. **A rider goes offline or loses GPS while holding a job** — `busyWith` must be releasable and the delivery must return to the pool, not sit forever with a rider who is gone. (code Task 4, test Task 12)
5. **A COD order the customer pays online after the rider is assigned** — the rider must be shown ₹0 to collect and `recordCashPayment` must not run on top of the settled online payment. (code Task 6, test Task 6)

---

## Task 1: The rider login role and collection

**Files:**
- Modify: `backend/src/models/auth/accounts.js`
- Modify: `backend/src/models/partners/index.js` (`PARTNER_ROLES`)
- Modify: `backend/src/models/finance/index.js` (ledger `role` enum)
- Modify: `backend/src/validation/authSchemas.js`
- Modify: `backend/src/controllers/auth/auth.controller.js`
- Modify: `backend/src/services/partner.service.js` (`roleForRequest`)
- Test: `backend/tests/unit/accountRoles.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `MedicineDeliveryAccount` exported from `backend/src/models/auth/accounts.js`, collection `medicine_delivery_logins`, built by the existing `buildSchema('medicine_delivery')` factory.
  - `APP_ROLES` ends with `'medicine_delivery'`; `ACCOUNT_COLLECTIONS.medicine_delivery === 'medicine_delivery_logins'`; `ACCOUNT_MODEL_NAMES.medicine_delivery === 'MedicineDeliveryAccount'`; `APP_ACCOUNT_ROLES.driver === ['driver', 'medicine_delivery']`; `ROLE_APP.medicine_delivery === 'driver'`; `PARTNER_ACCOUNT_ROLES` and `PARTNER_ROLES` both include it.
  - `accountModel('medicine_delivery')` returns the model.
  - `roleForRequest(req)` returns `'medicine_delivery'` for a Driver-app request whose account role is `medicine_delivery`.

- [ ] **Step 1: Write the failing unit test**

```js
// backend/tests/unit/accountRoles.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { APP_ACCOUNT_ROLES, APP_ROLES, ACCOUNT_COLLECTIONS, ACCOUNT_MODEL_NAMES, PARTNER_ACCOUNT_ROLES, ROLE_APP, accountModel } from '../../src/models/auth/accounts.js'
import { PARTNER_ROLES } from '../../src/models/partners/index.js'
import { LedgerEntry } from '../../src/models/finance/index.js'

const ROLE = 'medicine_delivery'

test('the rider role is registered everywhere a role is enumerated', () => {
  assert.ok(APP_ROLES.includes(ROLE), 'APP_ROLES')
  assert.equal(ACCOUNT_COLLECTIONS[ROLE], 'medicine_delivery_logins')
  assert.equal(ACCOUNT_MODEL_NAMES[ROLE], 'MedicineDeliveryAccount')
  assert.deepEqual(APP_ACCOUNT_ROLES.driver, ['driver', ROLE])
  assert.equal(ROLE_APP[ROLE], 'driver')
  assert.ok(PARTNER_ACCOUNT_ROLES.includes(ROLE), 'PARTNER_ACCOUNT_ROLES')
  assert.ok(PARTNER_ROLES.includes(ROLE), 'PARTNER_ROLES')
  assert.ok(LedgerEntry.schema.path('role').enumValues.includes(ROLE), 'ledger role enum')
})

test('the rider login model is its own collection and carries no password', () => {
  const Model = accountModel(ROLE)
  assert.equal(Model.collection.collectionName, 'medicine_delivery_logins')
  assert.equal(Model.schema.path('password'), undefined)
  assert.equal(Model.schema.path('resetTokenHash'), undefined)
  assert.deepEqual(Model.schema.path('role').enumValues, [ROLE])
  assert.equal(Model.schema.path('role').options.immutable, true)
})

test('the rider login carries the shared account fields', () => {
  const Model = accountModel(ROLE)
  for (const f of ['phone', 'name', 'email', 'dob', 'status', 'profileCompleted', 'lastLoginAt', 'loginCount']) {
    assert.ok(Model.schema.path(f), `missing ${f}`)
  }
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && node --test tests/unit/accountRoles.test.mjs`
Expected: FAIL — `accountModel('medicine_delivery')` throws `Unknown account role`.

- [ ] **Step 3: Register the role in `backend/src/models/auth/accounts.js`**

Add `'medicine_delivery'` to `APP_ROLES` and `PARTNER_ACCOUNT_ROLES`; add the collection and model-name entries; set `APP_ACCOUNT_ROLES.driver = ['driver', 'medicine_delivery']`; add `ROLE_APP.medicine_delivery = 'driver'`; export `MedicineDeliveryAccount = mongoose.model(ACCOUNT_MODEL_NAMES.medicine_delivery, buildSchema('medicine_delivery'))` and add it to the `MODELS` map. Extend the file's header comment with the new row.

- [ ] **Step 4: Register it in the partner and finance models**

Add `'medicine_delivery'` to `PARTNER_ROLES` in `backend/src/models/partners/index.js` (which also puts it in `DOC_TYPE_ROLES`), and to the ledger entry's `role` enum in `backend/src/models/finance/index.js`.

- [ ] **Step 5: Run the unit test to verify it passes**

Run: `cd backend && node --test tests/unit/accountRoles.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 6: Accept `role` from the Driver app at sign-in**

In `backend/src/validation/authSchemas.js`, widen the `role` field on `verifyOtpSchema` to the union of Partner-app and Driver-app roles. In `backend/src/controllers/auth/auth.controller.js`, make the `ROLE_REQUIRED` message depend on the app: Driver app → `'Choose whether you drive an ambulance or deliver medicines.'`, Partner app → its existing text. The surrounding logic — existing login wins, otherwise `ROLE_REQUIRED` — already does the rest.

- [ ] **Step 7: Resolve the role for Driver-app requests**

In `roleForRequest` in `backend/src/services/partner.service.js`, for `clientApp === 'driver'` return `req.user.role` when it is `driver` or `medicine_delivery`, and throw the existing `NOT_A_PARTNER` error otherwise.

- [ ] **Step 8: Verify and commit**

Run: `cd backend && npx prettier --write src/models/auth/accounts.js src/models/partners/index.js src/models/finance/index.js src/validation/authSchemas.js src/controllers/auth/auth.controller.js src/services/partner.service.js && node --test tests/unit`
Expected: all unit tests PASS.

```bash
git add backend/src/models/auth/accounts.js backend/src/models/partners/index.js backend/src/models/finance/index.js backend/src/validation/authSchemas.js backend/src/controllers/auth/auth.controller.js backend/src/services/partner.service.js backend/tests/unit/accountRoles.test.mjs
git commit -m "Add the medicine_delivery login role and its own collection

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 2: The rider's profile and KYC documents

**Files:**
- Modify: `backend/src/validation/partnerSchemas.js`
- Modify: `backend/src/services/partner.service.js` (`blockers`)
- Create: `backend/src/scripts/seed-data/kyc-doc-types-medicine-delivery.json`
- Modify: `backend/src/scripts/seed.js`
- Test: `backend/tests/unit/riderProfile.test.mjs`

**Interfaces:**
- Consumes: `PARTNER_ROLES` including the new role (Task 1).
- Produces: `PROFILE_SCHEMAS.medicine_delivery` — a Zod object taking `displayName`, `city`, `area`, and `details` with `email`, `dob`, `languages` and `vehicle: { kind: 'bike'|'scooter'|'other', plate, model, year? }`. Five seeded `KycDocType` rows with `role: 'medicine_delivery'` and codes `dl`, `aadhaar`, `rc`, `insurance`, `police`.

- [ ] **Step 1: Write the failing unit test**

```js
// backend/tests/unit/riderProfile.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { PROFILE_SCHEMAS } from '../../src/validation/partnerSchemas.js'

const schema = () => PROFILE_SCHEMAS.medicine_delivery
const valid = {
  displayName: 'Ravi Kumar', city: 'New Delhi', area: 'CP',
  details: { dob: '1995-04-02', vehicle: { kind: 'bike', plate: 'dl 05 rd 0099', model: 'Splendor' } },
}

test('a rider profile is accepted and the plate is normalised', () => {
  const r = schema().safeParse(valid)
  assert.equal(r.success, true, JSON.stringify(r.error?.issues))
  assert.equal(r.data.details.vehicle.plate, 'DL05RD0099')
})

test('a rider under 18 is rejected', () => {
  const dob = new Date(Date.now() - 17 * 365.25 * 86400000).toISOString().slice(0, 10)
  const r = schema().safeParse({ ...valid, details: { ...valid.details, dob } })
  assert.equal(r.success, false)
  assert.match(JSON.stringify(r.error.issues), /18/)
})

test('a missing date of birth is rejected', () => {
  const r = schema().safeParse({ ...valid, details: { vehicle: valid.details.vehicle } })
  assert.equal(r.success, false)
})

test('an ambulance type is not a rider vehicle kind', () => {
  const r = schema().safeParse({ ...valid, details: { ...valid.details, vehicle: { ...valid.details.vehicle, kind: 'als' } } })
  assert.equal(r.success, false)
})

test('a malformed plate is rejected', () => {
  const r = schema().safeParse({ ...valid, details: { ...valid.details, vehicle: { ...valid.details.vehicle, plate: 'XYZ' } } })
  assert.equal(r.success, false)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && node --test tests/unit/riderProfile.test.mjs`
Expected: FAIL — `PROFILE_SCHEMAS.medicine_delivery` is undefined.

- [ ] **Step 3: Implement `PROFILE_SCHEMAS.medicine_delivery` in `backend/src/validation/partnerSchemas.js`**

Reuse the file's existing `req`, `text`, `list` and `plate` helpers. `dob` is a required `YYYY-MM-DD` string refined so the date is at least 18 years before today, with a message naming 18. `vehicle.kind` is `z.enum(['bike', 'scooter', 'other'])` with an error naming the choices.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd backend && node --test tests/unit/riderProfile.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Add the rider's blockers**

In `blockers` in `backend/src/services/partner.service.js`, add a `medicine_delivery` branch pushing `'Add your vehicle details'` when there is no `details.vehicle.plate` and `'Add your date of birth'` when there is no `details.dob`. The existing driver branch is untouched.

- [ ] **Step 6: Seed the rider document types**

Create `backend/src/scripts/seed-data/kyc-doc-types-medicine-delivery.json` with five rows, each `role: 'medicine_delivery'`, `active: true`:

| code | title | numberLabel | needsExpiry | photoOptional | required | sortOrder |
|---|---|---|---|---|---|---|
| `dl` | Driving licence | Licence number | true | true | true | 10 |
| `aadhaar` | Aadhaar card | Aadhaar number | false | false | true | 20 |
| `rc` | Vehicle registration (RC) | Registration number | false | true | true | 30 |
| `insurance` | Vehicle insurance | Policy number | true | true | true | 40 |
| `police` | Police clearance certificate | Reference number | false | true | false | 50 |

In `backend/src/scripts/seed.js`, add an idempotent block next to the other document-type blocks, guarded by `if (!(await KycDocType.exists({ role: 'medicine_delivery' })))`, that inserts the file and logs the count.

- [ ] **Step 7: Verify and commit**

Run: `cd backend && npm run seed && node --test tests/unit && npx prettier --check src/validation/partnerSchemas.js src/services/partner.service.js src/scripts/seed.js`
Expected: the seed logs the five new document types; all unit tests PASS; formatting clean.

```bash
git add backend/src/validation/partnerSchemas.js backend/src/services/partner.service.js backend/src/scripts/seed.js backend/src/scripts/seed-data/kyc-doc-types-medicine-delivery.json backend/tests/unit/riderProfile.test.mjs
git commit -m "Add the rider profile schema and its KYC document types

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 3: The delivery job and presence collections

**Files:**
- Create: `backend/src/models/bookings/MedicineDelivery.js`
- Create: `backend/src/models/partners/DeliveryRiderPresence.js`
- Modify: `backend/src/models/bookings/MedicineOrder.js`
- Create: `backend/src/services/delivery.view.js`
- Test: `backend/tests/unit/deliveryView.test.mjs`

**Interfaces:**
- Consumes: `MedicineDeliveryAccount` (Task 1).
- Produces:
  - `MedicineDelivery` (default export) and `DELIVERY_STATUSES` / `DELIVERY_ACTIVE` from `backend/src/models/bookings/MedicineDelivery.js`. Fields exactly as §7.4 of the spec: `code`, `order` (unique), `customer`, `vendor`, `rider`, `riderSnapshot {name, vehicle, plate}`, `status`, `pickup {name, area, line, phone, location}`, `drop {line, area, city, pincode, location}`, `paymentMethod`, `collectAmount`, `deliveryFee`, `cashCollected`, `offer {rider, expiresAt}`, `offers[]`, `times {offeredAt, assignedAt, pickedUpAt, deliveredAt, noRiderAt}`, `timeline[]`.
  - `DeliveryRiderPresence` (default export) — `user` → `MedicineDeliveryAccount` (unique), `partner`, `online`, `location {lat,lng,heading,accuracy}`, `locationAt`, `busyWith` → `MedicineDelivery`, `onlineSince`; index `{ online: 1, busyWith: 1 }`.
  - `MEDICINE_STATUSES` and `MEDICINE_ACTIVE` include `'picked_up'`; `MedicineOrder.delivery` is a `ref: 'MedicineDelivery'`.
  - `deliveryOut(d, viewer: 'rider' | 'customer' | 'admin')` from `backend/src/services/delivery.view.js`.

- [ ] **Step 1: Write the failing unit test**

```js
// backend/tests/unit/deliveryView.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { deliveryOut } from '../../src/services/delivery.view.js'
import MedicineDelivery, { DELIVERY_STATUSES } from '../../src/models/bookings/MedicineDelivery.js'

const base = () => ({
  _id: 'd1', code: 'LL-D-10001', status: 'picked_up', paymentMethod: 'cod',
  collectAmount: 92, deliveryFee: 30,
  pickup: { name: 'CP Chemist', area: 'CP', line: '5 Janpath', phone: '+911100000000', location: { lat: 28.6315, lng: 77.2167 } },
  drop: { line: '12 Barakhamba Road', area: 'CP', city: 'New Delhi', pincode: '110001', location: { lat: 28.63, lng: 77.21 } },
  riderSnapshot: { name: 'Ravi Kumar', vehicle: 'bike', plate: 'DL05RD0099' },
  times: { assignedAt: new Date('2026-12-15T10:00:00Z'), pickedUpAt: new Date('2026-12-15T10:12:00Z') },
  timeline: [], offers: [{ rider: 'r1', distanceKm: 1.2 }],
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && node --test tests/unit/deliveryView.test.mjs`
Expected: FAIL — neither module exists.

- [ ] **Step 3: Create the two models**

`MedicineDelivery.js` follows the shape and comment style of `MedicineOrder.js`: a `point` helper for lat/lng, `DELIVERY_STATUSES` and `DELIVERY_ACTIVE = ['searching', 'offered', 'assigned', 'picked_up']`, the `offers[]` sub-schema with `response` enum `['accepted', 'declined', 'timeout', 'withdrawn']`, and indexes on `{ rider: 1, status: 1 }`, `{ 'offer.rider': 1, status: 1 }`, `{ status: 1, createdAt: -1 }` and `{ customer: 1, createdAt: -1 }`. `DeliveryRiderPresence.js` follows `DriverPresence.js`.

- [ ] **Step 4: Extend `MedicineOrder`**

Add `'picked_up'` to `MEDICINE_STATUSES` between `ready` and `delivered`, and to `MEDICINE_ACTIVE`; add `delivery: { type: Schema.Types.ObjectId, ref: 'MedicineDelivery' }` with a comment saying the pharmacy delivered it itself when this is unset.

- [ ] **Step 5: Implement `deliveryOut` in `backend/src/services/delivery.view.js`**

A pure function, no database reads. `rider`: code, status, paymentMethod, `pickup` whole (the rider needs the pharmacy's phone), `drop` whole, `collectAmount`, `deliveryFee`, `acceptBy` from `offer?.expiresAt`, `distanceKm` from the last offer, `pickedUpAt`. `customer`: code, status, `rider` as `{ name, vehicle, plate }` or null, `times`, and **no** `pickup.phone`. `admin`: everything, with `id`.

- [ ] **Step 6: Run the test to verify it passes**

Run: `cd backend && node --test tests/unit/deliveryView.test.mjs`
Expected: PASS (6 tests).

- [ ] **Step 7: Commit**

```bash
git add backend/src/models/bookings/MedicineDelivery.js backend/src/models/partners/DeliveryRiderPresence.js backend/src/models/bookings/MedicineOrder.js backend/src/services/delivery.view.js backend/tests/unit/deliveryView.test.mjs
git commit -m "Add the medicine delivery and rider presence collections

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 4: Rider dispatch

**Files:**
- Create: `backend/src/services/deliveryDispatch.service.js`
- Modify: `backend/src/config/settingsRegistry.js`
- Modify: `backend/src/config/notificationTemplates.js`
- Modify: `backend/src/services/medicine.service.js` (`markReady` starts a delivery)
- Modify: `backend/src/server.js`
- Test: `backend/tests/unit/riderRanking.test.mjs`

**Interfaces:**
- Consumes: `MedicineDelivery`, `DeliveryRiderPresence`, `deliveryOut` (Task 3); the `medicine_delivery` role (Task 1).
- Produces, from `backend/src/services/deliveryDispatch.service.js`:
  - `rankRiders(presenceRows, from, radiusKm, excludeRiderIds): Array<{ rider, presence, km, etaMinutes }>` — pure, nearest first.
  - `startDelivery(order): Promise<MedicineDelivery>` — creates the job from a `ready` order (code `LL-D-…`, pickup from the pharmacy's `Partner`, drop from the order address, `collectAmount` 0 when the order is prepaid), links it onto `order.delivery`, then offers.
  - `offerToNextRider(deliveryId): Promise<void>`
  - `endRiderOffer(deliveryId, riderId, response: 'declined'|'timeout'|'withdrawn', reason?): Promise<boolean>`
  - `acceptDelivery(riderId, deliveryId): Promise<MedicineDelivery>` — throws `ApiError(409, 'This delivery is no longer available.', { code: 'OFFER_GONE' })` when it does not win.
  - `markPickedUp(riderId, deliveryId): Promise<MedicineDelivery>`
  - `setRiderOnline(user, online): Promise<DeliveryRiderPresence>`
  - `updateRiderLocation(riderId, loc): Promise<DeliveryRiderPresence|null>`
  - `releaseRider(riderId): Promise<void>` — clears `busyWith`, withdraws a live offer, and returns an `assigned` (not yet picked up) delivery to the pool.
  - `offerWaitingDeliveriesTo(riderId): Promise<void>` — called when a rider goes online; re-offers nearby `no_rider` deliveries.
  - `recoverDelivery(): Promise<void>`
- New settings: `ops.deliveryRadiusKm` (default 20, min 1, max 100) and `ops.deliveryOfferSeconds` (default 45, min 15, max 180, `public: true`, `apps: ['driver']`).
- New notification template key: `medicine_delivery.new_job`.

- [ ] **Step 1: Write the failing unit test for ranking**

```js
// backend/tests/unit/riderRanking.test.mjs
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && node --test tests/unit/riderRanking.test.mjs`
Expected: FAIL — the module does not exist.

- [ ] **Step 3: Implement `rankRiders` in `backend/src/services/deliveryDispatch.service.js`**

Pure: keep rows that are `online`, have no `busyWith`, have a `locationAt` newer than the 3-minute staleness window `dispatch.service.js` uses, pass `isPoint(location)`, are within `radiusKm` by `distanceKm`, and whose `user` is not excluded; return `{ rider: row.user, presence: row, km, etaMinutes: etaMinutes(km) }` sorted by `km`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd backend && node --test tests/unit/riderRanking.test.mjs`
Expected: PASS (4 tests).

- [ ] **Step 5: Implement the rest of the service**

Follow `backend/src/services/dispatch.service.js` for structure: a module-level `timers` map with `clearTimer`, in-process `setTimeout`, and a `recoverDelivery()` that re-arms or expires anything mid-offer on boot.

- `startDelivery(order)` is idempotent on `order.delivery` — the unique index on `MedicineDelivery.order` is the backstop.
- `offerToNextRider` loads approved `medicine_delivery` partners and their presence rows, ranks them excluding everyone already in `offers`, and on a candidate sets `status: 'offered'`, `offer`, `times.offeredAt` and pushes the `offers` entry in one `findOneAndUpdate` guarded by `{ status: { $in: ['searching', 'no_rider'] } }`. It then emits `emitToUser(rider, 'delivery:offer', deliveryOut(d, 'rider'))`, sends the `medicine_delivery.new_job` push, emits `emitToOps('ops:delivery', deliveryOut(d, 'admin'))`, and arms the timeout. With no candidate it sets `status: 'no_rider'` and `times.noRiderAt`, pushes a timeline entry, and notifies ops — **the order stays `ready`**.
- `acceptDelivery` is one atomic `findOneAndUpdate` filtered on `{ _id, status: 'offered', 'offer.rider': riderId, 'offer.expiresAt': { $gt: new Date() } }`; on success it sets `rider`, `riderSnapshot`, `status: 'assigned'`, `times.assignedAt`, stamps the offer `accepted`, unsets `offer`, and sets the rider's `busyWith`.
- `setRiderOnline` upserts the presence row for an **approved** `medicine_delivery` partner only, and calls `offerWaitingDeliveriesTo` on going online and `releaseRider` on going offline.
- `updateRiderLocation` writes `location`/`locationAt` for an online rider and returns null when offline, mirroring the ambulance `updateLocation` contract.

- [ ] **Step 6: Register the settings and the push template**

Add the two settings to the Operations group in `backend/src/config/settingsRegistry.js` with the values from Global Constraints. Add to `backend/src/config/notificationTemplates.js`:
`{ key: 'medicine_delivery.new_job', to: 'medicine_delivery', service: 'medicine', title: 'New delivery nearby', body: 'Pick up order {{code}} from {{vendor}}, {{km}} km away. Respond in {{seconds}}s.' }`.

- [ ] **Step 7: Start a delivery when the pharmacy packs the order, and recover on boot**

In `markReady` (`backend/src/services/medicine.service.js`), after the existing `notify(o)`, call `startDelivery(o).catch(console.error)` without awaiting the timer chain, importing lazily if needed to avoid a circular import. Add `await recoverDelivery()` next to `await recoverMedicine()` in `backend/src/server.js`.

- [ ] **Step 8: Verify and commit**

Run: `cd backend && npx prettier --write src/services/deliveryDispatch.service.js src/services/medicine.service.js src/config/settingsRegistry.js src/config/notificationTemplates.js src/server.js && node --test tests/unit`
Expected: all unit tests PASS.

```bash
git add backend/src/services/deliveryDispatch.service.js backend/src/services/medicine.service.js backend/src/config/settingsRegistry.js backend/src/config/notificationTemplates.js backend/src/server.js backend/tests/unit/riderRanking.test.mjs
git commit -m "Offer packed medicine orders to the nearest delivery rider

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 5: The rider's API

**Files:**
- Create: `backend/src/controllers/driver/delivery.controller.js`
- Create: `backend/src/routes/v1/delivery.routes.js`
- Create: `backend/src/validation/deliverySchemas.js`
- Modify: `backend/src/routes/v1/index.js`
- Create: `backend/tests/api/p16-medicine-delivery.test.mjs`
- Create: `backend/tests/api/delivery-riders.setup.mjs`
- Modify: `backend/tests/run-api-tests.mjs`

**Interfaces:**
- Consumes: `acceptDelivery`, `endRiderOffer`, `markPickedUp`, `setRiderOnline`, `updateRiderLocation` (Task 4); `deliveryOut` (Task 3).
- Produces:
  - Routes mounted at `/api/v1/delivery`, all behind `protect, requireRole('medicine_delivery')`: `GET /state`, `POST /status`, `POST /location`, `POST /offers/:id/accept`, `POST /offers/:id/decline`, `POST /jobs/:id/pickup`, `POST /jobs/:id/delivered`, `GET /jobs`.
  - `riderDeliveredSchema` from `backend/src/validation/deliverySchemas.js` — `{ otp: /^\d{4}$/ required with the message 'Enter the 4-digit code', cashCollected: boolean optional }`.
  - `GET /state` returns `{ presence, offer, job }` in the same shape the ambulance `state` uses.

- [ ] **Step 1: Write the suite's preamble and the first failing assertions**

Create `backend/tests/api/delivery-riders.setup.mjs`, modelled on `drivers.setup.mjs`, creating approved `medicine_delivery` partners on `+919805000001` (nearest the seeded CP pharmacy), `+919805000002` and `+919805000003` (further out, both inside 20 km), and `+919805000099` (status `pending`), each with `details: { dob: '1995-04-02', vehicle: { kind: 'bike', plate, model: 'Splendor' } }`.

Create `backend/tests/api/p16-medicine-delivery.test.mjs` with the header helpers copied from `p7-medicine.test.mjs`, plus:

```js
import { io as ioClient } from 'socket.io-client'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5099'
/** Sign in to the Driver app, choosing a role when the phone has no login yet. */
const signInDriver = async (phone, role) => {
  await j('POST', '/auth/otp/send', { phone, app: 'driver' })
  return (await j('POST', '/auth/otp/verify', { phone, app: 'driver', code: '123456', role })).b.data?.accessToken
}
/** Polls the rider console until this delivery is the offer on screen. */
const waitRiderOffer = async (tok, code) => {
  for (let i = 0; i < 30; i++) {
    const o = (await j('GET', '/delivery/state', null, T(tok))).b.data?.offer
    if (o?.code === code) return o
    await sleep(200)
  }
  return null
}
/** Creates a COD or prepaid order, takes it through the pharmacy to `packing`, and returns it. */
const packedOrder = async ({ paymentMethod = 'cod' } = {}) => { /* create → waitOffer(v1) → accept → returns the order */ }
```

Then the first block:

```js
const amb = await signInDriver('9800000001')                       // existing approved ambulance driver
const rider = await signInDriver('9805000001')                     // existing approved rider
const rider2 = await signInDriver('9805000002')
const rider3 = await signInDriver('9805000003')
const riderPending = await signInDriver('9805000099')
let r = await j('POST', '/auth/otp/verify', { phone: '9805009999', app: 'driver', code: '123456' })
ok('a brand new number must choose a kind', r.s === 422 && r.b.code === 'ROLE_REQUIRED', r.b)
ok('the message names ambulance and medicines', /ambulance/i.test(r.b.message || '') && /medicine/i.test(r.b.message || ''), r.b.message)
r = await j('POST', '/auth/otp/verify', { phone: '9800000001', app: 'driver', code: '123456' })
ok('an existing ambulance driver is signed straight back in', r.s === 200 && r.b.data.user.role === 'driver', r.b.data?.user)
r = await j('POST', '/auth/otp/verify', { phone: '9805000001', app: 'driver', code: '123456' })
ok('an existing rider is signed straight back in', r.s === 200 && r.b.data.user.role === 'medicine_delivery', r.b.data?.user)
r = await j('GET', '/delivery/state', null, T(amb))
ok('an ambulance driver cannot open the delivery console', r.s === 403, r.b)
r = await j('GET', '/driver/state', null, T(rider))
ok('a rider cannot open the ambulance console', r.s === 403, r.b)
r = await j('GET', '/delivery/state', null, T(rider))
ok('a rider sees an empty console', r.s === 200 && r.b.data.offer === null && r.b.data.job === null, r.b)
r = await j('POST', '/delivery/status', { online: true }, T(riderPending))
ok('an unapproved rider cannot go online', r.s === 403, r.b)
r = await j('POST', '/delivery/jobs/000000000000000000000000/delivered', { otp: '12' }, T(rider))
ok('a 2-digit code is rejected', r.s === 422 && r.b.fieldErrors?.otp, r.b)
r = await j('GET', '/partner/me', null, T(rider))
const codes = (r.b.data?.documents || []).map((d) => d.type)
ok('a rider is asked for Aadhaar, not a PUC', codes.includes('aadhaar') && !codes.includes('puc'), codes)
```

- [ ] **Step 2: Register the suite and run it to verify it fails**

Add `'p16'` to the end of `ORDER` in `backend/tests/run-api-tests.mjs` and run `delivery-riders.setup.mjs` with the other setup scripts.
Run: `cd backend && npm run test:api 2>&1 | grep -E "p16|console|ROLE_REQUIRED"`
Expected: FAIL — `/delivery/*` is 404.

- [ ] **Step 3: Implement the validation and the controller**

`state(req, res)` returns `{ presence, offer, job }`: `presence` in the shape `driver.controller.js` uses; `offer` is the `MedicineDelivery` whose `offer.rider` is this rider and whose `offer.expiresAt` is in the future, as `deliveryOut(d, 'rider')` plus `{ offer: { expiresAt, seconds } }`; `job` is the delivery where `rider` is this rider and the status is `assigned` or `picked_up`. Like the ambulance `state`, clear an orphaned `busyWith` when neither is found. The remaining handlers are thin wrappers over `setRiderOnline`, `updateRiderLocation`, `acceptDelivery`, `endRiderOffer(…, 'declined', reason)`, `markPickedUp` and (Task 6) `riderDelivered`; `jobs` lists this rider's `delivered` deliveries, newest first, capped at 100.

- [ ] **Step 4: Mount the routes**

`backend/src/routes/v1/delivery.routes.js` applies `protect, requireRole('medicine_delivery')` to the whole router, with `validate(riderDeliveredSchema)` on `delivered`, `validate(reasonSchema)` on `decline`, `validate(driverStatusSchema)` on `status` and `validate(driverLocationSchema)` on `location`. Mount it at `/delivery` in `backend/src/routes/v1/index.js`. The existing `/driver` router already carries `requireRole('driver')`, so riders are refused there with no change.

- [ ] **Step 5: Run the suite to verify the block passes**

Run: `cd backend && npm run test:api 2>&1 | grep -E "FAIL" | head -20`
Expected: no FAIL lines.

- [ ] **Step 6: Commit**

```bash
git add backend/src/controllers/driver/delivery.controller.js backend/src/routes/v1/delivery.routes.js backend/src/validation/deliverySchemas.js backend/src/routes/v1/index.js backend/tests/api/p16-medicine-delivery.test.mjs backend/tests/api/delivery-riders.setup.mjs backend/tests/run-api-tests.mjs
git commit -m "Add the delivery rider API

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 6: Completion, earnings and cash

**Files:**
- Modify: `backend/src/services/medicine.service.js`
- Modify: `backend/src/services/deliveryDispatch.service.js`
- Modify: `backend/src/config/notificationTemplates.js`
- Modify: `backend/src/services/notify.service.js`
- Modify: `backend/src/controllers/driver/delivery.controller.js`

**Interfaces:**
- Consumes: `markPickedUp` (Task 4); `recordJobEarning`, `split`, `commissionPercent` from `ledger.service.js`; `recordCashPayment` from `payments.service.js`.
- Produces:
  - `settleOrder(order, { cashCollected, collectedBy, collectedByRole, byRider }): Promise<MedicineOrder>` exported from `backend/src/services/medicine.service.js` — the one place an order becomes `delivered`, recording the pharmacy earning and commission, reducing stock and recording cash. `byRider: true` sets `totals.vendorShare = totals.items - commission`; `false` keeps today's `totals.total - commission`.
  - `riderDelivered(riderId, deliveryId, { otp, cashCollected }): Promise<MedicineDelivery>` from `backend/src/services/deliveryDispatch.service.js`.
  - Template keys `medicine.picked_up` (customer) and `vendor.order_delivered` (pharmacy).

- [ ] **Step 1: Write the failing API assertions**

Append to `backend/tests/api/p16-medicine-delivery.test.mjs`:

```js
// a rider carries a COD order from ready to delivered
await j('POST', '/delivery/status', { online: true }, T(rider))
await j('POST', '/delivery/location', { lat: 28.6330, lng: 77.2180 }, T(rider))
const o2 = await packedOrder()
r = await j('POST', `/partner/vendor/orders/${o2.id}/ready`, null, T(v1)); ok('order ready', r.b.data?.status === 'ready', r.b)
const off2 = await waitRiderOffer(rider, null) || (await j('GET', '/delivery/state', null, T(rider))).b.data?.offer
ok('nearest rider offered', Boolean(off2), 'no offer')
ok('the rider never sees the delivery code', !JSON.stringify(off2).includes('deliveryOtp'), off2)
ok('the rider is told what to collect', off2?.collectAmount > 0, off2)
ok('the rider is given the pharmacy address', Boolean(off2?.pickup?.line), off2?.pickup)
const d2 = off2.id
r = await j('POST', `/delivery/offers/${d2}/accept`, {}, T(rider2))
ok('a rider who was not offered it cannot accept', r.s === 409 && r.b.code === 'OFFER_GONE', r.b)
r = await j('POST', `/delivery/offers/${d2}/accept`, {}, T(rider)); ok('rider accepts', r.s === 200 && r.b.data.status === 'assigned', r.b)
const otp2 = (await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))).b.data.deliveryOtp
r = await j('POST', `/partner/vendor/orders/${o2.id}/delivered`, { otp: otp2 }, T(v1))
ok('the pharmacy cannot close an order a rider holds', r.s === 409 && r.b.code === 'RIDER_ASSIGNED', r.b)
r = await j('POST', `/delivery/jobs/${d2}/pickup`, null, T(rider)); ok('picked up', r.b.data?.status === 'picked_up', r.b)
r = await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))
ok('the order follows the rider', r.b.data?.status === 'picked_up', r.b.data?.status)
ok('the customer sees the rider, without a phone number', r.b.data?.rider?.name && !JSON.stringify(r.b.data.rider).includes('98050'), r.b.data?.rider)
r = await j('POST', `/delivery/jobs/${d2}/delivered`, { otp: otp2 === '1111' ? '2222' : '1111', cashCollected: true }, T(rider))
ok('a wrong code is refused', r.s === 422 && r.b.fieldErrors?.otp, r.b)
r = await j('POST', `/delivery/jobs/${d2}/delivered`, { otp: otp2, cashCollected: true }, T(rider))
ok('delivered by the rider, cash taken', r.b.data?.status === 'delivered', r.b)
r = await j('GET', `/app/medicine/orders/${o2.id}`, null, T(cust))
ok('the order is delivered and paid by cash', r.b.data?.status === 'delivered' && r.b.data.payment?.method === 'cash', r.b.data)
r = await j('GET', '/partner/earnings', null, T(rider))
ok('the rider earned the delivery fee', (r.b.data?.entries || []).some((e) => e.bookingCode === o2.code && e.net === 30), r.b.data)
r = await A('GET', `/bookings/medicine/${o2.id}`)
ok('the pharmacy share excludes the delivery fee', r.b.data?.totals?.vendorShare === r.b.data.totals.items - r.b.data.totals.commission, r.b.data?.totals)
r = await j('GET', '/delivery/state', null, T(rider)); ok('the rider is free again', r.b.data?.job === null, r.b.data)

// a prepaid order asks the rider for nothing
await j('POST', '/delivery/status', { online: true }, T(rider3))
const o3 = await packedOrder({ paymentMethod: 'online' })   // paid through /app/payments before `ready`
r = await j('POST', `/partner/vendor/orders/${o3.id}/ready`, null, T(v1))
const off3 = await waitRiderOffer(rider3, null) || (await j('GET', '/delivery/state', null, T(rider3))).b.data?.offer
ok('a prepaid job shows nothing to collect', off3?.collectAmount === 0, off3)
await j('POST', `/delivery/offers/${off3.id}/accept`, {}, T(rider3))
await j('POST', `/delivery/jobs/${off3.id}/pickup`, null, T(rider3))
const otp3 = (await j('GET', `/app/medicine/orders/${o3.id}`, null, T(cust))).b.data.deliveryOtp
r = await j('POST', `/delivery/jobs/${off3.id}/delivered`, { otp: otp3 }, T(rider3))
ok('a prepaid order is closed without cash', r.b.data?.status === 'delivered', r.b)
r = await j('GET', `/app/medicine/orders/${o3.id}`, null, T(cust))
ok('the online payment is not overwritten by a cash record', r.b.data?.payment?.method === 'online', r.b.data?.payment)
```

- [ ] **Step 2: Run the suite to verify these fail**

Run: `cd backend && npm run test:api 2>&1 | grep -E "RIDER_ASSIGNED|rider earned|delivered by the rider"`
Expected: FAIL.

- [ ] **Step 3: Extract `settleOrder` from `markDelivered`**

Move the body of `markDelivered` after its OTP check into `settleOrder` with the signature above, and have `markDelivered` call it with `byRider: false`. Add a guard at the top of `markDelivered`: when the order has a `delivery` whose status is `assigned`, `picked_up` or `delivered`, throw `new ApiError(409, 'A Lifeline rider is delivering this order.', { code: 'RIDER_ASSIGNED' })`. Cash is recorded only when `order.payment?.status !== 'paid'`.

- [ ] **Step 4: Implement `riderDelivered`**

Loads the delivery for this rider in status `picked_up` with its order, checks `order.deliveryOtp` with the same `ApiError.validation` shape `markDelivered` uses, calls `settleOrder(order, { cashCollected, collectedBy: riderId, collectedByRole: 'medicine_delivery', byRider: true })`, moves the delivery to `delivered` with `times.deliveredAt`, records the rider's earning with `recordJobEarning({ user: riderId, role: 'medicine_delivery', service: 'medicine', bookingId: delivery._id, bookingCode: order.code, gross: delivery.deliveryFee, percent: 0, commission: 0, cashCollected })`, clears `busyWith`, and notifies.

- [ ] **Step 5: Add and send the two notifications**

In `backend/src/config/notificationTemplates.js`:
`{ key: 'medicine.picked_up', to: 'customer', service: 'medicine', title: 'Your medicines are on the way', body: '{{rider}} picked up order {{code}}. Give them your 4-digit code on delivery.' }` and
`{ key: 'vendor.order_delivered', to: 'vendor', service: 'medicine', title: 'Order delivered', body: 'Order {{code}} was delivered to the customer.' }`.
In `backend/src/services/notify.service.js`, add `'picked_up'` to the `medicine` entry's `statuses` and `rider` to its `vars`. Send `vendor.order_delivered` to `order.vendor` from `settleOrder`.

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
- Modify: `backend/src/services/deliveryDispatch.service.js` (`updateRiderLocation`)

**Interfaces:**
- Consumes: `MedicineDelivery.customer` / `.rider` (Task 3).
- Produces: `emitToDelivery(deliveryId, event, data)` from `backend/src/sockets/index.js`; socket events `delivery:watch` / `delivery:unwatch` acking `{ ok }` like `booking:watch`; the rider's position arrives as `rider:location` in the `delivery:<id>` room.

- [ ] **Step 1: Write the failing API assertions**

Append to `backend/tests/api/p16-medicine-delivery.test.mjs` (`o4`/`d4` is a fresh delivery assigned to `rider`, picked up):

```js
const cs = ioClient(ORIGIN, { path: '/api/socket.io', auth: { token: cust }, transports: ['websocket'] })
await new Promise((res) => cs.on('connect', res))
let ack = await cs.emitWithAck('delivery:watch', d4)
ok('the customer may follow their own delivery', ack?.ok === true, ack)
const osock = ioClient(ORIGIN, { path: '/api/socket.io', auth: { token: other }, transports: ['websocket'] })
await new Promise((res) => osock.on('connect', res))
ack = await osock.emitWithAck('delivery:watch', d4)
ok('another customer may not follow it', ack?.ok === false, ack)
const seen = new Promise((res) => cs.on('rider:location', res))
await j('POST', '/delivery/location', { lat: 28.6322, lng: 77.2178 }, T(rider))
const got = await Promise.race([seen, sleep(3000).then(() => null)])
ok('the rider’s position reaches the customer', got?.lat === 28.6322, got)
cs.close(); osock.close()
```

- [ ] **Step 2: Run the suite to verify it fails**

Run: `cd backend && npm run test:api 2>&1 | grep -E "follow|position reaches"`
Expected: FAIL — `delivery:watch` is not handled, so the ack is undefined.

- [ ] **Step 3: Add the room, the guard and the emitter**

In `backend/src/sockets/index.js`, mirror `booking:watch`: validate the 24-hex id, allow ops admins, and for a user allow only when `MedicineDelivery.exists({ _id, $or: [{ customer: d.userId }, { rider: d.userId }] })`; join `delivery:<id>`. Export `emitToDelivery`.

- [ ] **Step 4: Emit from `updateRiderLocation`**

After the presence write, when the row has a `busyWith`, also `emitToDelivery(busyWith, 'rider:location', { lat, lng, heading })`.

- [ ] **Step 5: Run the suite to verify it passes**

Run: `cd backend && npm run test:api 2>&1 | grep -E "follow|position reaches"`
Expected: three PASS lines.

- [ ] **Step 6: Commit**

```bash
git add backend/src/sockets/index.js backend/src/services/deliveryDispatch.service.js backend/tests/api/p16-medicine-delivery.test.mjs
git commit -m "Stream the rider's position to the customer

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 8: Driver app — choosing a kind and signing up as a rider

**Files:**
- Modify: `frontend/src/modules/driver-app/api/auth.ts`
- Modify: `frontend/src/modules/driver-app/api/partner.ts`
- Modify: `frontend/src/modules/driver-app/screens/auth/OtpScreen.tsx`
- Create: `frontend/src/modules/driver-app/screens/auth/DriverKindScreen.tsx`
- Create: `frontend/src/modules/driver-app/screens/kyc/RiderVehicleScreen.tsx`
- Modify: `frontend/src/modules/driver-app/screens/kyc/DriverDetailsScreen.tsx`
- Modify: `frontend/src/modules/driver-app/navigation/registration.ts`
- Modify: `frontend/src/modules/driver-app/navigation/RootNavigator.tsx`
- Modify: `frontend/src/modules/driver-app/store/DriverStore.tsx`

**Interfaces:**
- Consumes: `ROLE_REQUIRED` from `/auth/otp/verify` and the role-keyed `/partner/me` (Tasks 1–2).
- Produces:
  - `DriverRole = 'driver' | 'medicine_delivery'` exported from `api/auth.ts`; `verifyOtp(phone, code, role?)` passes `role` through and surfaces `ROLE_REQUIRED` to the caller.
  - `useDriverStore().role` — the signed-in account role, from `/auth/me`.
  - `registrationStack(state, role)` in `navigation/registration.ts` — the rider stack is `DriverDetails → RiderVehicle → DocumentList`.
  - Routes `DriverKind` and `RiderVehicle` on the root stack, both in `LINKING.skip`.

- [ ] **Step 1: Pass the role through sign-in**

In `api/auth.ts` add the `role` argument and the `DriverRole` type. In `OtpScreen.tsx`, when `verifyOtp` fails with `ROLE_REQUIRED`, navigate to `DriverKind` carrying the phone and code; when it succeeds, carry on as today. Store `role` in `DriverStore`.

- [ ] **Step 2: Build `DriverKindScreen`**

Two full-width cards — **Ambulance driver** ("Emergency trips, patient transport") and **Medicine delivery** ("Deliver medicines from partner pharmacies") — using the existing `components/ui` `Button`/`T` and `theme/colors`. Choosing one calls `verifyOtp(phone, code, role)` and then continues into that role's registration stack. Back signs out, as `DriverDetailsScreen` already does.

- [ ] **Step 3: Branch step 1 and build `RiderVehicleScreen`**

`DriverDetailsScreen` reads the role from the store: for `medicine_delivery` it drops the "Ambulance Driving Experience" field, adds a **Date of birth** field (`YYYY-MM-DD`), sends `details.dob`, and navigates to `RiderVehicle`. `RiderVehicleScreen` is `VehicleDetailsScreen` with the four ambulance types replaced by **Bike / Scooter / Other**, titled "Vehicle Details (Step 2/3)", navigating on to `DocumentList`.

- [ ] **Step 4: Route by role after sign-in**

In `navigation/registration.ts`, take the role and return the rider stack or the existing ambulance stack. Register both new screens in `RootNavigator.tsx` and add them to `LINKING.skip`. A returning rider whose profile is approved goes straight to `MainTabs` — that is the "registered number goes directly to delivery" behaviour, and it needs no new code because the server signs them into their own collection.

- [ ] **Step 5: Verify**

Run: `cd frontend && npx tsc --noEmit -p tsconfig.json && npm run build`
Expected: no type errors; build succeeds. Then at `/driver`: a new number reaches the kind choice, and a saved rider number skips it.

- [ ] **Step 6: Commit (preserve CRLF — do not run Prettier on these files)**

```bash
git add frontend/src/modules/driver-app/api/auth.ts frontend/src/modules/driver-app/api/partner.ts frontend/src/modules/driver-app/screens/auth frontend/src/modules/driver-app/screens/kyc frontend/src/modules/driver-app/navigation frontend/src/modules/driver-app/store/DriverStore.tsx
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
- Consumes: the eight `/delivery/*` routes (Task 5) and the `delivery:offer` socket event (Task 4).
- Produces: `deliveryApi` from `api/delivery.ts` with `state()`, `setOnline(online)`, `sendLocation(loc)`, `accept(id)`, `decline(id, reason)`, `pickup(id)`, `delivered(id, { otp, cashCollected })`, `jobs()`, and a `DeliveryJob` type matching `deliveryOut(d, 'rider')` from Task 3.

- [ ] **Step 1: Write `api/delivery.ts`**

Follow `api/dispatch.ts`: typed wrappers over the eight routes, and reuse that file's `connectLive` socket so `delivery:offer` lands in the store.

- [ ] **Step 2: Build the offer modal**

`IncomingDeliveryModal` mirrors `screens/request/IncomingRequestModal.tsx`: a countdown from `offer.seconds`, the pharmacy's name and distance, the drop area, the amount to collect, Accept / Decline. Reuse `DeclineSheet` for the reason.

- [ ] **Step 3: Build the active delivery screen**

`ActiveDeliveryScreen` mirrors `screens/trip/ActiveTripScreen.tsx` with two stages: **go to the pharmacy** (pickup address and phone, a "Picked up" button) and **go to the customer** (drop address, cash to collect when any, and a 4-digit code entry calling `delivered`). It uses the existing `components/LiveMap.tsx`.

- [ ] **Step 4: Branch the home tab and the request watcher**

`HomeScreen` renders `DeliveryHomeScreen` when the store's role is `medicine_delivery` — the same online switch and earnings summary, with today's deliveries in place of trips. Extend `RequestWatcher` in `RootNavigator.tsx` to open `IncomingDelivery` for a delivery offer, and relabel the Trips tab "Deliveries" with a `Package` icon for riders.

- [ ] **Step 5: Verify**

Run: `cd frontend && npx tsc --noEmit -p tsconfig.json && npm run build`
Expected: no type errors; build succeeds. Then, with the backend running, take an order end to end in the browser at `/driver`.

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
- Consumes: the customer view's `rider` block and `picked_up` status (Tasks 3 and 6); `delivery:watch` and `rider:location` (Task 7).
- Produces: `MedicineStatus` includes `'picked_up'`; `MedicineOrder.rider: { name: string; vehicle: string; plate: string } | null` and `MedicineOrder.deliveryId: string | null`; `MEDICINE_STEP.picked_up`; `watchDelivery(id, handlers)`.

- [ ] **Step 1: Extend the types and the step map**

In `api/medicine.ts` add `'picked_up'` to `MedicineStatus`, add `rider` and `deliveryId` to `MedicineOrder`, and add
`picked_up: { title: 'On the way to you', badge: 'Out for delivery', step: 3 }` to `MEDICINE_STEP`, keeping `delivered` at step 4. Add `watchDelivery(id, handlers)` beside the existing socket code, joining `delivery:watch` and forwarding `rider:location`.

- [ ] **Step 2: Show the rider and the map**

In `screens/medicine.tsx`, when the order is `picked_up` and `rider` is set, show a rider card (name, vehicle, plate) above the existing delivery-code card, and render `components/LiveMap.tsx` with the rider's live position and the delivery address, following the ambulance screen's pattern. Keep the 5-second polling fallback.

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

## Task 11: Admin — delivery riders and the delivery on an order

**Files:**
- Modify: `frontend/src/modules/admin-panel/navigation.js`
- Modify: `frontend/src/modules/admin-panel/AdminRoutes.jsx`
- Modify: `frontend/src/modules/admin-panel/pages/partners/PartnerPages.jsx`
- Modify: `frontend/src/modules/admin-panel/components/bookings/MedicineOrderDetail.jsx`
- Modify: `backend/src/controllers/admin/operations.controller.js`
- Modify: `backend/src/config/permissions.js`

**Interfaces:**
- Consumes: `medicine_delivery` partners (Tasks 1–2) and `MedicineDelivery` (Task 3).
- Produces: `GET /api/v1/admin/partners?role=medicine_delivery` lists riders; `GET /api/v1/admin/bookings/medicine/:id` includes the populated delivery as `deliveryOut(d, 'admin')`.

- [ ] **Step 1: Add the Delivery riders page**

Add `{ to: 'delivery-riders', label: 'Delivery riders', icon: Bike, permission: 'drivers.view' }` to the People group in `navigation.js`, and a route in `AdminRoutes.jsx` rendering the existing `PartnersPage` with `role="medicine_delivery"`. Add the role to `ROLE_LABELS` and to `roleSummary` in `PartnerPages.jsx` (a rider reads `BIKE · DL05RD0099`), and to the role select on the Document types page. Reuse the existing `drivers.view` / `kyc.view` permissions from `backend/src/config/permissions.js` rather than adding new ones — riders are drivers for access purposes, so no admin role has to be re-granted.

- [ ] **Step 2: Return and show the delivery on the order**

In `backend/src/controllers/admin/operations.controller.js`, populate `delivery` on `getMedicine` and return it through `deliveryOut(d, 'admin')`. In `MedicineOrderDetail.jsx`, add a Delivery section: the rider's name, vehicle and plate, the `times` block, how many riders were offered it, and a plain "No rider was available — the pharmacy delivered it" line when the delivery is `no_rider` or absent on a delivered order.

- [ ] **Step 3: Verify**

Run: `cd frontend && npm run build && cd ../backend && npm run test:api 2>&1 | tail -5`
Expected: build succeeds; no FAIL lines. Then check the Delivery riders page, the KYC queue and a delivered order's detail view.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/modules/admin-panel backend/src/controllers/admin/operations.controller.js backend/src/config/permissions.js
git commit -m "Admin: a Delivery riders page and the delivery on an order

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
for (const t of [rider, rider2, rider3]) await j('POST', '/delivery/status', { online: false }, T(t))
const o5 = await packedOrder()
r = await j('POST', `/partner/vendor/orders/${o5.id}/ready`, null, T(v1)); ok('ready with no rider online', r.b.data?.status === 'ready', r.b)
await sleep(1500)
r = await A('GET', `/bookings/medicine/${o5.id}`)
ok('the delivery records that no rider was found', r.b.data?.delivery?.status === 'no_rider', r.b.data?.delivery)
ok('the order is not stuck — still ready', r.b.data?.status === 'ready', r.b.data?.status)
const otp5 = (await j('GET', `/app/medicine/orders/${o5.id}`, null, T(cust))).b.data.deliveryOtp
r = await j('POST', `/partner/vendor/orders/${o5.id}/delivered`, { otp: otp5, cashCollected: true }, T(v1))
ok('the pharmacy can still close it itself', r.b.data?.status === 'delivered', r.b)

// a rider coming online picks up a delivery nobody took
const o6 = await packedOrder()
await j('POST', `/partner/vendor/orders/${o6.id}/ready`, null, T(v1))
await sleep(1200)
await j('POST', '/delivery/status', { online: true }, T(rider))
await j('POST', '/delivery/location', { lat: 28.6330, lng: 77.2180 }, T(rider))
const off6 = await (async () => { for (let i = 0; i < 30; i++) { const o = (await j('GET', '/delivery/state', null, T(rider))).b.data?.offer; if (o) return o; await sleep(200) } return null })()
ok('a rider coming online is offered the waiting delivery', Boolean(off6), 'not re-offered')

// going offline mid-job releases the delivery
await j('POST', `/delivery/offers/${off6.id}/accept`, {}, T(rider))
await j('POST', '/delivery/status', { online: false }, T(rider))
await sleep(500)
r = await A('GET', `/bookings/medicine/${o6.id}`)
ok('going offline releases the delivery', ['searching', 'offered', 'no_rider'].includes(r.b.data?.delivery?.status) && !r.b.data.delivery?.rider, r.b.data?.delivery)
r = await j('GET', '/delivery/state', null, T(rider)); ok('the rider is no longer locked', r.b.data?.job === null, r.b.data)

// a declined offer moves to the next rider
const o7 = await packedOrder()
for (const t of [rider, rider2]) { await j('POST', '/delivery/status', { online: true }, T(t)); await j('POST', '/delivery/location', { lat: 28.6330, lng: 77.2180 }, T(t)) }
await j('POST', `/partner/vendor/orders/${o7.id}/ready`, null, T(v1))
const first = await (async () => { for (let i = 0; i < 30; i++) { for (const [tok, who] of [[rider, 'rider'], [rider2, 'rider2']]) { const o = (await j('GET', '/delivery/state', null, T(tok))).b.data?.offer; if (o) return { o, tok, who } } await sleep(200) } return null })()
ok('one of the two riders was offered it', Boolean(first), 'no offer')
r = await j('POST', `/delivery/offers/${first.o.id}/decline`, { reason: 'Too far' }, T(first.tok)); ok('declined', r.s === 200, r.b)
const second = first.who === 'rider' ? rider2 : rider
ok('passed to the other rider', Boolean(await (async () => { for (let i = 0; i < 30; i++) { const o = (await j('GET', '/delivery/state', null, T(second))).b.data?.offer; if (o?.id === first.o.id) return o; await sleep(200) } return null })()), 'not passed on')

// the rider's own history and earnings
r = await j('GET', '/delivery/jobs', null, T(rider3)); ok('a rider sees their finished deliveries', Array.isArray(r.b.data), r.b)
r = await A('GET', '/partners?role=medicine_delivery')
ok('admin lists delivery riders', (r.b.data || []).length >= 3 && r.b.data.every((p) => p.role === 'medicine_delivery'), r.b.data?.length)
```

- [ ] **Step 2: Run the suite and fix until every line passes**

Run: `cd backend && npm run test:api 2>&1 | tail -30`
Expected: the new assertions FAIL where behaviour from Tasks 4 and 6 is missing; fix the service code until every line PASSes. Report any that cannot pass rather than relaxing the assertion.

- [ ] **Step 3: Run everything**

Run: `cd backend && node --test tests/unit && npm run test:api 2>&1 | tail -5`
Expected: zero FAIL lines across every suite, p1 through p16.

- [ ] **Step 4: Document it**

Add a "Medicine delivery riders" section to `backend/README.md`: the new login collection, the `medicine_deliveries` collection, the two settings, and the `/api/v1/delivery` routes. In `docs/BACKEND-MASTER-PLAN.md` §0.1, replace the open "Vendor — delivery handover … → decide" row with the decision taken and a pointer to the spec.

- [ ] **Step 5: Commit**

```bash
git add backend/tests/api/p16-medicine-delivery.test.mjs backend/README.md docs/BACKEND-MASTER-PLAN.md
git commit -m "Cover the delivery rider edge cases end to end

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```
