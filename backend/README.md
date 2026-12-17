# Lifeline 360 — Backend API

Express 4 (ESM) + MongoDB (Mongoose). Serves the User, Driver and Partner apps,
the website and the Master Admin panel. Build plan: `docs/BACKEND-MASTER-PLAN.md`.

```bash
npm install
cp .env.example .env    # then fill in values
npm run seed            # default admin roles + first Super Admin (+ demo app accounts in dev)
npm run dev             # http://localhost:5000
```

## Layout

```
src/
  config/       env.js (all settings), db.js, mailer.js, permissions.js (admin permission catalogue + default roles)
  models/       auth/ (User, AdminUser, AdminRole, Otp, RefreshToken, Device), system/ (AuditLog)
  controllers/  auth/ (mobile-app sign-in), admin/ (auth, staff, roles, users, audit, dashboard)
  routes/       index.js → v1/ (auth.routes.js, admin/)
  services/     otp, sms (console | msg91 | twilio), token, audit, mail, captcha
  middleware/   authMiddleware (protect, requireRole, protectAdmin, requirePermission), validate, rateLimiter, errorHandler
  validation/   Zod schemas
  utils/        ApiError, crypto (hashing, AES, TOTP), pagination, html
  scripts/      seed.js
```

## Responses

Success: `{ success: true, data, meta? }` · Failure: `{ success: false, message, code?, fieldErrors? }`.
`fieldErrors` maps field → message so forms can show it next to the input.

## Authentication

**Mobile apps** (phone + OTP). Send `Authorization: Bearer <accessToken>`.

| Method | Path | Body |
|---|---|---|
| POST | `/api/v1/auth/otp/send` | `{ phone, app: user\|driver\|partner }` |
| POST | `/api/v1/auth/otp/verify` | `{ phone, app, code, role? }` → `{ accessToken, refreshToken, isNewUser, user }`. Partner app first sign-in needs `role: vendor\|caretaker`. |
| POST | `/api/v1/auth/refresh` | `{ refreshToken }` → new pair (old one is revoked; reusing it signs out every device in that chain) |
| POST | `/api/v1/auth/logout` · `/logout-all` | `{ refreshToken, fcmToken? }` |
| GET/PATCH/DELETE | `/api/v1/auth/me` | profile; DELETE = account deletion (store requirement) |
| POST | `/api/v1/auth/devices` | `{ fcmToken, platform }` for push |

Access tokens last 15 minutes, refresh tokens 30 days. Store both in the Keychain / Keystore.

**Admin panel** (email + password, optional two-step code). Tokens are httpOnly cookies; every
non-GET request must send `X-Requested-With: XMLHttpRequest`.

`/api/v1/admin/auth/`: `login`, `2fa/verify`, `refresh`, `logout`, `forgot-password`, `reset-password`,
`me` (GET/PATCH), `change-password`, `2fa/setup`, `2fa/enable`, `2fa/disable`.

Admin resources (each checks a permission from `config/permissions.js`):
`/api/v1/admin/dashboard`, `/staff`, `/roles`, `/roles/permissions`, `/users`, `/users/:id/status`, `/audit-logs`,
`/settings` (GET registry + values, PATCH `{ values }`), `/zones`, `/banners`, `/faqs`, `/legal-pages` (list/get/POST/PUT/DELETE),
`/media` (POST image, multipart `file`), `/enquiries` (list, PATCH status/owner/note), `/catalog/:list` (see below).
Lists accept `?page&limit&sort&search` and return `meta: { page, limit, total, pages }`.

## Public content (no sign-in)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/public/bootstrap?app=web\|user\|driver\|partner` | Settings that app may see, service on/off, live banners |
| GET | `/api/v1/public/faqs?app=…` | Grouped by category |
| GET | `/api/v1/public/legal/:slug` | `privacy-policy`, `terms`, … |
| GET | `/api/v1/public/banners?app=…&placement=…` | Only active, in-schedule banners |
| GET | `/api/v1/public/serviceability?pincode=` | Which zone / services serve a pincode |
| GET | `/api/v1/public/media/:id` | Images uploaded in the admin panel (stored in MongoDB) |
| POST | `/api/v1/public/enquiries/:kind` | `contact`, `partner`, `ambulance`, `blood` — website forms; saved, then emailed to the team |
| GET | `/api/v1/public/catalog` | Every active catalogue list + `version` (the User app caches by version) |
| GET | `/api/v1/public/catalog/:list` | One list, e.g. `hospitals?ayushman=true&city=Pune`, `medicines?category=fever` |
| GET | `/api/v1/public/hospital-cities?ayushman=true` | States/cities with hospitals and a centre point |

**Catalogue** lists (`specialties`, `doctors`, `medicine-categories`, `medicines`, `lab-tests`, `lab-slots`,
`nursing-services`, `ambulance-types`, `hospitals`, `blood-banks`, `membership-plans`, `membership-benefits`) are
defined once in `src/config/catalogRegistry.js` (validation, references, filters). Admin CRUD lives at
`/api/v1/admin/catalog/:list`; every item has a permanent `code` that the apps use as its id, and items that others
reference can't be deleted or have their code changed while in use.

Settings are defined in `src/config/settingsRegistry.js`: add a field there and it appears in Admin → Settings
and (if `public`) in bootstrap. `npm run seed` loads the website's FAQs and legal pages from
`src/scripts/seed-data/website-content.json` only when those collections are empty.

## Partners & KYC (Phase 4)

Driver app and Partner app (`Authorization: Bearer …`), mounted at `/api/v1/partner` — the role comes from the app:

| Method | Path | Notes |
|---|---|---|
| GET | `/me` | Profile, document checklist (`missing / pending / approved / rejected / expired`) and `blockers` |
| PUT | `/profile` | Role-specific details (`validation/partnerSchemas.js`); drivers include `details.vehicle` |
| PUT | `/bank` | Account number is encrypted; only `last4` is ever returned |
| POST | `/documents/:type` | Multipart `file` (JPG/PNG/WebP/PDF ≤ 5 MB, checked by content) + `number`, `expiryDate` |
| POST | `/submit` | Sends the application to the admin KYC queue |
| GET | `/files/:id` | The partner's own uploads only |

Admin: `/api/v1/admin/partners?role&status&search` (KYC queue = `status=pending`, longest waiting first),
`/partners/:id`, `POST /partners/:id/documents/:type/review` (approve/reject + reason),
`POST /partners/:id/review` (approve / reject / suspend / reinstate), `/files/:id`, `/kyc-doc-types`.
KYC files are stored in MongoDB (`PrivateFile`) and are never served by the public media route.

## Ambulance dispatch (Phase 5)

Customer (User app, `/api/v1/app/ambulance`): `POST /estimate`, `POST /bookings`, `GET /bookings`, `GET /bookings/:id`,
`POST /bookings/:id/cancel` (before the patient is on board), `POST /bookings/:id/retry` (after `no_driver`).

Driver (`/api/v1/driver`, approved drivers only): `GET /state`, `POST /status { online }`, `POST /location`,
`POST /offers/:id/accept`, `POST /offers/:id/decline`, `POST /trips/:id/advance` (accepted → arrived → on_board →
reached → completed), `GET /trips`.

Admin: `GET /operations/live`, `GET /bookings/ambulance`, `GET /bookings/ambulance/:id`,
`POST /bookings/ambulance/:id/assign { driverId }`, `POST /bookings/ambulance/:id/cancel { reason }`.

**Live updates**: Socket.IO at path `/api/socket.io`. Apps connect with `auth: { token: accessToken }`; the admin
panel connects with its cookie. Events: `offer:new`, `offer:expired`, `offer:withdrawn`, `trip:assigned`,
`trip:cancelled`, `trip:update` (driver); `booking:update`, `driver:location` (customer, after `booking:watch`);
`ops:booking`, `ops:driver` (admins with `operations.view`). Drivers may emit `driver:location { lat, lng }`.
Timers run in-process (one server); `recoverDispatch()` re-arms them on start. Customer and driver phone numbers
are not shared with each other (masked calling comes with the provider).

## Payments, commission & payouts (Phase 6)

`PAYMENT_PROVIDER=mock|razorpay` (+ `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`). Mock is for
development only and is refused when `NODE_ENV=production`.

Customer (`/api/v1/app/payments`): `POST /quote { service, bookingId, couponCode? }`, `POST /start` (creates the gateway
order), `POST /:id/confirm { providerPaymentId, signature }` (Razorpay: HMAC of `order_id|payment_id`), `GET /`.
Webhook: `POST /api/v1/public/webhooks/razorpay` (events `payment.captured`, `order.paid`, `payment.failed`).
Partners: `GET /api/v1/driver/earnings` or `/api/v1/partner/earnings`.

Admin: `/commission-rules`, `/payments` (+ `/:id/refund`), `/balances` (+ `/:userId`, `/:userId/adjust`),
`/payouts` (+ `/:id/paid { reference }`, `/:id/cancel`), `/coupons` (+ `/:id/redemptions`).

Ledger (`LedgerEntry`): `earning` (+ partner share), `cash_collected` (− cash the customer paid them), `payout`
(− money sent), `adjustment` (±, with a note). Balance = sum. Commission: the partner's own rule, else the service
default, else 20%. Amounts are whole rupees (₹).

## Medicine orders (Phase 7)

Customer (`/api/v1/app/medicine`): `POST /prescriptions` (multipart `file`) → `{ fileId }`, `POST /cart` (price preview),
`POST /orders { items:[{medicine,qty}], address, paymentMethod: cod|online, prescriptionFileId? }`, `GET /orders`,
`GET /orders/:id` (includes `deliveryOtp` while packing/ready/picked_up, and `rider` + `deliveryId` once a Lifeline
rider has it), `POST /orders/:id/quote { accept }`, `/cancel`, `/retry`.

Pharmacy (`/api/v1/partner/vendor`): `GET|POST /store { open }`, `GET /catalogue`, `PUT /catalogue/:code { price ≤ MRP,
stock, lowStockAt, inStock }`, `GET /orders`, `POST /orders/:id/accept { items? }` (edits: `unavailable`, `substitute`,
`price`, `qty`, or a new catalogue `medicine`), `/quote` (changes while packing), `/reject { reason }`, `/ready`,
`/delivered { otp, cashCollected? }`, `GET /orders/:id/prescription`.

Admin: `/bookings/medicine` (+ `/:id`, `/:id/cancel { reason }`, `/:id/retry`); prescriptions open via `/files/:id`
for staff with `bookings.view`.

Statuses: `searching → new (offered) → quote_sent ⇄ packing → ready → picked_up → delivered`, plus `cancelled`,
`no_vendor`. `picked_up` only happens when a Lifeline delivery rider carries the order (below).

## Medicine delivery riders (Phase 16)

Riders are a second Driver-app login: role `medicine_delivery`, its own collection `medicine_delivery_logins` (phone +
OTP, no password). A new number signing in to the Driver app gets `422 ROLE_REQUIRED` and retries
`/auth/otp/verify` with `role: driver | medicine_delivery`; a number that already has one of the two logins goes
straight in. Their profile and KYC use `/api/v1/partner` like every partner (documents: driving licence, Aadhaar, RC,
insurance, police clearance — role `medicine_delivery` in Admin → Document types), approved in the KYC queue.

When a pharmacy marks an order `ready`, a delivery (`medicine_deliveries`, `MedicineDelivery`: rider, pickup, drop,
offers and `times`) is created and offered to one rider at a time — the nearest approved, online, free rider within
`ops.deliveryRadiusKm` (20) of the pharmacy, for `ops.deliveryOfferSeconds` (45). Both are Admin → Settings →
Operations and take effect on the next offer. A rider is held to one offer or job
at a time. If nobody takes it the delivery is `no_rider` and the **pharmacy still delivers it itself**; a rider coming
online later is offered anything still waiting. Delivery statuses: `searching → offered → assigned → picked_up →
delivered`, plus `no_rider`, `cancelled` (the pharmacy delivered it itself, or the order was cancelled — the rider is
stood down and told with `delivery:cancelled`).

Rider (`/api/v1/delivery`, role `medicine_delivery` only): `GET /state` (`{ presence, offer, job }`), `POST /status
{ online }`, `POST /location { lat, lng }` (or the socket's `driver:location`), `POST /offers/:id/accept`,
`/offers/:id/decline { reason }`, `POST /jobs/:id/pickup`, `POST /jobs/:id/delivered { otp, cashCollected? }` (the
customer's existing 4-digit code), `GET /jobs`. Earnings at `/partner/earnings`.

Money: the rider earns the delivery fee less Lifeline's cut — a commission rule of its own, `medicine_delivery`, set in
Admin → Pricing & commission (0% by default, so riders keep the whole fee until an admin changes it; a per-rider
override works like any other partner's). The rate is stored on the delivery when the rider accepts, so changing it
mid-job never changes what that rider was promised. The earning is booked against the delivery's id (ledger role
`medicine_delivery`); the pharmacy's share on a rider-delivered order is items − commission. COD cash is recorded against the rider. An `online`
order is paid in the app after delivery, so the rider collects nothing.

Live tracking: customers (and the rider, and ops admins) join `delivery:watch <deliveryId>` and receive
`rider:location`. The pharmacy's order view shows the `rider` collecting it and `riderHasIt`; it can no longer mark an
order delivered once a rider has accepted it (`409 RIDER_ASSIGNED`).

## Nursing bookings (Phase 8)

Customer (`/api/v1/app/nursing`): `GET /caretakers?service=`, `POST /bookings { service, package, startAt, caretakerId?,
patient, notes?, address, paymentMethod: online|cash }`, `GET /bookings`, `GET /bookings/:id` (includes
`completionOtp` once confirmed), `/cancel`, `/retry`, `/rate { stars, text? }`.

Caretaker (`/api/v1/partner/caretaker`): `GET /state`, `POST /available { available }`, `PUT /availability { schedule?,
leaveDates?, services? }`, `GET /bookings`, `POST /bookings/:id/accept|decline|travel`, `/check-in { location? }`,
`/shift { taskId?, done?, notes? }`, `/complete { otp, cashCollected? }`.

Admin: `/bookings/nursing` (+ `/:id`, `/:id/cancel`, `/:id/retry`, `/:id/review { hidden, reason? }`; `?status=reviews`).

Statuses: `searching → requested → accepted → on_the_way → in_progress → completed`, plus `cancelled`, `no_caretaker`.

## Lab, doctor, blood, membership (Phase 9)

Customer (`/api/v1/app`): `GET /lab/slots?date=`, `POST /lab/price { items }`, `POST /lab/bookings`, `GET /lab/bookings[/:id]`,
`/lab/bookings/:id/cancel`, `GET /lab/bookings/:id/report-link` (10-minute signed link served at `/api/v1/public/files/:token`);
`GET /doctors/:code/slots?date=`, `POST /doctor/appointments { doctor, mode, date, time, patient, paymentMethod }`,
`GET /doctor/appointments[/:id]`, `/cancel`; `POST /blood/requests`, `GET /blood/requests[/:id]`, `/collected`, `/cancel`;
`GET /membership`, `POST /membership { plan, members, autoRenew }` (then pay with service `membership`), `PATCH /membership/auto-renew`.
Payments: services `lab`, `doctor`, `membership` (plus `ambulance`, `medicine`, `nursing`).

Admin: `/bookings/lab` (+ `/:id/assign { name, phone }`, `/collected`, `/processing`, `/report` multipart, `/cash`, `/cancel`),
`/bookings/doctor` (+ `/:id/close { outcome: completed|no_show, notes }`, `/cash`, `/cancel`), `/bookings/blood`
(+ `/:id/respond { decision, note, reserveHours }`, `/collected`, `/cancel`), `/memberships?status&expiring=days` (+ `/:id/cancel`).

## Notifications, support, reports, partner panels (Phase 10)

Everyone signed in (`/api/v1/me`): `GET /notifications`, `POST /notifications/read { ids? }`, `POST /devices { fcmToken, platform }`,
`POST /support/tickets { category, subject, message, booking? }`, `GET /support/tickets[/:id]`, `/reply`, `/rate`.
Push: `PUSH_PROVIDER=none|fcm` with `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`. Message texts: `config/notificationTemplates.js`
(admin edits override them).

Admin: `/notification-templates[/:key]`, `/campaigns` (+ `/preview`), `/support/tickets[/:id]` (+ `/reply`, PATCH),
`/reports/summary?from&to`, `/reports/export/:dataset?from&to` (CSV), `/bookings/lab/:id/send-to-lab`.
Partner panels (staff with a `scope`): `/panel/blood/requests…`, `/panel/blood/stock`, `/panel/lab/bookings…`.

## Tests (Phase 11)

```bash
npm test                                                      # unit tests, no database
TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm run test:api   # every end-to-end suite, p1–p16 (~8 min)
TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm run test:api -- p7 p8   # just some suites
```

The API run seeds a new database `ll_test_<timestamp>` on that **local** MongoDB (remote addresses are refused, so your
`.env` database is never touched), starts the API with `NODE_ENV=test` (rate limits off), and runs `tests/api/*.test.mjs`.
Old test databases can be deleted with `mongosh`.

## OTP & SMS

`SMS_PROVIDER=console` prints codes to the server log. `OTP_DEV_CODE` sets a fixed code for local testing; in
production it only works for numbers in `OTP_TEST_PHONES` (app-store reviewers). Set `SMS_PROVIDER=msg91` with
`MSG91_AUTH_KEY` + a DLT-approved `MSG91_OTP_TEMPLATE_ID` to send real SMS.

## Security notes

- Rate limits: API 120/min per IP; OTP sends 20 and checks 40 per 15 min per IP, plus a 30 s per-phone cooldown and 5 tries per code; admin sign-in 20 per 15 min per IP, and 5 wrong passwords lock the account for 15 minutes.
- Admin password changes, disabling and role changes sign the person out everywhere.
- Every admin change and sign-in is written to the audit log.
- Set `TRUST_PROXY` to the real number of proxies in front of the app.
- Production needs `JWT_ACCESS_SECRET`, `ENCRYPTION_KEY` (never change after launch) and `SEED_ADMIN_PASSWORD`. Serve the panel and API from the same site (e.g. `admin.` and `api.` on one domain) so the cookies work.
