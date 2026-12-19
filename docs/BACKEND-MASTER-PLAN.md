# Lifeline 360 — Backend + Master Admin Panel: Master Plan

**Goal:** one backend that drives everything — the website (`frontend/`), the
User app, the Driver app and the Partner app (vendor + caretaker) — and one
**Master Admin panel** from which every piece of content, catalogue, price,
rule, user and partner is managed. No app or page should ship hard-coded
business data after its phase is done.

---

## 0. What exists today (analysis)

| Part | State | Where the data lives now |
|---|---|---|
| `backend/` | Starter Express 4 (ESM) + Mongoose. Email/password register/login, `protect` / `protectAdmin` / `authorize` middleware, `User` model with roles `admin`/`user`, seed script, Zod, Helmet, CORS, rate limits, mailer. `README.md` is stale (talks about contact/career forms that are not in `src/`). | MongoDB (only `User`) |
| `frontend/` | Vite + React 19 marketing site, one module `modules/landing-page/`. Forms (contact, partner, ambulance, blood) call `submitEnquiry()` which is in preview mode until `VITE_ENQUIRY_API_URL` is set. | `modules/landing-page/data/*.js` (services, hospitals, partners, membership, faqs, legal, navigation, platform) |
| `user-app/` | RN 0.87. Ambulance, doctor, medicine, lab, nursing, blood, membership, bookings, profile, checkout. | `src/data/catalog.ts` (doctors, specialties, medicines, medCategories, labItems, labSlots, nursingServices, caretakers, ambulanceTypes, hospitals, bloodBanks, membershipPlans/benefits) + `store/AppStore.tsx` |
| `driver-app/` | RN. Phone+OTP, KYC (DL, RC, insurance, PUC, first-aid, police), vehicle, online toggle, incoming request, trip stages, earnings (80% driver share hard-coded), payouts, SOS, masked call. | `src/data/sampleData.ts` + `store/DriverStore.tsx` |
| `partner-app/` | RN. Roles `vendor` / `caretaker`. Vendor: catalogue, categories, orders (`new → quote_sent → packing → ready → completed / rejected`), Rx quote, rider handover OTP. Caretaker: bookings (`requested → accepted → on_the_way → in_progress → completed / declined`), tasks, weekly schedule, services/rates, check-in, completion OTP. Ledger, notifications, settings. | `src/data/seed.ts` + `store/types.ts` |
| `docs/` | Driver and Partner plans already say: *KYC approval → Master Admin KYC queue*, *commission rules → Master Admin*, *fleet management → Master Admin*, and future **Blood Bank**, **Laboratory** and **Master Admin** web panels. |

The TypeScript types in `partner-app/src/store/types.ts`, `driver-app/src/data/sampleData.ts` and `user-app/src/data/catalog.ts` are the **contract** for the Mongoose models below. Match their field names so the apps switch from mock data to API with minimal change.

---

## 0.1 Scope of Work vs codebase — gap analysis

Legend: ✅ UI built (mock data) · ⚠️ partly built · ❌ not built. **Every ✅ still needs its backend API** — no app talks to a server yet.

### Deliverables (SOW §2, §17)

| Deliverable | Status |
|---|---|
| User app (Android/iOS) | ✅ UI, mock data |
| Driver / Ambulance app | ✅ UI, mock data, release APK |
| Medicine Vendor + Caretaker app | ✅ UI, mock data |
| Website | ✅ all SOW pages exist; forms in preview mode |
| **Blood Bank web panel** | ❌ not started |
| **Laboratory web panel** | ❌ not started |
| **Master Admin web panel** | ❌ not started |
| **Backend & APIs** | ❌ only a starter (email login + users) |
| Payment, Maps/GPS, Call masking, Push, SMS/OTP, Cloud storage, Email, Video | ❌ no integration in any app or backend (no SDKs installed) |
| Multi-language | ⚠️ text wrapper (`T.tsx`) and language choice exist in User/Partner apps; **Driver app has none**; no Hindi translation files; nothing server-managed |
| Notification system | ⚠️ in-app lists only (mock); no push, SMS or email |
| Deployment & production setup | ❌ |

### Feature-level gaps in the apps

| SOW item | Gap | Fixed in |
|---|---|---|
| §3 Notification preferences | Only a placeholder in User app; no per-channel toggles | Phase 10 |
| §3 Language selection during onboarding | Present in User app; missing in Driver app onboarding | Phase 2 |
| §3 Doctor consultation — video call | Video-call screen is UI-only; needs a video SDK (Agora / 100ms / Twilio Video) | Phase 9 |
| §4 Vendor — delivery handover | **Decided 2026-12-15: Lifeline's own delivery riders**, a second Driver-app login with its own collection; the pharmacy's own rider stays as the fallback when no rider is free. See `docs/superpowers/specs/2026-12-15-medicine-delivery-rider-design.md` | Phase 16 |
| §5 Caretaker ratings & reviews | Shown, but no way for the user to submit a review | Phase 8 |
| §6 Driver navigation / live GPS | Opens Google Maps link only; no background location service, no live map | Phase 5 |
| §7 Blood Bank panel (all features) | Not built; User app shows blood banks from static data | Phase 9B |
| §8 Lab panel (all features) — tests, pricing, packages, collection scheduling, report upload | Not built; User app lab booking is static | Phase 9A |
| §9 Membership — online payment, expiry notifications, renewal | UI only, no payment, no expiry job | Phases 6, 9 |
| §11 Calling for medicine, nursing, lab, blood bank | Masked-call UI exists in User/Driver/Partner; **no calling for lab and blood bank**; no provider | Phase 5 (service), 9 (lab/blood) |
| §12 Admin: offers/promotions | Coupons barely appear in the User app (1 file); no apply-coupon flow at checkout | Phase 6 |
| §12 Admin: complaints/support | No "raise a complaint" flow in User app | Phase 10 |
| §13 Website — Partner/Vendor registration | Form exists but only collects a lead; decide whether the website also accepts KYC uploads or sends partners to the app | Phase 2 |
| §14 Notifications: OTP, report available, membership expiry, promotional | None exist | Phases 1, 9, 10 |
| §15 Email notifications | Mailer exists in backend (console/SMTP/Resend) — needs templates only | Phase 10 |

### Things the SOW expects but does not spell out (add them)

- **Lab and Blood Bank are partners like vendors:** they need their own login, KYC, profile, service area — handled by a shared `Partner` model + panel role, not by the Master Admin.
- **Doctors:** "Doctor Panel" is excluded, so **doctors, their slots and fees are managed by the Master Admin**, and the video link is generated by the backend.
- **Refunds and cancellations** policy (ambulance cancel fee, order cancel, lab reschedule).
- **Invoices/receipts** (GST) for payments and memberships.
- **Data privacy:** consent, account deletion (Play Store requirement), report access control.

### Third-party services and what we need from you

Each one sits behind an adapter in `backend/src/services/` with a `console`/mock provider for development (same pattern as the existing mailer), so the code works before keys arrive.

| Service | Suggested provider | Needed from you |
|---|---|---|
| OTP / SMS | MSG91 (India, DLT) | Account, auth key, **DLT entity ID + approved templates**, sender ID |
| Push notifications | Firebase Cloud Messaging | Firebase project, `google-services.json`, `GoogleService-Info.plist`, service-account JSON, APNs key (iOS) |
| Maps / GPS | Google Maps Platform | API key with Maps SDK (Android/iOS), Places, Geocoding, Distance Matrix, Directions; billing enabled |
| Payment gateway | Razorpay | Key ID + secret, webhook secret; RazorpayX for payouts (optional) |
| Call masking | Exotel (or Knowlarity) | Account SID, API key/token, ExoPhone (virtual number), KYC done with provider |
| Cloud storage | AWS S3 or Cloudflare R2 | Bucket, access key, secret, region/endpoint |
| Email | Resend or SMTP (already supported) | API key / SMTP creds, sending domain DNS (SPF/DKIM) |
| Video consultation (if required) | Agora / 100ms | App ID + certificate |
| Hosting | VPS / Render / Railway + MongoDB Atlas + Redis (Upstash) | Accounts or access |
| App stores | Google Play + Apple Developer | Developer accounts |

### Decisions needed

1. Languages: **Hindi + English** (SOW) — add Marathi?
2. Delivery of medicine orders: vendor's own rider or third-party courier?
3. Is video consultation in scope now ("if required")?
4. Lab and Blood Bank panels: inside the same web app at `/lab` and `/blood-bank` (assumed) or separate sites?

---

## 1. Architecture decisions

| Decision | Choice | Why |
|---|---|---|
| Backend shape | Keep the existing **layered** layout (`config / models / controllers / routes / services / middleware / validation / utils / scripts`) and group by domain inside each layer with file prefixes. | It is what the repo already uses; no rewrite. |
| API prefix | `/api/v1/...`, grouped by audience: `/auth`, `/public` (website, no login), `/app` (User app), `/driver`, `/partner`, `/admin`. | Each client sees only its routes; admin routes are guarded in one place. |
| Admin panel | New module **`frontend/src/modules/admin-panel/`**, mounted at `/admin`, lazy-loaded. Same Vite app, same UI kit (`components/ui`, `components/forms`), same module pattern as `landing-page/`. | Follows the current folder structure; one deploy. (Can be split into its own app later if needed.) |
| Auth | Phone + OTP for app users, drivers, partners. Email + password (+ optional TOTP 2FA) for admin staff. JWT **access token (15 min) + refresh token (30 d, rotated, stored hashed)**. Apps: tokens in Keychain/Keystore; admin: httpOnly cookie. | Matches the apps' OTP screens; refresh tokens make logout/ban instant. |
| Admin permissions | **RBAC**: `AdminRole` documents hold a list of permission keys (`kyc.approve`, `catalog.medicine.write`, …). `super_admin` has all. | Lets you create "KYC reviewer", "Support", "Content editor" without code. |
| Dynamic config | `Setting` (key/value, typed, grouped), `Content` (CMS blocks/pages), `Banner`, `FeatureFlag`, `AppVersion`. All apps call `GET /public/bootstrap` on start. | "Everything managed from admin" — apps read config, never hard-code. |
| Realtime | Socket.IO (rooms per booking / driver / partner) + FCM push. | Incoming requests, live tracking, order alerts. |
| Files | S3-compatible storage (AWS S3 / Cloudflare R2) via pre-signed upload URLs. Local `public/uploads` in dev only. | KYC docs, prescriptions, images. |
| Payments | Razorpay (orders, webhooks, refunds) + wallet ledger. | India market, UPI. |
| Jobs | BullMQ + Redis (OTP expiry, request timeouts, reassignment, payouts, reminders). | Timers must survive restarts. |
| Masked calling | Exotel / Knowlarity adapter behind `services/call.service.js`. | Already in both app designs. |
| SMS / OTP | MSG91 / Twilio adapter; `console` provider in dev (same pattern as the mailer). | |
| Maps | Google Maps (geocoding, distance matrix); MongoDB `2dsphere` indexes for nearest driver/vendor/caretaker. | |
| i18n | Translatable fields stored as `{ en, hi, mr }`; languages managed in admin. | SOW asks for multi-language. |
| Audit | Every admin write logged to `AuditLog` (who, what, before/after). | Healthcare + money. |

### 1.1 Backend folder structure (extends what exists)

```text
backend/src/
  config/        env.js, db.js, mailer.js, redis.js, storage.js, socket.js, payments.js
  models/
    auth/        User.js, AdminUser.js, AdminRole.js, Otp.js, RefreshToken.js, Device.js
    catalog/     ServiceCategory.js, Doctor.js, Specialty.js, Medicine.js, MedicineCategory.js,
                 LabTest.js, LabSlot.js, NursingService.js, AmbulanceType.js, Hospital.js, BloodBank.js
    partners/    Driver.js, Vehicle.js, Vendor.js, Caretaker.js, KycDocument.js, KycDocType.js
    bookings/    AmbulanceBooking.js, MedicineOrder.js, LabBooking.js, NursingBooking.js,
                 DoctorAppointment.js, BloodRequest.js
    finance/     Payment.js, Wallet.js, LedgerEntry.js, Payout.js, CommissionRule.js, Coupon.js
    membership/  MembershipPlan.js, Membership.js
    content/     Setting.js, Content.js, Banner.js, Faq.js, LegalPage.js, Enquiry.js,
                 Notification.js, NotificationTemplate.js, AppVersion.js, Language.js, Zone.js
    system/      AuditLog.js, SupportTicket.js, Review.js
  controllers/   <audience>/<domain>.controller.js   e.g. admin/kyc.controller.js, driver/trip.controller.js
  routes/        index.js → v1/{auth,public,app,driver,partner,admin}/*.routes.js
  services/      otp, sms, mail, storage, payment, call, push, socket, geo, pricing,
                 dispatch (matching), ledger, audit, settings (cached)
  middleware/    authMiddleware (protect, requireRole, requirePermission), validate, upload,
                 rateLimiter, errorHandler, notFound, honeypot, audit
  validation/    <domain>Schemas.js (Zod)
  jobs/          queues.js, workers/*.js
  sockets/       index.js, tracking.socket.js, dispatch.socket.js
  utils/         ApiError, html, pagination, ids (LL-A-12345 style), money
  scripts/       seed.js, seed/*.js (imports today's mock data from the apps & site)
```

### 1.2 Admin panel folder structure (mirrors `landing-page/`)

```text
frontend/src/modules/admin-panel/
  index.js
  AdminRoutes.jsx            /admin/* routes, guarded by <RequirePermission>
  layout/                    AdminLayout.jsx, Sidebar.jsx, Topbar.jsx
  services/                  apiClient.js (axios + refresh), one file per domain (kycService.js …)
  hooks/                     useAuth.js, useTable.js (pagination/filter/sort), usePermission.js
  components/
    common/                  DataTable, Filters, StatusBadge, ConfirmDialog, Drawer, ImageUpload,
                             RichTextEditor, TranslatableField, StatCard, Chart
    forms/                   reused from components/forms + admin-specific fields
  pages/
    auth/                    LoginPage, TwoFactorPage, ForgotPasswordPage
    dashboard/               DashboardPage
    <one folder per sidebar section below>
```

---

## 2. Admin panel sections (sidebar)

Derived from the screens and types already in the codebase.

| # | Section | Manages | Feeds |
|---|---|---|---|
| 1 | **Dashboard** | Live KPIs: active emergencies, online drivers, orders today, revenue, pending KYC, SLA breaches; map of live ambulances | — |
| 2 | **Live Operations** | Live ambulance dispatch board, manual assign/reassign, live tracking, SOS alerts | Driver, User |
| 3 | **Users (Customers)** | List, profile, family members, addresses, emergency contacts, bookings, wallet, block/unblock | User app |
| 4 | **Drivers & Fleet** | Drivers, vehicles, ambulance equipment, online status, trips, earnings, suspend | Driver app |
| 5 | **Partners — Medicine Vendors** | Stores, licences, hours, delivery radius, catalogue overrides, orders, ratings | Partner app |
| 6 | **Partners — Nurses / Caretakers** | Profiles, skills, languages, schedules, services & rates, bookings, reviews | Partner app, User app |
| 7 | **KYC Queue** | One queue for drivers, vendors, caretakers, labs, blood banks and hospitals: view docs, approve / reject with reason, expiry tracking; **KYC document types are configurable per role**, including the customer's Ayushman card, reviewed in its own tab | Driver, Partner, Hospital, User |
| 8 | **Bookings & Orders** | Tabs: Ambulance · Medicine · Lab · Nursing · Doctor · Blood · Hospital. Status timeline, cancel, refund, reassign | All |
| 9 | **Catalogue** | Service categories (the 6 services on the site/app), doctors & specialties, medicines & categories, lab tests & packages & slots, nursing services & packages, ambulance types & fares | User app, Website, Partner |
| 10 | **Hospitals & Blood Banks** | Hospitals (Ayushman empanelled, map coords, beds; registered ones run their own panel), blood banks, stock by group/component | Website, User app |
| 11 | **Membership** | Plans (monthly/annual, price, benefits, family size), members, renewals, card design text | Website, User app |
| 12 | **Pricing & Commission** | Fare rules per ambulance type/zone, delivery fees, commission % per service/partner (replaces hard-coded `DRIVER_SHARE = 0.8`), taxes, surge | All |
| 13 | **Payments & Payouts** | Transactions, refunds, partner ledgers, payout batches, settlements | Driver, Partner |
| 14 | **Coupons & Offers** | Coupons, banners/offers per app and screen | User app, Website |
| 15 | **Web settings** (was Website CMS) | Every block in `landing-page/data/*`: hero, services copy, how-it-works journeys, partners, FAQs, legal pages (privacy, terms), navigation, footer, SEO meta, contact info | Website |
| 16 | **App settings** (was App Content) | Home banners, onboarding slides, in-app FAQs, legal, help text for each app | All apps |
| 17 | **Enquiries & Leads** | Website contact / partner / ambulance / blood form submissions, status, assignee | Website |
| 18 | **Notifications** | Templates (push/SMS/email) with variables, broadcast campaigns, history | All |
| 19 | **Support & Reviews** | Tickets, complaints, ratings moderation | All |
| 20 | **Zones & Service Areas** | Cities, serviceable pincodes/polygons, which services are live where | All |
| 21 | **Reports** | Revenue, service-wise volume, partner performance, response times; CSV export | — |
| 22 | **Settings** | General (brand, support phone, emergency number), app versions & force-update, feature flags (turn a service on/off per app), languages & translations, integrations (SMS, payment, maps, call masking keys — masked), order-accept timeouts (`orderAcceptMinutes`), request countdown seconds | All |
| 23 | **Admin Staff & Roles** | Admin users, roles, permissions, 2FA, sessions | Admin |
| 24 | **Audit Log** | Every admin action, filterable | Admin |

Later panels (own login, same backend, role-scoped): **Laboratory panel**, **Blood Bank panel**, **Hospital panel** — see Phase 10.

---

## 3. Phases

Each phase ends with: API done + admin screens done + the matching app/website
screens switched from mock data to the API + seed data + Postman/REST collection + tests.

### Phase 1 — Foundation & Authentication (start here)

> **Status (28 Nov 2026):** ✅ complete — backend, admin panel, and phone + OTP sign-in in the User, Driver and Partner apps (`src/api/` in each app; backend address in `src/api/config.ts`). Tokens are in AsyncStorage for now; move to Keychain/Keystore before release. Driver/Partner KYC and onboarding still live on the phone until Phase 4.

**Backend**
1. Clean up: rewrite `backend/README.md`, add `.env.example`, versioned router `/api/v1`, response helpers, pagination util, request-id logging, central `env.js` entries for everything new.
2. Models: `User` (phone-first: `phone`, `name`, `email`, `gender`, `dob`, `bloodGroup`, `status`, `roles: ['customer'|'driver'|'vendor'|'caretaker']`), `AdminUser`, `AdminRole`, `Otp` (hashed code, TTL index, attempts), `RefreshToken` (hashed, device, rotation family), `Device` (FCM token, platform, app).
3. Endpoints:
   - `POST /auth/otp/send` · `POST /auth/otp/verify` (returns access + refresh, `isNewUser`) — with `app` = `user|driver|partner`
   - `POST /auth/refresh` · `POST /auth/logout` · `POST /auth/logout-all`
   - `GET/PATCH /auth/me` · `POST /auth/devices` (register FCM token)
   - `POST /admin/auth/login` · `POST /admin/auth/2fa/verify` · `POST /admin/auth/forgot` · `POST /admin/auth/reset` · `GET /admin/auth/me`
4. Middleware: `protect` (access token), `requireRole('driver')`, `requirePermission('kyc.approve')`, OTP rate limits per phone + IP, lockout after N failed OTPs.
5. `sms.service.js` with `console` / `msg91` / `twilio` providers (same pattern as mail).
6. Seed: super-admin + default roles (Super Admin, Operations, KYC Reviewer, Support, Content Editor, Finance).
7. `AuditLog` + `audit` middleware (needed from day one for admin writes).

**Admin panel**
- `/admin/login`, 2FA, forgot password, `AdminLayout` + sidebar driven by permissions, empty dashboard, **Admin Staff & Roles** section (CRUD admins, roles, permission matrix), profile & change password, audit log list.

**Apps**
- Replace mock OTP in the three apps' auth screens with the real endpoints; secure token storage; axios client with auto-refresh (shared `api` folder in each app's `src/`).

**Done when:** a driver, a vendor, a caretaker and a customer can log in by OTP on device; an admin logs in to `/admin` and can create a "KYC Reviewer" who sees only allowed menus.

### Phase 2 — Dynamic Config, CMS & Master Data

> **Status (28 Nov 2026):** ✅ backend + admin panel + website done. Settings (registry in `backend/src/config/settingsRegistry.js`), zones, banners (images stored in MongoDB), FAQs, legal pages, website enquiries. The website reads contact details, FAQs, legal pages and service on/off from the API. Not yet: the mobile apps reading `/public/bootstrap` (force update, maintenance, banners, FAQs) — do this with Phase 3 when the apps start using the API for catalogue data. Settings are cached in server memory (fine for one server; Redis later).

- `Setting`, `FeatureFlag`, `AppVersion`, `Language`, `Zone`, `Content`, `Banner`, `Faq`, `LegalPage`, `Enquiry`.
- `GET /public/bootstrap?app=user|driver|partner|web` → settings, flags, versions, languages, banners, support numbers (cached in Redis, invalidated on admin save).
- `GET /public/pages/:slug`, `/public/faqs`, `/public/legal/:slug`, `POST /public/enquiries/:kind` (contact, partner, ambulance, blood — matches `enquiryService.js`).
- Admin: **Web settings**, **App settings**, **Enquiries**, **Zones**, **Settings** (general, flags, versions, languages, integrations).
- Website: move `landing-page/data/*.js` to API calls with the current files as fallback; set `VITE_ENQUIRY_API_URL`.
- Seed script imports the current website data files so nothing is retyped.

### Phase 3 — Catalogue & Directory

> **Status (28 Nov 2026):** ✅ done. 12 catalogue lists defined once in `backend/src/config/catalogRegistry.js` (models in `models/catalog/`), admin screens Catalogue / Hospitals & blood banks / Membership built from `admin-panel/components/catalog/catalogConfig.jsx`. User app loads `/public/catalog` + `/public/bootstrap?app=user` at launch (`src/api/catalog.ts`), caches it, falls back to built-in data, hides switched-off services on Home. Website: Ayushman finder, membership plans/benefits and the sample/draft notices come from the API. Still to do: Driver/Partner apps reading bootstrap (versions, maintenance, timers) and a force-update / maintenance screen in all three apps; real per-doctor time slots (Phase 9).

- Models: `ServiceCategory`, `Specialty`, `Doctor`, `MedicineCategory`, `Medicine`, `LabTest` (`kind: package|test`), `LabSlot`, `NursingService` (+packages), `AmbulanceType`, `Hospital` (2dsphere, Ayushman flag), `BloodBank`, `MembershipPlan`.
- Public read APIs with filters/search/pagination; admin CRUD with image upload, translations, enable/disable, sort order.
- Admin: **Catalogue**, **Hospitals & Blood Banks**, **Membership plans**.
- User app: `data/catalog.ts` replaced by API; website hospitals/services/membership read from API.
- Seed from `user-app/src/data/catalog.ts` and `frontend/.../data/hospitals.js`.

### Phase 4 — Partner Onboarding & KYC

> **Status (28 Nov 2026):** ✅ done. One `Partner` profile per person per role (`models/partners/`), admin-editable document types, KYC files stored privately in MongoDB (never public), bank account encrypted (only last 4 digits leave the server). Admin: KYC queue (review each document, approve / send back), Drivers & fleet, Medicine vendors, Nurses & caretakers (suspend / reinstate), Document types. Driver and Partner apps upload photos with `react-native-image-picker` (**apps need a rebuild**) and show the server's status; the old auto-approve demo is gone. Not yet: push notification on approval (apps re-check every 30 s on the status screen), document-expiry reminders (expired documents are flagged as soon as the date passes), bank-account editing screens in the apps.

- Models: `Driver`, `Vehicle`, `Vendor`, `Caretaker` (fields from `DriverProfile`, `VendorProfile`, `CaretakerProfile`), `KycDocType` (configurable per role: DL, RC, insurance, PUC, first-aid, police, drug licence, GSTIN, council reg…), `KycDocument`.
- Storage service + pre-signed uploads; document expiry job + reminders.
- Driver/partner APIs: profile, vehicle, documents, status (`missing → pending → approved/rejected`), bank account.
- Admin: **KYC Queue** (approve/reject with reason, push to applicant), **Drivers & Fleet**, **Vendors**, **Caretakers**, **Users**.
- Driver & Partner apps: KYC flow, pending/approved screens driven by real status.

### Phase 5 — Ambulance Dispatch (realtime core)

> **Status (28 Nov 2026):** ✅ done (localhost). `services/dispatch.service.js` offers each request to the nearest online, approved, free driver of the right type within `ops.maxDispatchRadiusKm`, one at a time for `ops.ambulanceRequestSeconds`; decline / timeout / going offline passes it on; accept is atomic; `no_driver` + retry; admin assign / cancel; offers resume after a server restart. Live updates over Socket.IO at `/api/socket.io` (apps: access token; admin: cookie; trip rooms only for the customer, driver and ops admins). Admin: Live operations board + Bookings (ambulance). Driver app: online/offline, real GPS (`@react-native-community/geolocation`), live offers, accept/decline, stages, trip history. User app: real booking with GPS pickup, server fares, searching/no-driver/retry, live tracking + ETA, cancel. **Both apps need a rebuild.** Not yet: masked calling (provider), push notifications when the app is closed (FCM, Phase 10), real map tiles (needs a Google Maps key), Redis-backed timers for more than one server, payments (Phase 6 — trip fare is recorded, UPI button still a placeholder).

- `AmbulanceBooking` with stages matching `TripStage` in `DriverStore.tsx`.
- Socket.IO + Redis adapter; driver online/offline + location stream (3–5 s) with geo index.
- `dispatch.service.js`: nearest online drivers by type → FCM high-priority + socket → first accept wins (atomic update) → timeout & re-dispatch via BullMQ; decline reasons.
- Fare from `pricing.service.js` (admin fare rules), masked calling, SOS.
- Admin: **Live Operations** board + map, manual assign, **Pricing** (ambulance fares), SOS alerts.
- User app: book & live track. Driver app: incoming request, trip stages, history.

### Phase 6 — Payments, Wallet, Commission & Payouts

> **Status (28 Nov 2026):** ✅ done for ambulance trips. `PAYMENT_PROVIDER=mock` (default, refused in production) or `razorpay` (Orders API, checkout signature, signed webhook at `/api/v1/public/webhooks/razorpay`, refunds). Commission rules per service + per-partner overrides (`CommissionRule`); every completed job writes the partner's share (and any cash they collected) to `LedgerEntry`; balance = sum of entries. Admin: Pricing & commission, Payments & payouts (customer payments + refunds, partner balances + ledger + adjustments, payouts marked paid with UTR), Offers & coupons. Driver app: earnings, ledger, bank account, payouts from the server. User app: pay after the trip with coupon, Razorpay checkout (`react-native-razorpay`, rebuild needed) or a labelled test confirmation. Not yet: automatic bank transfers (RazorpayX), GST invoices/receipts, wallet top-ups for customers, membership purchase (Phase 9). Amounts are whole rupees.

- Razorpay orders + webhook verification, refunds; `Wallet`, `LedgerEntry` (matches partner `LedgerEntry.kind`), `CommissionRule`, `Payout`, `Coupon`.
- Settlement job computes partner/driver earnings from admin commission rules (removes hard-coded 80%).
- Admin: **Payments & Payouts**, **Pricing & Commission**, **Coupons & Offers**.
- Driver & Partner apps: earnings, transactions, payouts. User app: checkout, payment status.

### Phase 7 — Medicine Orders (vendor)

> **Status (28 Nov 2026):** ✅ done (localhost). `services/medicine.service.js` offers each order to ONE open, approved pharmacy at a time (most items in stock, then nearest; pincode/city when there is no GPS; within `medicine.maxRadiusKm` and the shop's own radius) for `ops.orderAcceptMinutes`; reject / timeout / closing the shop passes it on; `no_vendor` + retry; timers resume after a restart. Rx items need a prescription photo (private file, visible only to the customer, the pharmacy the order is offered to or with, and admins). The pharmacy can drop items, suggest substitutes, lower prices or quantities, or add catalogue medicines; any change (and every Rx order) becomes a quote the customer approves. Delivery: the pharmacy delivers and enters the customer's 4-digit delivery code (no Lifeline riders yet). Commission is on medicines only; the delivery fee stays with the pharmacy. COD is recorded as a cash payment; online is paid in the app after delivery. Settings: `medicine.deliveryFee`, `medicine.freeDeliveryAbove`, `medicine.minOrder`, `medicine.maxRadiusKm`. Admin: Bookings → Medicine (detail, prescription, offers, cancel, retry), dashboard count. Partner app: orders, quotes, packing, delivery code, catalogue price/stock and open/closed all on the server (orders refresh every 8 s). User app: real order with GPS, prescription photo upload (`react-native-image-picker`, **rebuild needed**), live status, approve/decline changes, delivery code, pay online after delivery. Not yet: Lifeline delivery riders (decision pending), masked calls, push notifications (Phase 10), pharmacy shop GPS from the Partner app (pincode/city matching until then), per-pharmacy custom products outside the master catalogue.

- `MedicineOrder` with `OrderStatus` from partner types; Rx upload + quote round-trip; routing to nearest open vendor with stock; accept window (`orderAcceptMinutes` from settings) → auto-reassign; rider + handover OTP; vendor catalogue/stock (`Medicine` overrides per vendor).
- Admin: Medicine orders tab, vendor catalogue overrides, reassignment.
- Wire User app medicine + checkout; Partner app vendor module.

### Phase 8 — Nursing / Caretaker Bookings

> **Status (30 Nov 2026):** ✅ done (localhost). `services/nursing.service.js` offers each booking to ONE caretaker at a time for `ops.caretakerRespondMinutes` — the customer's chosen caretaker first (if free), then the nearest — limited to caretakers who are approved, switched on, offer that service, have the start time open in their weekly schedule, are not on leave and are not already booked for those hours; decline / timeout / switching off passes it on; `no_caretaker` + retry; timers resume after a restart. Shift: on the way → check-in checked against the address (`nursing.checkInRadiusM`, default 300 m; unverifiable check-ins are flagged for the admin) → care tasks and notes the family sees live → 4-digit completion code from the family's app → caretaker earning in the ledger (cash collected recorded too). Ratings once per booking; admins can hide a review (it then stops counting). Admin: Bookings → Nursing (detail, tasks, check-in distance, money split, review moderation, cancel, retry), dashboard count. Partner app: requests, accept/decline, travel, real-GPS check-in (`@react-native-community/geolocation`, **rebuild needed**), tasks, notes, completion code, Available switch, weekly schedule, leave and services all on the server. User app: real caretaker list with ratings, booking with GPS, live status, completion code, tasks, pay online after the shift or cash, rating. Not yet: caretaker-set rates (the price comes from the catalogue package; the app's rate screen is display-only), partner earnings screen for caretakers/pharmacies from the server ledger, multi-day shift check-ins per day, push notifications (Phase 10), masked calls.

- `NursingBooking` with `BookingStatus`, tasks, weekly schedule, services & rates, matching by skill/language/availability/distance, geofenced check-in, completion OTP to family, reviews.
- Admin: Nursing bookings tab, caretaker schedules, review moderation.
- Wire User app nursing + Partner app caretaker module.

### Phase 9 — Lab, Doctor Consultation, Blood Requests, Membership

> **Status (30 Nov 2026):** ✅ done (localhost). **Lab:** home-collection slots with a per-slot daily limit (`lab.slotCapacity`), member discount, ops team assigns the agent → sample collected → processing → report upload (private file; the app opens it through a 10-minute signed link), cash or online. **Doctor:** real slots from each doctor's consulting days/hours/slot length (Catalogue → Doctors; the seed fills defaults for existing doctors), one live booking per slot (database-enforced, race-safe), member discount, private video room (`doctor.videoBaseUrl`, Jitsi by default) shown 15 min before once paid, cancel up to `doctor.cancelBeforeMinutes`, admin closes as completed/no-show with notes for the patient. **Blood:** request to a chosen bank; ops accepts for the bank (reserves units from its stock; cancelling returns them) or declines; requester marks collected. **Membership:** buy/renew a priced plan (prices are blank in the catalogue until launch, so the app shows “Price announced at launch”), pay → active, renewals extend the same member ID, family members, auto-renew switch; discounts in Settings → Membership. Admin: Bookings → Lab / Doctor / Blood tabs, Membership → Members (renewals due, cancel), dashboard counts. User app: lab (real slots, member price, live status, report, pay), doctor (real slots, member price, video room, notes, pay, cancel), blood (real request + live status), membership (real prices, buy/renew, card synced). Fixed on the way: admin catalogue showed blood-bank stock as empty (saving could wipe it). Not yet: lab and blood-bank partner panels (SOW gap — ops team handles them meanwhile), doctor accounts/e-prescriptions, membership auto-renew charging (needs saved cards / UPI autopay), website blood & ambulance forms still create Enquiries (turning them into full requests needs website sign-in — decision pending).

- `LabBooking` (slots, home collection, report upload), `DoctorAppointment` (slots, video link), `BloodRequest` (to blood banks by group/component), `Membership` purchase, card, renewals, family members, benefits applied at checkout.
- Admin: remaining booking tabs, members list, renewals.
- Wire remaining User app screens and the website ambulance/blood forms into real requests.

**9A — Laboratory web panel** (`frontend/src/modules/lab-panel/`, route `/lab`, partner role `lab`): registration + KYC, lab profile, test/category management, test pricing, packages, home sample collection, collection scheduling & slot capacity, booking status, report upload (PDF to storage, user notified "report ready"), digital report history, user details, payments/transactions, notifications, masked calling to user.

**9B — Blood Bank web panel** (`frontend/src/modules/blood-bank-panel/`, route `/blood-bank`, partner role `blood_bank`): registration + KYC, profile, location/service area, blood group × component stock (units), availability status, request inbox with accept/reject, requester details, masked calling, request history, notifications. User flow: select bank → group → check availability → raise request → bank response → confirmation.

Both panels reuse the admin-panel layout, table and form components; the Master Admin sees and manages all labs and blood banks.

### Phase 10 — Notifications, Support, Reports, Extra Panels

> **Status (30 Nov 2026):** ✅ done (localhost). **Notifications:** every booking status change, new partner offers, approvals, payouts, payments and membership events go to the person's in-app inbox (`/api/v1/me/notifications`), live over the socket, and as push when `PUSH_PROVIDER=fcm` (Firebase service-account keys; off by default). Each event notifies once (dedupe key). Admin → Notifications: edit or switch off any of the 35 messages, broadcasts to customers / drivers / pharmacies / caretakers / partners (city filter for partners), daily membership-expiry reminders. **Support:** tickets from all apps (`/api/v1/me/support/tickets`), admin conversation desk with urgent flag, resolve/close, customer rating; staff replies reach the inbox. **Reports:** Admin → Reports (money collected, commission, payouts, refunds, bookings per service, daily chart) and CSV downloads of payments, ledger, payouts, customers and each booking type (spreadsheet-safe). **Partner panels:** staff logins scoped to one lab or blood bank (new roles “Laboratory staff”, “Blood bank staff”; Labs added to the catalogue). Bank staff answer their own requests and update stock; lab staff process samples HQ sends them and upload reports. They land on their panel and can reach nothing else. User app: server inbox (badge, tap to open), support requests with conversation; Partner app: server inbox and a message-support form. Not yet: Driver app inbox screen, FCM client setup in the apps (needs your Firebase project), SMS/WhatsApp notification channel, scheduled (future) broadcasts.

- `NotificationTemplate` + event triggers everywhere, broadcast campaigns; `SupportTicket`; `Review`.
- Reports & CSV exports; dashboard KPIs finalised.
- Role-scoped web panels reusing the admin-panel module: **Laboratory panel**, **Blood Bank panel**, (optional) **Hospital panel**.

### Phase 12 — Ayushman hospitals & the Hospital panel

> **Status (10 Dec 2026):** ✅ done (localhost). **The card first:** a customer photographs their Ayushman Bharat (PM-JAY) card in the User app; what is asked for is not hard-coded but the document types with role **Customer** in Admin → KYC queue → Document types, so staff can add an ID proof without a deploy. Admin → KYC queue → **Ayushman cards** is the review queue: the card image, the number, approve or reject with a reason the customer reads. A verified card is the gate: without one, no hospital can be asked for admission (`ayushman.requireVerifiedCard` in Settings → Services can relax it). **Hospital panel** (`frontend/src/modules/hospital-panel/`, route `/hospital`, partner role `hospital`, login app `hospital`): OTP sign-in, registration (hospital details, PM-JAY empanelment code, map location, specialities), KYC upload, submit; once an admin approves, the hospital gets a **Hospital catalogue listing** — the same directory the website's Ayushman finder and the User app read — and a dashboard with incoming admission requests, a "taking requests" switch and self-declared bed counts (free / ICU / total, like a blood bank's stock). It answers a request with a date, department and who to ask for, then marks the patient admitted and discharged. **User app:** the home grid's doctor tile is replaced by **Hospitals**; the list shows empanelled hospitals with distance, free beds and specialities, the card's state at the top, and a hospital page that leads either to "Request admission" (registered hospitals) or a call button (directory rows staff typed in). **Admin:** Hospitals under People (registrations + directory), Bookings → Hospital, a `hospital_staff` scoped role, `hospitals.*` permissions, a hospital CSV dataset. Free of charge — PM-JAY treatment is paid by the scheme, so no payment is attached. Not built: a real PM-JAY API check (none is open to private integrators, so verification is an admin reading the card — `services/ayushman.service.js` is the one seam to plug one in), e-claims or package pricing.

- **Storage:** a hospital's beds are one typed sub-document on its listing — `Hospital.beds { total, available, icu, updatedAt }` — written by the panel and read by patients, with no second copy on the Partner (same rule as a blood bank's stock). The schema enforces `min: 0`, validation rejects more free beds than the hospital has and more free ICU beds than free beds, and a `pre('save')` hook stamps `updatedAt` so no caller can save a count without saying when it was declared. Run `npm run migrate:beds -- --apply` once on a database seeded before 10 Dec 2026.
- `CustomerDocument` + `services/ayushman.service.js`; `KycDocType` roles widened to include `customer`.
- `hospital` login collection (`hospital_logins`), partner role, `services/hospital.service.js` (approval publishes the listing), `HospitalRequest`.
- Tests: `tests/api/p15-hospital-ayushman.test.mjs` covers card upload → reject → re-upload → verify, hospital registration → KYC → approval → listing, beds, the unverified-card gate, accept → admitted → discharged, decline, cancel, pause and suspension.

### Phase 11 — Hardening & Launch

> **Status (30 Nov 2026):** ✅ everything that doesn't need a hosting account is done; the deploy itself waits for your accounts — step-by-step in **docs/LAUNCH-CHECKLIST.md**. **Tests:** `npm test` (unit) and `npm run test:api` (8 end-to-end suites, ~400 checks, local MongoDB only), run by GitHub Actions on every push (`.github/workflows/ci.yml`, also builds the website). **Security:** request-body operator stripping, plain-string queries, production refuses to start with unsafe settings, plus everything from earlier phases (Helmet, CORS allow-list, rate limits, CSRF header, httpOnly cookies, token reuse detection, 2FA, encrypted bank numbers, private files, signed links, audit log, CSV escaping). **Operations:** readiness check `/api/health/ready`, graceful shutdown on SIGTERM, optional Sentry (`SENTRY_DSN`, no request bodies sent), `npm run backup` (mongodump, keeps 14), `backend/Dockerfile` (Node 22, non-root, health check) and `docker-compose.yml` (API + MongoDB), `PRODUCTION_API_URL` in each app's `src/api/config.ts` for release builds. Not built: Redis (run one API instance until then), S3/R2 file storage (files live in MongoDB, fine at launch scale).

- Tests (Vitest/Jest + Supertest) for auth, dispatch, payments; load test dispatch & sockets.
- Security: Helmet/CSP, rate limits per route, input sanitising, PII encryption for sensitive fields, backups, log retention, secret management, OWASP checklist.
- Deploy: API on a VPS/Render/Railway (not Vercel — sockets & workers need a long-running process), MongoDB Atlas, Redis, S3/R2, CI pipeline, staging + production, monitoring (Sentry, uptime).
- Release builds of all three apps pointing at production.

---

## 4. Order of work and rough estimate

| Phase | Depends on | Estimate (1 dev) |
|---|---|---|
| 1 Auth & foundation | — | 1–1.5 weeks |
| 2 Config & CMS | 1 | 1.5 weeks |
| 3 Catalogue | 2 | 1.5 weeks |
| 4 KYC & onboarding | 1, 3 | 1.5 weeks |
| 5 Ambulance dispatch | 4 | 2 weeks |
| 6 Payments & payouts | 5 | 1.5 weeks |
| 7 Medicine orders | 4, 6 | 1.5 weeks |
| 8 Nursing bookings | 4, 6 | 1.5 weeks |
| 9 Lab, doctor, blood, membership + Lab panel + Blood Bank panel | 3, 4, 6 | 3.5 weeks |
| 10 Notifications, reports, panels | all | 1.5 weeks |
| 11 Hardening & launch | all | 1 week |

---

## 5. Conventions

- Response: `{ success: true, data, meta? }` / `{ success: false, message, code, fieldErrors? }` (the existing website forms already expect `fieldErrors`).
- Human IDs as the apps show them: `LL-A-12345` (ambulance), `LL-M-` (medicine), `LL-L-` (lab), `LL-N-` (nursing), `LL-D-` (doctor), `LL-B-` (blood), `LL-DRV-` (driver).
- Money in paise (integers). Times in UTC, shown in IST.
- Soft-delete (`deletedAt`) for catalogue and partners; never hard-delete bookings or ledger rows.
- Every admin list: server-side pagination, search, filter, sort, CSV export.
- Every admin write: Zod validation + permission check + audit log.

## 6. Decisions to confirm

1. SMS/OTP provider (MSG91 vs Twilio) and DLT templates.
2. Payment gateway (Razorpay assumed).
3. Call-masking provider (Exotel assumed).
4. Hosting for the API (needs a long-running server for sockets).
5. Admin panel inside `frontend/` at `/admin` (assumed) vs a separate `admin-panel/` app.
6. Languages at launch (English, Hindi, Marathi assumed).
