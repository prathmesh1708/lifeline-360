# Hospital & Ayushman Plan

> **Built on 10 Dec 2026.** Everything below shipped; see Phase 12 in
> [BACKEND-MASTER-PLAN.md](BACKEND-MASTER-PLAN.md) for what the finished feature does, and
> `backend/tests/api/p15-hospital-ayushman.test.mjs` for the end-to-end proof. Two things
> changed during the build and are corrected in place below: **where beds live** (see the
> section below — one typed sub-document on the listing, not two copies), and that a
> customer's card status is decided only by the *required* document types.

---

## How a hospital is stored

One rule: **the copy a patient reads is the copy the panel writes.** No mirrors.

| Data | Where it lives | Who writes it |
| --- | --- | --- |
| Hospital name, address, phone, specialities, PM-JAY flag | `Hospital` (catalogue) | approval copies it from the registration; profile edits keep it in step |
| **Beds** — `{ total, available, icu, updatedAt }` | `Hospital.beds`, a typed sub-document | the hospital's panel (free + ICU); `total` follows the registration's bed count |
| Taking admission requests | `Hospital.accepting` | the panel's switch |
| Registration & KYC — who runs it, licence numbers, documents, status | `Partner` (role `hospital`) + `KycDocument` | the hospital during sign-up, admins on review |
| Admission requests | `HospitalRequest` | customer raises, hospital answers |

```js
// backend/src/models/catalog/index.js
beds: {
  total:     { type: Number, default: 0, min: 0 },  // sanctioned beds
  available: { type: Number, default: 0, min: 0 },  // free right now — what a patient sees
  icu:       { type: Number, default: 0, min: 0 },  // of the free beds, how many are ICU
  updatedAt: Date,                                  // stamped by the model on every save
}
```

Three things the schema guarantees, so a bad number can't reach a patient:

- `min: 0` on each count, and `bedsSchema` (validation/hospitalSchemas.js) rejects **more free beds than the
  hospital has** and **more free ICU beds than free beds** — with the message on the field that is wrong.
- `beds.updatedAt` is set by a `pre('save')` hook on the model, not by callers, so no code path can save a
  count without saying when it was declared. The app shows the patient how fresh it is.
- A profile edit writes only `beds.total`, so re-saving the registration can never wipe the free counts.

A bed count sent as a plain number (a spreadsheet import, an older payload) is read as the total, so the
directory rows keep working.

**Migration:** `npm run migrate:beds` (dry run) → `npm run migrate:beds -- --apply`. It folds the old flat
`beds`/`bedsAvailable`/`bedsIcu`/`bedsUpdatedAt` and the panel's former `Partner.beds` copy into the one
sub-document, preferring the panel's live counts, clamps impossible numbers, and clears the old fields.

Adds an Ayushman (PM-JAY) track to Lifeline 360:

1. **Customer Ayushman card verification** — the user uploads their card, an admin verifies it.
2. **Hospital tile in the User app** — replaces "Consult a doctor" in the services grid and opens a list of
   empanelled (Ayushman-accepting) hospitals.
3. **Hospital panel** (`/hospital`) — hospitals register, sign in, and work their admission requests.
4. **Admin** — Ayushman document types + card verification live in `/admin/kyc`; hospital applications are
   approved in `/admin/hospitals-partners`; requests are visible under Bookings.

The design reuses, almost one-for-one, the Blood Bank track that already exists (`blood_bank` partner role +
`/blood-bank` panel + `BloodBank` catalogue listing). Nothing here invents a new pattern.

---

## 0. What already exists (verified in the code)

| Thing | Where | Reuse |
| --- | --- | --- |
| `Hospital` catalogue model with `ayushman: Boolean`, city/state/location/phone/beds/specialities | [catalogRegistry.js:187](backend/src/config/catalogRegistry.js#L187), [models/catalog/index.js:140](backend/src/models/catalog/index.js#L140) | This becomes the **public listing** a hospital partner is linked to, exactly like `BloodBank` ↔ `Partner(blood_bank)` |
| Public hospital finder + `GET /public/catalog/hospitals`, `GET /public/hospital-cities` | [public/catalog.controller.js:63](backend/src/controllers/public/catalog.controller.js#L63), [AyushmanHospitalsPage.jsx](frontend/src/modules/landing-page/pages/AyushmanHospitalsPage.jsx) | User-app hospital list calls the same endpoint |
| `ayushman` service toggle + `web.ayushmanSample` setting | [settingsRegistry.js:22](backend/src/config/settingsRegistry.js#L22) | `serviceOn('ayushman')` already gates the tile |
| Partner KYC: `Partner`, `KycDocType`, `KycDocument`, `PrivateFile` | [models/partners/index.js](backend/src/models/partners/index.js) | New `hospital` partner role; new `customer` doc-type role for the Ayushman card |
| Per-login account collections, shared person `_id` | [models/auth/accounts.js](backend/src/models/auth/accounts.js) | Add `hospital → hospital_logins` |
| Panel pattern: routes → controller → service → React module | `bloodbank.routes.js`, `controllers/bloodbank/`, `services/bloodbank.service.js`, `frontend/src/modules/bloodbank-panel/` | Copy shape for hospital |
| Admin partner KYC queue + doc-type manager | [partners.controller.js](backend/src/controllers/admin/partners.controller.js), [PartnerPages.jsx](frontend/src/modules/admin-panel/pages/partners/PartnerPages.jsx) | Extend, don't fork |

**Gap:** KYC today is partner-only. `Partner.role` and `KycDocType.role` are both `PARTNER_ROLES`. Customer
Ayushman verification needs the same document machinery pointed at a customer. Phase 1 below widens exactly
that, with no change to how partners work.

---

## Phase 1 — Customer Ayushman verification (backend)

### 1.1 Widen the document registry to customers

`backend/src/models/partners/index.js`

```js
export const PARTNER_ROLES = ['driver', 'vendor', 'caretaker', 'blood_bank', 'lab', 'hospital']
/** Roles that have an admin-managed document checklist: partners + the customer Ayushman card. */
export const DOC_TYPE_ROLES = [...PARTNER_ROLES, 'customer']
```

- `kycDocTypeSchema.role` enum → `DOC_TYPE_ROLES` (so admins can add "Ayushman card", "Aadhaar" under a
  **Customer** tab in the existing Document types manager).
- Keep `kycDocumentSchema.partner` for partners; add a sibling model rather than overloading it:

```js
// New: a customer's verification document (Ayushman card today, anything else admin adds later).
const customerDocumentSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'CustomerAccount', required: true },
  type: String,              // KycDocType.code, role 'customer'
  number: String,            // card / PMJAY id
  holderName: String,
  expiryDate: String,
  file: { type: Schema.Types.ObjectId, ref: 'PrivateFile', default: null },
  status: { type: String, enum: DOC_STATUSES, default: 'pending' },
  rejectionReason: String,
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
  reviewedAt: Date,
}, { timestamps: true })
customerDocumentSchema.index({ user: 1, type: 1 }, { unique: true })
export const CustomerDocument = mongoose.model('CustomerDocument', customerDocumentSchema)
```

Why a separate model and not `KycDocument`: `KycDocument.partner` is `required` and every existing query,
the admin file-download guard and the unique index assume a `Partner`. A sibling keeps partner KYC untouched
and makes "is this user Ayushman-verified?" a one-field lookup.

- Cache the verdict on the customer account for fast gating:
  `accounts.js` → customer schema gets `ayushman: { status: 'none'|'pending'|'verified'|'rejected', number, verifiedAt }`
  (only on the customer schema — `buildSchema(role)` already takes a role, add the block when `role === 'customer'`).

### 1.2 Service — `backend/src/services/ayushman.service.js`

Mirrors `partner.service.js`:

- `customerChecklist(userId)` → active `KycDocType`s with `role: 'customer'` + the user's latest upload,
  with the same `missing | pending | approved | rejected | expired` states.
- `uploadCustomerDocument(user, type, { number, holderName, expiryDate, file })` → `storePrivateFile(...)`
  (already exported by `partner.service.js`), upsert `CustomerDocument`, reset to `pending`, set
  `account.ayushman.status = 'pending'`.
- `reviewCustomerDocument(admin, docId, decision, reason)` → sets doc status, recomputes
  `account.ayushman.status`, fires `notify('ayushman.verified' | 'ayushman.rejected', …)`.
- `isAyushmanVerified(userId)` — used to gate hospital requests.

### 1.3 Routes

`routes/v1/app.routes.js` (customer app, already `protect` + `requireRole('customer')`):

```
GET    /api/v1/app/ayushman            → checklist + card status
POST   /api/v1/app/ayushman/documents/:type   (uploadDocument) → upload/replace
GET    /api/v1/app/ayushman/files/:id  → own file only
```

Admin (`routes/v1/admin/index.js`), next to the existing partner KYC block:

```
GET  /admin/ayushman                      can('kyc.view')    list, ?status=pending default
GET  /admin/ayushman/:id                  can('kyc.view')
POST /admin/ayushman/:id/review           can('kyc.approve') { decision, reason }
```

`partners.file` (`GET /admin/files/:id`) gains a third lookup branch: a `CustomerDocument` with that `file`,
allowed for `kyc.view` — same shape as the existing prescription branch.

`docTypeSchema` in `validation/partnerSchemas.js`: `role` enum → `DOC_TYPE_ROLES`.

### 1.4 Notifications

`config/notificationTemplates.js`, `to: 'customer'`, `service: 'ayushman'`:

- `ayushman.submitted` — "Card sent for verification"
- `ayushman.verified` — "Ayushman card verified"
- `ayushman.rejected` — `{{reason}}`

---

## Phase 2 — Hospital partner role (backend)

Everything a blood bank has, a hospital gets.

### 2.1 Accounts & role

`models/auth/accounts.js`:

```js
APP_ROLES          += 'hospital'
ACCOUNT_COLLECTIONS.hospital = 'hospital_logins'
ACCOUNT_MODEL_NAMES.hospital = 'HospitalAccount'
APP_ACCOUNT_ROLES.hospital   = ['hospital']
ROLE_APP.hospital            = 'hospital'
PARTNER_ACCOUNT_ROLES       += 'hospital'
export const HospitalAccount = mongoose.model(ACCOUNT_MODEL_NAMES.hospital, buildSchema('hospital'))
```

Also: `validation/authSchemas.js` `clientApp` enum `+ 'hospital'`; `services/notify.service.js` `APP_FOR.hospital = 'hospital'`;
`services/partner.service.js` `roleForRequest` gains the `hospital` branch; `routes/v1/partner.routes.js`
`requireRole(... , 'hospital')`.

Because `personIdForPhone` already shares `_id` across collections, a hospital admin who is also an app user
keeps one person id — no migration needed.

> ⚠️ Known trap (see [partner-login-vs-contact-phone]): the hospital's **login** phone is not its public
> contact phone. Keep `Hospital.phone` (public, from the catalogue) separate from `HospitalAccount.phone`
> (login), as the blood bank panel does.

### 2.2 Partner profile `details` for hospitals

`Partner.details` (Mixed) for `role: 'hospital'`, validated in `validation/partnerSchemas.js`:

```
name, registrationNo, type (govt | private | trust), state, city, area, address,
location { lat, lng }, contactPhone, email, beds, specialities[],
emergency24x7, bloodBank, ayushman: { empanelled: true, hospitalCode }   // PM-JAY id
```

`blockers()` gets a hospital clause (same shape as blood bank):
`if (partner.role === 'hospital' && !partner.details?.location?.lat) out.push('Set your hospital’s location on the map')`
plus `…ayushman?.hospitalCode` → "Add your PM-JAY empanelment code".

### 2.3 Approval publishes the listing

New `services/hospital.service.js`, copied from `bloodbank.service.js`:

- `ensureListing(partner)` — on approve, upsert a `Hospital` catalogue doc from `partner.details`
  (`code` = `H-<partner id suffix>` or the PM-JAY code), `active: true`, `ayushman` from the profile,
  and store `partner.details.listing = hospital._id`.
- `syncListing(partner)` — profile edits flow to the listing; suspend/reject sets `active: false`.

Hook both into `admin/partners.controller.js → review()`, next to the existing blood-bank branch.

Net effect: **the website's existing Ayushman finder and the new User-app list are automatically fed by
approved hospital partners**, while admin-entered hospitals keep working as before.

### 2.4 Admission requests — `models/bookings/HospitalRequest.js`

Modelled on `BloodRequest` (broadcast → responses → acceptance), which is the closest existing flow.

```js
{
  code: 'HSP-…',
  customer: { type: ObjectId, ref: 'CustomerAccount' },
  patient: { name, age, gender, relation },
  ayushman: { number, verified: Boolean, documentId },   // snapshot at request time
  hospital: { type: ObjectId, ref: 'Hospital' },         // the listing chosen
  partner:  { type: ObjectId, ref: 'Partner' },          // who answers in the panel
  speciality: String,
  reason: String,                 // what the patient needs
  preferredDate: String,          // YYYY-MM-DD
  urgency: { type: String, enum: ['normal', 'urgent'] },
  attachments: [{ type: ObjectId, ref: 'PrivateFile' }], // reports, referral letter
  status: { type: String, enum: [
    'pending',      // sent to the hospital
    'accepted',     // hospital will admit; slot/instructions given
    'declined',
    'admitted',     // patient came in
    'completed',
    'cancelled',
  ], default: 'pending' },
  response: { message, admitDate, department, contactPerson, contactPhone, respondedAt },
  declineReason: String,
  cancelReason: String,
  timeline: [{ status, at, by }],
}
```

Free of charge (like blood) — no `Payment` discriminator, consistent with [payments-design].

### 2.5 Customer endpoints — `controllers/app/hospital.controller.js`

```
GET  /api/v1/app/hospitals                ?city&state&speciality&ayushman=1&near=lat,lng  (listing + distance)
GET  /api/v1/app/hospitals/:id
POST /api/v1/app/hospitals/:id/requests   → 403 AYUSHMAN_NOT_VERIFIED unless isAyushmanVerified()
GET  /api/v1/app/hospital-requests
GET  /api/v1/app/hospital-requests/:id
POST /api/v1/app/hospital-requests/:id/cancel
```

Reuse `services/geo.js` / `maps.service.js` for distance sorting, as the ambulance flow does.

### 2.6 Hospital panel endpoints — `routes/v1/hospital.routes.js`

Direct copy of `bloodbank.routes.js`:

```
router.use(protect, requireRole('hospital'), hospitalCtl.loadHospital)
GET  /api/v1/hospital/overview
PUT  /api/v1/hospital/availability      { acceptingAdmissions }
GET  /api/v1/hospital/beds   PUT /api/v1/hospital/beds    { total, available, icu }
GET  /api/v1/hospital/requests          ?status
GET  /api/v1/hospital/requests/:id
POST /api/v1/hospital/requests/:id/accept    { message, admitDate, department, contactPerson, contactPhone }
POST /api/v1/hospital/requests/:id/decline   { reason }
POST /api/v1/hospital/requests/:id/admitted
POST /api/v1/hospital/requests/:id/complete
GET  /api/v1/hospital/requests/:id/files/:fileId
```

Registration + KYC for a hospital go through the shared `/api/v1/partner/*` routes, same as a blood bank.

### 2.7 Permissions, roles, settings

- `config/permissions.js`: new group `{ key: 'hospitals', label: 'Hospitals', permissions: ['hospitals.view', 'hospitals.write'] }`;
  add both to `operations` and `kyc_reviewer` default roles; new scoped role `hospital_staff`
  (`SCOPED_ROLE_KEYS += 'hospital_staff'`) so an admin login can be pinned to one hospital, like `blood_bank_staff`.
- `admin/partners.controller.js`: `VIEW_PERMISSION.hospital = 'hospitals.view'`, `WRITE_PERMISSION.hospital = 'hospitals.write'`.
- `settingsRegistry.js`: `SERVICE_KEYS` — relabel/extend `ayushman` to `{ key: 'ayushman', label: 'Ayushman hospitals' }`
  (the User-app tile reads `serviceOn('ayushman')`); optional `ayushman.requireVerifiedCard` boolean so the
  gate can be relaxed without a deploy.
- `notificationTemplates.js`, `to: 'hospital'` / `'customer'`: `hospital.request_new`, `hospital.request_accepted`,
  `hospital.request_declined`, `hospital.admitted`.
- `admin/reports.controller.js`: a `hospital` dataset row set, matching the `blood` one.

### 2.8 Admin operations

`controllers/admin/operations.controller.js` + routes, mirroring the blood block:

```
GET  /admin/bookings/hospital        can('bookings.view')
GET  /admin/bookings/hospital/:id
POST /admin/bookings/hospital/:id/cancel   can('bookings.write')
```

Plus the scoped panel routes `/admin/panel/hospital/*` for `hospital_staff` logins, same as `/panel/blood/*`.

---

## Phase 3 — Admin panel (React)

1. **`/admin/kyc` — Ayushman tab.** `PartnerPages.jsx` `DocTypesManager` already filters doc types by role;
   add `customer` to `ROLE_OPTIONS` so an admin can create the "Ayushman card" document type
   (title, number label "PM-JAY / card number", expiry, required). *This is the "admin adds the documents"
   the request asks for.*
2. **`/admin/kyc` — "Ayushman cards" queue.** New tab beside the partner queue: list of
   `GET /admin/ayushman?status=pending`, row → drawer with the card image (`/admin/files/:id`), number,
   holder name, and Approve / Reject (reason). New `services/adminApi.js` entry `ayushmanApi`.
3. **`/admin/hospitals-partners`.** `<PartnersPage role="hospital" …/>` — the existing component is already
   role-generic; add `ROLE_LABELS.hospital` in `components/partners/PartnerDetail.jsx` and a hospital section
   to the `details` renderer.
4. **Navigation** (`navigation.js`): People group → `{ to: 'hospitals-partners', label: 'Hospitals', icon: Building2, permission: 'hospitals.view' }`.
   Keep the existing `hospitals` catalogue item (rename its label to "Hospital directory" to avoid confusion).
5. **Bookings**: a "Hospital requests" tab in the Bookings page, copied from the Blood tab.
6. **Staff page**: `hospital_staff` scope picker — the scope selector already keys off `SCOPED_ROLE_KEYS`;
   point it at the `hospitals` catalogue resource.

## Phase 4 — Hospital panel (React, `/hospital`)

Scaffold by copying `frontend/src/modules/bloodbank-panel/` → `hospital-panel/` and renaming:

```
HospitalRoutes.jsx, api.js, index.js
context/PanelContext.jsx           ← auth + partner profile, app: 'hospital'
layout/PanelLayout.jsx
components/ HospitalProfileForm.jsx, Documents.jsx, RequestActions.jsx, Toasts.jsx, ui.jsx
pages/ LoginPage, OnboardingPage, DashboardPage, RequestsPage, RequestDetailPage,
       BedsPage (replaces InventoryPage), ProfilePage, NotificationsPage, SupportPage
```

Register it in [routes/AppRoutes.jsx](frontend/src/routes/AppRoutes.jsx) as a lazy `/hospital/*` route, next
to `/blood-bank/*` and `/lab/*`.

Flow: OTP login (`app: 'hospital'`) → onboarding (profile → location → documents → submit) → "waiting for
approval" → once approved, the dashboard with incoming admission requests.

## Phase 5 — User app

Per [repo-line-endings] and [web-apps]: edit `user-app/src/**` (CRLF, no Prettier), then run the app-kit sync
script to mirror into `frontend/src/modules/user-app/`. Hand-ported files are edited twice.

1. **Home tile swap** — [home.tsx:150](user-app/src/screens/home.tsx#L150):

```tsx
{serviceOn('ayushman') ? <PhotoService title="Hospitals" sub="Ayushman empanelled" img={images.svcHospital} k="hospital" onPress={() => navigation.navigate('HospitalHome')} /> : null}
```

**Decided:** the doctor tile is removed from the home services grid outright — Hospitals takes its place.
The doctor module (FindDoctor, profiles, appointments, video call) stays routable and is still reached from
Search and from existing bookings; only the home tile goes. Add `images.svcHospital` to
`user-app/src/theme/images` + the web asset folder.

2. **New screen file `user-app/src/screens/hospital.tsx`** exporting, in the style of `blood.tsx`:
   - `HospitalHomeScreen` — Ayushman card status banner at the top:
     *not uploaded* → "Verify your Ayushman card" CTA; *pending* → "Under review"; *verified* → green chip.
     Below: city/speciality filters and the hospital list (distance, beds, emergency, "Ayushman" chip).
   - `AyushmanVerifyScreen` — the admin-defined checklist rendered from `GET /app/ayushman`: card number,
     holder name, photo capture/upload → `POST /app/ayushman/documents/:type`.
   - `HospitalDetailScreen` — profile, specialities, call button, "Request admission".
   - `HospitalRequestScreen` — patient, speciality, reason, preferred date, urgency, attachments.
     Blocked with a link to `AyushmanVerifyScreen` when the card is not verified.
   - `HospitalRequestStatusScreen` — timeline + the hospital's response (admit date, department, contact).
3. **`user-app/src/api/hospital.ts`** — typed wrappers for the Phase-2.5 endpoints.
4. **`RootNavigator.tsx`** — register the five screens; add a hospital-requests group to `bookings.tsx`.
5. **Profile** — "Ayushman card" row showing the status, opening `AyushmanVerifyScreen`.

## Phase 6 — Tests & seed

- `backend/tests/api/` → new `p12-hospital.test.mjs`: customer uploads a card → admin approves → hospital
  registers + KYC → admin approves → listing appears in `/public/catalog/hospitals` → customer requests
  admission → hospital accepts → admitted → completed. Plus the negative: unverified card ⇒ 403
  `AYUSHMAN_NOT_VERIFIED`.
- Register the suite in `tests/run-api-tests.mjs` `ORDER` and pass the `SEED_ADMIN_*` overrides
  (see [api-test-admin-creds]).
- `scripts/seed.js` / `seed-data`: an "Ayushman card" customer doc type, hospital KYC doc types
  (registration certificate, PM-JAY empanelment letter, NABH/licence), and 2–3 demo hospital partners.

---

## Order of work

| Step | Deliverable | Depends on |
| --- | --- | --- |
| 1 | `DOC_TYPE_ROLES`, `CustomerDocument`, `ayushman.service.js`, app + admin routes | — |
| 2 | Admin: Customer doc types + Ayushman review queue | 1 |
| 3 | `hospital` account role, partner role, profile schema, permissions | — (parallel with 1) |
| 4 | `hospital.service.js` listing sync + approval hook | 3 |
| 5 | `HospitalRequest` model, customer endpoints, hospital panel endpoints | 1, 3 |
| 6 | Admin: hospital partners page, bookings tab, nav | 3, 5 |
| 7 | `/hospital` React panel | 3, 5 |
| 8 | User app: tile swap, verify + hospital screens, API, sync to frontend | 1, 5 |
| 9 | Tests + seed | all |

All nine steps are done.

## Risks / decisions to confirm

1. **Doctor tile — decided.** Removed from the home grid; Hospitals replaces it. The doctor screens stay
   registered in the navigator so existing appointments and deep links keep working.
2. **Real PM-JAY verification.** There is no public PM-JAY verification API available to private integrators;
   verification here is admin eye-ball review of the uploaded card. If an official API is obtained later,
   `ayushman.service.js` is the single place to plug it in.
3. **Catalogue vs partner hospitals — decided.** Both coexist. The User-app list shows both; "Request
   admission" only appears on partner-owned ones, with a Call button on the rest.
4. **Beds — decided.** Panel-reported bed counts are self-declared, like blood stock. No reconciliation.
