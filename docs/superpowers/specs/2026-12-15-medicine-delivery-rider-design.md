# Medicine delivery riders — design

**Date:** 2026-12-15
**Status:** approved (design); plan to follow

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

It also adds a **second kind of driver** to the Driver app, so the same app
serves ambulance drivers and delivery riders without a second codebase or a
second login collection.

`docs/BACKEND-MASTER-PLAN.md` §0.1 recorded this as an open decision:
*"Vendor — delivery handover: rider is mock; no delivery-partner system in
scope → decide: vendor's own rider, or third-party."* This design settles it:
**Lifeline's own riders, with the pharmacy's own rider kept as the fallback.**

---

## 2. Goals

- A driver signs in by phone and, on first sign-in, chooses **Ambulance** or
  **Medicine delivery**. Each kind has its own sign-up fields and documents.
- A delivery rider's sign-up collects vehicle details, driving licence,
  Aadhaar and date of birth, and goes to the existing admin KYC queue for
  approval.
- After approval, that phone number lands straight in the delivery console on
  every later sign-in — no second choice screen.
- When a pharmacy marks an order packed, the nearest free, online, approved
  delivery rider within 20 km is offered the job, one at a time, on a
  countdown, exactly as ambulance dispatch already works.
- The customer follows the rider live on a map, the same way they already
  follow an ambulance.
- The customer pays online or by cash on delivery.
- The rider closes the order by entering the customer's 4-digit code.
- On completion the customer and the pharmacy are both notified.

## 3. Non-goals

- Batching several orders onto one rider. One rider, one order.
- Rider shift planning, zones, or incentive schemes.
- Riders for any other service (lab sample pickup, blood, nursing).
- Third-party delivery aggregators (Dunzo / Porter / Shadowfax).
- Changing how a pharmacy is found, how prescriptions are read, or how the
  pharmacy's commission is calculated.
- Masked calling between rider and customer beyond what already exists.

## 4. Anti-goals — things that would make this a failure even if it works

- An order that can get **stuck** because no rider took it. If no rider is
  available, the pharmacy must still be able to deliver and close the order
  itself, as it does today.
- An ambulance driver who can be pulled onto a medicine delivery, or a rider
  who can be offered an ambulance trip.
- A driver whose existing ambulance profile, documents, trips, earnings or
  payouts are disturbed by this change.
- Two separate "deliver" buttons — pharmacy and rider both able to close the
  same order at the same moment, double-recording the earning.

## 5. Constraints found in the code

| Constraint | Where | Consequence |
|---|---|---|
| Each login role has its own collection; `role` is `immutable` | `backend/src/models/auth/accounts.js` | "Delivery rider" cannot be a new login role without a new collection and a fork of every driver endpoint. |
| One `Partner` row per (`user`, `role`) — unique index | `backend/src/models/partners/index.js` | One phone cannot hold both an ambulance profile and a delivery profile. The kind must live *on* the driver profile. |
| `DriverPresence.busyWith` is typed `ref: 'AmbulanceBooking'` | `backend/src/models/partners/DriverPresence.js` | Needs a separate lock field for orders; reusing `busyWith` would break the ambulance ref. |
| Socket `booking:watch` authorises only against `AmbulanceBooking` | `backend/src/sockets/index.js` | Live tracking of an order needs that check widened. |
| `KycDocType` is keyed by (`role`, `code`) only | `backend/src/models/partners/index.js` | Without a kind, riders would be asked for a PUC and a BLS/EMT certificate. |
| Driver KYC today is `dl, rc, insurance, puc, first_aid, police` | `backend/src/scripts/seed-data/kyc-doc-types.json` | No Aadhaar type exists; DOB is on the login account (`dob`) but never asked in the Driver app. |
| `markDelivered(vendorId, …)` records the earning, reduces stock and takes the cash | `backend/src/services/medicine.service.js:697` | Completion must move to the rider without duplicating any of that. |
| Ledger `role` enum already includes `driver` | `backend/src/models/finance/index.js:61` | A rider earning needs no schema change. |
| Radii are per-service settings (`ops.maxDispatchRadiusKm` 15, `medicine.maxRadiusKm` 8) | `backend/src/config/settingsRegistry.js` | The 20 km rider radius gets its own setting, not a reused one. |
| App sources are CRLF and are not Prettier-formatted | project memory | Driver/user/partner app files keep CRLF; do not reformat. |

## 6. Approaches considered

### A. New `delivery` login role and collection — rejected

A seventh account role (`delivery_logins`) alongside `driver`. Clean
separation, and `requireRole('delivery')` would guard rider endpoints for
free. Rejected because it forks the Driver app in two: two sessions, two
`/partner/me` shapes, two KYC flows, two presence models, and a person who
drives an ambulance by day and delivers by evening would need two logins on
one phone. It also contradicts the stated behaviour that *the same number*
signs in and is routed by what it already is.

### B. Third-party aggregator (Dunzo / Porter / Shadowfax) — rejected

No rider onboarding, no KYC, no payouts to build. Rejected because it works
directly against why this is wanted: the request is for *Lifeline's own*
riders, with Lifeline's own approval queue and Lifeline's own tracking. It
also makes COD settlement and the delivery OTP somebody else's API.

### C. A kind on the driver's Partner profile — **chosen**

`details.kind: 'ambulance' | 'delivery'` on the one `Partner` row a driver
already has. One login collection, one session, one `/partner/me`, one KYC
queue, one presence document; everything that differs branches on `kind`.
Sign-up, documents, dispatch and the console are selected by it. The trade-off
is that `kind` becomes load-bearing in several places (dispatch filters, KYC
document filtering, admin lists) and a driver cannot be both kinds at once —
accepted, because being both at once is not wanted and would break the
"one rider, one job" guarantee anyway.

**Decided: C.**

---

## 7. The design

### 7.1 Driver kind

- `Partner.details.kind` on driver profiles: `'ambulance' | 'delivery'`.
  Existing driver profiles have no `kind`; they are read as `'ambulance'`, and
  a one-off migration script backfills the field so later code can rely on it.
- `PROFILE_SCHEMAS.driver` in `backend/src/validation/partnerSchemas.js`
  splits on `kind`:
  - **ambulance** — unchanged (`experienceYears`, `vehicle.type` from the
    ambulance-type catalogue, `equipment`).
  - **delivery** — `vehicle.kind` (`bike` / `scooter` / `other`), `plate`
    (same Indian-plate validator), `model`, `year`, plus `dob` (YYYY-MM-DD,
    with a minimum-age check) and the Aadhaar number, which is stored as a
    KYC document, not on the profile.
- `kind` is set once, on the first save of step 1, and is then read-only.
  Changing it is an admin action, not a rider action.

### 7.2 Sign-in and routing

No change to `/api/v1/auth/otp/verify` — the Driver app still has exactly one
login role. The choice happens *after* sign-in, from what `GET /partner/me`
returns:

- no driver profile yet → the app shows a two-card **Ambulance / Medicine
  delivery** screen, then starts that kind's registration stack;
- a profile exists → the app reads `details.kind` and goes straight to that
  kind's registration stack or console. This is the "registered number goes
  directly into the delivery part" behaviour.

`frontend/src/modules/driver-app/navigation/registration.ts` branches on
`kind` to build the resume stack.

### 7.3 KYC documents

- `KycDocType` gains an optional `kind` field (empty = applies to every kind
  of that role). Driver types `puc` and `first_aid` are marked
  `kind: 'ambulance'`; `rc` and `insurance` stay shared; a new `aadhaar` type
  is added with `kind: 'delivery'` and a number label.
- `GET /partner/me` returns only the document types matching the partner's
  kind.
- Approval is the existing admin KYC queue and the existing
  `draft → pending → approved` flow. Nothing new.

### 7.4 Rider dispatch

A new `backend/src/services/deliveryDispatch.service.js`, built to mirror
`dispatch.service.js` (one-at-a-time offers, road-ETA re-ranking of the
nearest few, in-process timers, restart recovery):

- Triggered when a pharmacy marks an order `ready`.
- Candidates: `Partner` with `role: 'driver'`, `details.kind: 'delivery'`,
  `status: 'approved'`, whose `DriverPresence` is online, free, and has a GPS
  fix newer than the existing 3-minute staleness window, within
  `ops.deliveryRadiusKm` of the **pharmacy**.
- Offered one at a time for `ops.deliveryOfferSeconds`; decline or timeout
  moves to the next; accepting is an atomic `findOneAndUpdate` so two riders
  can never get the same order.
- `DriverPresence` gains `kind` (so the ambulance query excludes riders and
  vice versa) and `busyWithOrder` (`ref: 'MedicineOrder'`), separate from
  `busyWith`.
- **Fallback (my call, since it was left open):** if no rider accepts, the
  order stays `ready` and the pharmacy keeps its existing ability to deliver
  and close it itself. The order is never stuck, and nothing a pharmacy can
  do today stops working. The order records that rider dispatch was tried and
  found nobody, so it is visible in the admin board.

### 7.5 Order flow

- One new status, `picked_up`, between `ready` and `delivered`:
  `… → packing → ready → picked_up → delivered`.
- A `delivery` sub-document on `MedicineOrder`: the rider, a rider snapshot
  (name, phone, vehicle), the offer currently out with its expiry, the offer
  history (mirroring the existing `offers` array), and `pickedUpAt`.
- The customer's existing 4-digit `deliveryOtp` is unchanged and is now shown
  through `picked_up` as well.
- **Completion** moves to the rider: the rider enters the code, and the same
  bookkeeping that `markDelivered` does today runs once — pharmacy earning and
  commission, stock reduction, cash recording — plus a **rider earning** for
  the delivery fee via `recordJobEarning` with role `driver`, service
  `medicine` (the ledger enum already allows it). The pharmacy's commission
  base is unchanged: commission is on the medicines, and the delivery fee now
  goes to the rider instead of staying with the pharmacy.
- A pharmacy can only close an order itself while no rider holds it. Once an
  order is `picked_up`, the pharmacy's `delivered` action is refused — which
  removes the double-completion risk.

### 7.6 Payment

Both methods already exist on the order (`paymentMethod: 'cod' | 'online'`,
online through `payments.service.js` with the medicine `Payment`
discriminator). Changes are only about who collects:

- **Online** — unchanged. The rider sees the order as prepaid and collects
  nothing.
- **Cash on delivery** — `recordCashPayment` is called with
  `collectedByRole: 'driver'` and the rider's id, so the cash sits against the
  rider's ledger for payout settlement instead of the pharmacy's.

### 7.7 Live tracking

- Socket `booking:watch` is widened to accept a medicine order id and
  authorise it against that order's `customer` and `delivery.rider`.
- The rider's `driver:location` updates are emitted into the order's room.
- The customer's medicine screen reuses `LiveMap` and the same socket helper
  the ambulance screen already uses.

### 7.8 Notifications

- New templates: `medicine.picked_up` to the customer (rider's name and
  vehicle, reminder about the code), and a rider-offer push.
- `medicine.delivered` is kept for the customer, and a matching notice is
  added for the **pharmacy**, which today gets nothing on completion.

### 7.9 Admin

- **Drivers & fleet** gains an Ambulance / Delivery filter; the per-role
  summary column shows the rider's vehicle instead of the ambulance type.
- The **KYC queue** needs no change — it already lists by `Partner.role`.
- Two new settings under Operations: `ops.deliveryRadiusKm` (default 20) and
  `ops.deliveryOfferSeconds` (default 45).
- The medicine order detail view shows the rider and the delivery timeline.

---

## 8. What is left to the builder

- Whether `deliveryDispatch.service.js` duplicates dispatch's timer/recovery
  code or factors the shared parts out. Either is acceptable; a shared helper
  is preferable only if it does not destabilise ambulance dispatch.
- The exact copy on the Ambulance / Medicine delivery choice screen and the
  rider registration steps, following the existing Driver app screens.
- Where the rider's in-app "pick up" confirmation sits (its own screen versus
  a stage on the existing active-job screen).
- Test placement: a new `p16-medicine-delivery.test.mjs` API suite added to
  `ORDER` in `tests/run-api-tests.mjs`, with admin credentials passed as the
  other suites do.

## 9. Calls I made that were not explicitly decided

1. **No-rider fallback:** the pharmacy still delivers and closes the order.
   (§7.4 — this was the one question left open.)
2. **The delivery fee goes to the rider**, not the pharmacy; the pharmacy's
   commission base stays on the medicines only.
3. **`kind` is set once and only an admin can change it.**
4. **Aadhaar is a KYC document**, not a field on the profile, so it is stored
   and reviewed like every other document.
5. **Existing drivers are backfilled as `ambulance`** by a migration script.
