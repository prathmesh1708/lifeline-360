# Lifeline 360 — launch checklist

Everything in the code is ready for a production server. These are the steps
that need accounts, keys or decisions, in order. Nothing here has been done yet.

## 1. Accounts and keys

| What | Where it goes | Notes |
| --- | --- | --- |
| SMS provider (MSG91 or Twilio) | `SMS_PROVIDER`, `MSG91_*` / `TWILIO_*` | Needs DLT-registered OTP template for India. |
| Razorpay live keys | `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Webhook URL: `https://<api-domain>/api/v1/public/webhooks/razorpay`. |
| Firebase project (push) | `PUSH_PROVIDER=fcm`, `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | **Done** for project `lifeline360-ea91d`: server keys in `backend/.env`, web config in `frontend/.env`, `google-services.json` and the messaging SDK in all three apps. iOS and device testing remain: [docs/FIREBASE.md](FIREBASE.md). |
| Email (SMTP or Resend) | `MAIL_PROVIDER`, `SMTP_*` or `RESEND_API_KEY`, `MAIL_TO` | For website enquiries and admin password resets. |
| Sentry (optional) | `SENTRY_DSN` | Error reports; request bodies are never sent. |
| Long random secrets | `JWT_ACCESS_SECRET`, `ENCRYPTION_KEY` (32+ characters each) | Generate with `openssl rand -hex 32`. **Keep `ENCRYPTION_KEY` forever** — changing it makes stored bank numbers and 2FA secrets unreadable. |

The server **refuses to start** with `NODE_ENV=production` while any of these
are still development values (console SMS, mock payments, default secrets,
`OTP_DEV_CODE` without `OTP_TEST_PHONES`, or a local database).

## 2. Database (MongoDB Atlas)

- Use a production cluster (M10 or larger) in Mumbai (`ap-south-1`).
- Turn on Atlas **continuous backups**; also run `npm run backup` from a trusted machine weekly (keeps 14).
- Allow only the API server's IP address in Atlas network access.
- Run `npm run seed` once against the production URI (creates roles, settings, catalogue). Then sign in to the admin panel and **change the Super Admin password and turn on 2FA**.

## 3. API server

- Host on something that keeps a process running (a VPS, Render, Railway, Fly.io) — **not** Vercel or other serverless platforms: live dispatch, sockets and offer timers need a long-running process.
- **Run exactly one instance** for now. Offer countdowns and live-update rooms live in that process; running two would need Redis first (not built yet).
- Deploy with the Dockerfile in `backend/` (or `npm ci --omit=dev && npm start`) with Node 22.
- Put it behind HTTPS (the host's TLS, or nginx/Caddy). Set `TRUST_PROXY=1` when there is one proxy in front.
- Health checks: liveness `GET /api/health`, readiness `GET /api/health/ready` (503 when the database is down or the server is stopping).
- `CLIENT_URL` = the website/admin domain(s), comma-separated.
- Time zone: slots and schedules use India time (`APP_TIMEZONE`, default `Asia/Kolkata`) even if the server's clock is UTC — leave it unless you expand abroad.
- Uptime monitor (UptimeRobot, Better Stack) on `/api/health/ready`.

## 4. Website and admin panel

- `cd frontend && npm ci && npm run build`, serve `dist/` from the same domain as the API's `/api` path (or set `VITE_API_URL` to the API's full URL and add the site to `CLIENT_URL`).
- Admin panel is at `/admin` on the website domain.

## 5. Phone apps

- In each app, copy `.env.example` to `.env.production` and set `API_URL` to `https://<api-domain>/api/v1`. A release bundle layers that file over `.env` on its own; nothing in `src/` needs editing. Leave `API_URL` empty in `.env` so day-to-day builds keep reaching the local backend.
- Add the Razorpay live key in the User app checkout settings. Push is wired on Android (`google-services.json` + `@react-native-firebase/messaging` in all three apps); iOS still needs `GoogleService-Info.plist`, an APNs key and `pod install` — see [docs/FIREBASE.md](FIREBASE.md).
- Build signed release bundles (`./gradlew bundleRelease`) with the release keystores, test on real phones, then upload to Play Console.

## 6. Before switching on

- `npm test` and `npm run test:api` pass (CI runs them on every push: `.github/workflows/ci.yml`).
- Set real membership plan prices (Admin → Membership → Plans), commission rates (Admin → Pricing), and contact details (Admin → Web settings → Contact & address).
- Replace the draft legal pages (Admin → Web settings and Admin → App settings) with the lawyer-approved versions.
- Run `npm run seed` in `backend/` once, so the built-in app banners, help questions and app terms become editable. Add the store links (Admin → Web settings → App & login links) when the apps are published.
- Create staff logins with the right roles; give partner labs and blood banks their own logins.
