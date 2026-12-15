# Medicine delivery riders — design

**Date:** 2026-12-15
**Status:** approved (design); plan at `docs/superpowers/plans/2026-12-15-medicine-delivery-riders.md`

---

## 1. Intent and why

Medicine orders today end at the pharmacy's own doorstep delivery: the
pharmacy packs, marks the order `ready`, and later marks it `delivered` by
entering the 4-digit code the customer reads out. There is no Lifeline rider
in the loop, so the platform cannot see where an order is, cannot pay a rider,
and the customer gets no live tracking between "out for delivery" and
"delivered".

This adds that missing leg: a **delivery rider** who is alerted when a nearby
pharmacy has an order packed, picks it up, is tracked live by the customer,
takes payment (online or cash), and closes the order with the customer's OTP.
Both the customer and the pharmacy are notified when it completes.

It also adds a **second kind of driver** to the Driver app. A rider enters
their phone number, chooses **Ambulance** or **Medicine delivery**, and from
then on that number belongs to the kind it registered as.

`docs/BACKEND-MASTER-PLAN.md` §0.1 recorded this as an open decision:
*"Vendor — delivery handover: rider is mock; no delivery-partner system in
scope → decide: vendor's own rider, or third-party."* This design settles it:
**Lifeline's own riders, with the pharmacy's own rider kept as the fallback.**

## 1.1 Decisions taken by the project owner

These were asked and answered, and the rest of the design follows from them:

1. **Delivery riders get their own MongoDB collection** for their login
   accounts, separate from ambulance drivers.
2. **The delivery job gets its own collection too**, holding the rider, the
   pickup and drop, and the times — not a sub-document on the medicine order.
3. **Sign-in is phone + OTP**, with no password, like every other login in the
   project.

---

## 2. Goals

- A driver signs in by phone and, on first sign-in, chooses **Ambulance** or
  **Medicine delivery**. Each kind has its own login collection, its own
  sign-up fields and its own documents.
- A delivery rider's sign-up collects vehicle details, driving licence,
  Aadhaar and date of birth, and goes to the existing admin KYC queue for
  approval.
- After approval, that phone number lands straight in the delivery console on
  every later sign-in — no second choice screen.
- When a pharmacy marks an order packed, the nearest free, online, approved
  delivery rider within 20 km is offered the job, one at a time, on a
  countdown, as ambulance dispatch already works.
- The customer follows the rider live on a map, the same way they already
  follow an ambulance.
- The customer pays online or by cash on delivery.
- The rider closes the job by entering the customer's 4-digit code.
- On completion the customer and the pharmacy are both notified.

## 3. Non-goals

- Batching several orders onto one rider. One rider, one job.
- Rider shift planning, zones, or incentive schemes.
- Riders for any other service (lab sample pickup, blood, nursing).
- Third-party delivery aggregators (Dunzo / Porter / Shadowfax).
- Passwords for riders, and therefore no forgot-password flow.
- Changing how a pharmacy is found, how prescriptions are read, or how the
  pharmacy's commission is calculated.
- Masked calling between rider and customer beyond what already exists.

## 4. Anti-goals — what would make this a failure even if it works

- An order that can get **stuck** because no rider took it. If no rider is
  available the pharmacy must still be able to deliver and close the order
  itself, as it does today.
- An ambulance driver who can be pulled onto a medicine delivery, or a rider
  who can be offered an ambulance trip.
- A driver whose existing ambulance profile, documents, trips, earnings or
  payouts are disturbed by this change.
- Two "deliver" buttons — pharmacy and rider both able to close the same order
  at the same moment, double-recording the earning.
- A rider's login or delivery history landing in `driver_logins` or in
  `AmbulanceBooking`, which is exactly what the separate collections exist to
  prevent.

## 5. Constraints found in the code

| Constraint | Where | Consequence |
|---|---|---|
| One collection per login role, with `role` `immutable`, and a registry of role → collection → model | `backend/src/models/auth/accounts.js` | A new role is added in one place and picked up everywhere; this is the pattern the owner's decision asks for. |
| `APP_ACCOUNT_ROLES` already allows one app to sign in to **two** roles (`partner: ['vendor', 'caretaker']`), resolved by a `role` field on `/auth/otp/verify` with a `ROLE_REQUIRED` error | `backend/src/models/auth/accounts.js`, `backend/src/controllers/auth/auth.controller.js:67` | The "enter number, then choose" flow is already built. The Driver app becomes the second two-role app. |
| All of a phone's logins share one `_id` (the person id), via `personIdForPhone` | `backend/src/models/auth/accounts.js` | A rider who is also a customer keeps one id across collections; no data is orphaned. |
| `Partner` rows, KYC document types and the admin KYC queue are all keyed by `role` | `backend/src/models/partners/index.js` | A new role gets its own profile schema and its own document checklist with no new "kind" concept. |
| `DriverPresence.user` refs `DriverAccount` and `busyWith` refs `AmbulanceBooking` | `backend/src/models/partners/DriverPresence.js` | Riders need their own presence collection; reusing this one would break both refs. |
| Ledger `role` enum is `['driver','vendor','caretaker','lab','blood_bank']`; `Payout.role` is a free string | `backend/src/models/finance/index.js:61` | The ledger enum must gain the new role; payouts need no schema change. |
| `markDelivered(vendorId, …)` records the pharmacy earning, reduces stock and takes the cash in one place | `backend/src/services/medicine.service.js:697` | Completion must move to the rider without duplicating any of it. |
| Socket `booking:watch` authorises only against `AmbulanceBooking` | `backend/src/sockets/index.js` | Live tracking of a delivery needs its own room and its own check. |
| Driver KYC today is `dl, rc, insurance, puc, first_aid, police` | `backend/src/scripts/seed-data/kyc-doc-types.json` | Riders get their own seeded list; no Aadhaar type exists yet. |
| Radii are per-service settings (`ops.maxDispatchRadiusKm` 15, `medicine.maxRadiusKm` 8) | `backend/src/config/settingsRegistry.js` | The 20 km rider radius gets its own setting. |
| No app login has a password; only `AdminUser` does, with bcrypt | `backend/src/models/auth/AdminUser.js` | Confirms decision 3: riders sign in by OTP and the new collection has no password field. |
| App sources are CRLF and are not Prettier-formatted | project memory | Driver/user/partner app files keep CRLF; do not reformat. |

## 6. Approaches considered

### A. A `kind` field on the existing driver profile — not chosen

Keep one `driver_logins` collection and one `Partner` row, and branch
everything on `details.kind`. Fewer moving parts and no new models. **The
project owner chose against this**, asking for separate collections. It also
has a real cost of its own: `kind` becomes load-bearing in the dispatch query,
the document checklist, the admin lists and every guard, and a row written
before the feature has no `kind` at all — so every read has to defend against
a missing value.

### B. Third-party aggregator (Dunzo / Porter / Shadowfax) — rejected

No rider onboarding, no KYC, no payouts to build. Rejected because it works
against why this is wanted: the request is for *Lifeline's own* riders, with
Lifeline's own approval queue and Lifeline's own tracking. It also makes COD
settlement and the delivery code somebody else's API.

### C. A separate login role and a separate delivery-job collection — **chosen**

`medicine_delivery` becomes the seventh app login role, with its own
`medicine_delivery_logins` collection, its own `Partner` profile schema, its
own KYC document types and its own presence collection. The delivery job lives
in its own `medicine_deliveries` collection, linked to the medicine order.

This is what the owner asked for, and the codebase rewards it: because
`Partner`, KYC and the admin queue are all keyed by `role`, a new role gets
profiles, documents, approval and listings for free, with no `kind` field
anywhere and no defending against missing values. `requireRole('medicine_delivery')`
guards the rider endpoints and `requireRole('driver')` keeps ambulance drivers
out of them, so the two can never be offered each other's work.

The trade-offs, accepted:

- The new role must be registered in each place that enumerates roles
  (`APP_ROLES`, `ACCOUNT_COLLECTIONS`, `ACCOUNT_MODEL_NAMES`,
  `APP_ACCOUNT_ROLES.driver`, `ROLE_APP`, `PARTNER_ACCOUNT_ROLES`,
  `PARTNER_ROLES`, the ledger role enum). Missing one is the main risk, so the
  plan pins it with a test that walks the registry.
- One person cannot drive an ambulance *and* deliver medicines on the same
  phone number without two registrations. Their logins would share one person
  id, so nothing breaks, but the app shows one kind at a time.
- The medicine order and the delivery job are two documents, so anything that
  shows both reads both.

**Decided: C.**

---

## 7. The design

### 7.1 The rider's login collection

A seventh app login role, added to the registry in
`backend/src/models/auth/accounts.js`:

| | |
|---|---|
| Role | `medicine_delivery` |
| Collection | `medicine_delivery_logins` |
| Model | `MedicineDeliveryAccount` |
| App | `driver` (`APP_ACCOUNT_ROLES.driver = ['driver', 'medicine_delivery']`) |
| Sign-in | phone + OTP, no password |

It is built by the same `buildSchema(role)` factory as every other login, so it
carries `_id` (the shared person id), `phone` (unique), `role` (immutable),
`name`, `email`, `gender`, `dob`, `avatarUrl`, `language`, `status`,
`profileCompleted`, `lastLoginAt`, `loginCount` and `toPublic()`. No password,
no reset token, no lockout fields.

The role is also added to `PARTNER_ROLES`, so a rider gets a `Partner` profile,
a KYC document checklist, a place in the admin KYC queue and the
`draft → pending → approved` flow with no new code; and to the ledger `role`
enum, so a rider can earn and be paid out.

### 7.2 Sign-in and routing

The Driver app becomes the second app with two login roles, so it uses the
mechanism the Partner app already uses:

- `POST /auth/otp/send { phone, app: 'driver' }` — unchanged.
- `POST /auth/otp/verify { phone, app: 'driver', code, role? }`:
  - the phone already has a login in one of the two collections → signed in to
    that one. **This is the "registered number goes straight to its own part"
    behaviour.**
  - the phone has neither → `422 ROLE_REQUIRED`, and the app shows the
    **Ambulance / Medicine delivery** choice, then retries with `role`.

The existing `ROLE_REQUIRED` message names vendors and caretakers, so it
becomes per-app copy.

### 7.3 The rider's profile and documents

- `PROFILE_SCHEMAS.medicine_delivery` in
  `backend/src/validation/partnerSchemas.js`: `displayName`, `city`, `area`,
  and `details` with `email`, `dob` (`YYYY-MM-DD`, at least 18 years ago),
  `languages`, and `vehicle` = `{ kind: bike | scooter | other, plate, model,
  year? }` using the same Indian-plate validator.
- Its own seeded KYC document types, under role `medicine_delivery`: driving
  licence, Aadhaar card, vehicle registration (RC), insurance, police
  clearance. No PUC and no BLS/EMT certificate — those are ambulance
  documents. The driver list is untouched.
- Approval is the existing admin KYC queue. A new **Delivery riders** page in
  the admin panel lists them, beside Drivers & fleet.

### 7.4 The delivery job collection

A new `MedicineDelivery` model (`medicine_deliveries`), one document per
delivery, holding the booking and its times:

- `code` — `LL-D-12345`, unique, in the style of the other booking codes.
- `order` — the `MedicineOrder` it delivers, unique, so one order has at most
  one delivery.
- `customer`, `vendor` — the two ends, by person id.
- `rider`, `riderSnapshot` (`name`, `vehicle`, `plate`) — set on accept.
- `status` — `searching → offered → assigned → picked_up → delivered`, plus
  `no_rider` and `cancelled`.
- `pickup` — the pharmacy's name, area, line, phone and location.
- `drop` — the customer's address and location, copied from the order.
- `paymentMethod`, `collectAmount`, `deliveryFee`, `cashCollected`.
- `offer` — `{ rider, expiresAt }` while one is on screen.
- `offers[]` — every rider asked, with `distanceKm`, `etaMinutes`,
  `offeredAt`, `response` (`accepted | declined | timeout | withdrawn`),
  `reason`, `at`.
- **`times`** — `offeredAt`, `assignedAt`, `pickedUpAt`, `deliveredAt`,
  `noRiderAt`, which is the "time" half of the owner's second decision, kept in
  one block so a report can read it without walking the timeline.
- `timeline[]` — `{ status, at, by, note }`, as the bookings already have.

`MedicineOrder` changes in only two ways: one new status, `picked_up`, between
`ready` and `delivered`; and a `delivery` pointer to the `MedicineDelivery`
document, so the customer view can show the rider without a scan.

### 7.5 Rider dispatch

A new `backend/src/services/deliveryDispatch.service.js`, built to mirror
`dispatch.service.js` (one offer at a time, countdown, timeout → next,
in-process timers, restart recovery):

- Triggered when a pharmacy marks an order `ready`: the service creates the
  `MedicineDelivery` document and starts offering.
- Candidates: approved `medicine_delivery` partners whose
  `DeliveryRiderPresence` is online, free, and has a GPS fix newer than the
  existing 3-minute staleness window, within `ops.deliveryRadiusKm` of the
  **pharmacy**, nearest first.
- Offered one at a time for `ops.deliveryOfferSeconds`; decline or timeout
  moves to the next; accepting is an atomic `findOneAndUpdate` so two riders
  can never win the same job.
- `DeliveryRiderPresence` is its own collection: `user` → `MedicineDeliveryAccount`,
  `partner`, `online`, `location`, `locationAt`, `busyWith` →
  `MedicineDelivery`, `onlineSince`.
- **Fallback:** if no rider accepts, the delivery becomes `no_rider`, the order
  stays `ready`, and the pharmacy keeps its existing ability to deliver and
  close it. The order is never stuck. When a rider later comes online, any
  `no_rider` delivery nearby is offered again.

### 7.6 Completion and money

- The rider enters the customer's existing 4-digit `deliveryOtp` — no second
  code is created.
- One function settles the order, whoever delivered it: the pharmacy's earning
  and commission, the stock reduction and the cash record each run exactly
  once.
- The **delivery fee goes to the rider**, as a ledger entry with role
  `medicine_delivery`; the pharmacy's commission base stays on the medicines
  only, so its share becomes `items − commission` when a rider delivered.
- **Cash on delivery** is recorded against the rider
  (`collectedByRole: 'medicine_delivery'`), so it settles from the rider's
  ledger, not the pharmacy's.
- **Online** orders are already settled: the rider is shown ₹0 to collect and
  no cash is recorded.
- Once a delivery is `assigned` or later, the pharmacy's own `delivered`
  action is refused, which removes the double-completion risk.

### 7.7 Live tracking

- New socket events `delivery:watch` / `delivery:unwatch` for a
  `MedicineDelivery` id, authorised against that delivery's `customer` and
  `rider`, joining a `delivery:<id>` room.
- The rider's position updates are emitted into that room as
  `rider:location`.
- The customer's medicine screen reuses `LiveMap` and the same socket helper
  the ambulance screen already uses.

### 7.8 Notifications

- A rider-offer push, `medicine_delivery.new_job`.
- `medicine.picked_up` to the customer, naming the rider.
- A completion notice to the **pharmacy**, which today gets nothing when an
  order finishes.

### 7.9 Admin

- A new **Delivery riders** page under People, listing `medicine_delivery`
  partners, and the role added to the KYC queue's filters and labels.
- Two new settings under Operations: `ops.deliveryRadiusKm` (20) and
  `ops.deliveryOfferSeconds` (45).
- The medicine order detail view gains a Delivery section: the rider, the
  times, how many riders were asked, and a plain line when no rider was found.
- Riders appear in Payments & payouts through the ledger role, with no new
  page.

---

## 8. What is left to the builder

- Whether `deliveryDispatch.service.js` duplicates dispatch's timer and
  recovery code or factors the shared parts out. Either is acceptable; sharing
  is preferable only if it does not destabilise ambulance dispatch.
- The exact copy on the Ambulance / Medicine delivery choice screen and the
  rider registration steps, following the existing Driver app screens.
- Whether the rider's "picked up" confirmation is its own screen or a stage on
  the active-job screen.

## 9. Calls made where the decisions did not reach

1. **No-rider fallback:** the pharmacy still delivers and closes the order.
2. **The delivery fee goes to the rider**, not the pharmacy.
3. **Aadhaar is a KYC document**, not a profile field, so it is stored and
   reviewed like every other document.
4. **One phone, one kind.** A number that already has a Driver-app login
   always signs in to that login; the app offers no way to add the other
   kind to the same number. Someone who wants both uses a second number.
   (Corrected after implementation: an earlier draft said they could
   register twice on one number.)
5. **Nothing is migrated.** Existing drivers stay exactly as they are in
   `driver_logins` — the new collection starts empty, so there is no migration
   script and no risk to the live fleet.
