# Firebase — push notifications

Project: **lifeline360-ea91d** (project number `642447105662`).
Used for Cloud Messaging only. No Firebase Auth, Firestore or Storage: logins,
data and files all stay on our own API.

Notifications are never only a push. `notify.service.js` writes every one to the
in-app inbox first, then pushes to whatever devices are registered. A phone that
refuses permission, or a build without Firebase, still sees everything in the app.

## Where each credential lives

| Credential | File | Committed? |
| --- | --- | --- |
| Service account (server → FCM HTTP v1) | `backend/.env`: `PUSH_PROVIDER=fcm`, `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | No — `.env` is git-ignored. Copy the same values into the hosting provider's environment variables. |
| Web app config + Web Push certificate | `frontend/.env`: `VITE_FIREBASE_*`, `VITE_FIREBASE_VAPID_KEY`, read through `frontend/src/config/env.js` | No — but these are **public** values; they ship in the browser bundle. |
| Android app config | `google-services.json` in `user-app/android/app/`, `driver-app/android/app/`, `partner-app/android/app/` | Yes — one file holds all three Android clients. |
| iOS app config | `GoogleService-Info.plist` — **not downloaded yet** | — |

## How it is wired

**Server** — `backend/src/services/pushProvider.js` calls FCM HTTP v1 directly and
signs the Google OAuth assertion itself, so there is no Firebase Admin SDK.
`Device` rows (`backend/src/models/auth/Device.js`) hold one FCM token each, with
`platform` of `android`, `ios` or `web`.

**Phone apps** — `@react-native-firebase/app` + `/messaging` (27.2.0) in all three
apps, with the Google Services Gradle plugin applied in `android/build.gradle` and
`android/app/build.gradle`, and `POST_NOTIFICATIONS` in each manifest.
`src/api/push.ts` is the whole client side:

- `initPush()` asks for permission (runtime on Android 13+, the system prompt on
  iOS), registers the token with `POST /me/devices`, and re-registers when FCM
  rotates it. Each store calls it while signed in: `AppStore.tsx`,
  `DriverStore.tsx`, `PartnerStore.tsx` (the partner app also pulls the inbox
  when a push lands with the app open).
- Signing out sends the token to `POST /auth/logout`, which deletes the `Device`
  row, so a shared phone stops getting the previous person's notifications.

**Web apps** (`/app`, `/driver`, `/partner`) — the same `api/push.ts` is ported by
`frontend/scripts/port-native-app.mjs`, which maps
`@react-native-firebase/messaging` onto `frontend/src/modules/app-kit/native/messaging.ts`,
a shim over the Firebase JS SDK. `frontend/public/firebase-messaging-sw.js` shows
notifications while the tab is closed. The Firebase SDK is loaded by dynamic
import, so browsers that never grant permission never download it.

> **The browser is never prompted on its own.** `requestPermission()` in the shim
> only reports what the browser already decided, so signing in cannot trigger an
> unasked-for permission prompt on the live site. Web push starts working for
> anyone who grants permission; to ask them, wire the shim's
> `askWebPushPermission()` to a visible control ("Turn on notifications"). That is
> a product decision, so nothing calls it yet.

## Package names

The Firebase project has three Android clients: `com.lifeline360.app`,
`com.lifeline360.driver`, `com.lifeline360.partner`. The driver and partner apps
already matched. The user app built as `com.lifeline360.user`, which the Gradle
plugin rejects ("No matching client found"), so it now **publishes as
`com.lifeline360.app`** — `applicationId` in `user-app/android/app/build.gradle`
and `PRODUCT_BUNDLE_IDENTIFIER` in `user-app/ios/Lifeline360.xcodeproj`. Its
Kotlin package (`namespace`) is still `com.lifeline360.user`; only the published
id changed, and nothing has shipped to a store under either name.

To go the other way instead, add an Android app for `com.lifeline360.user` in the
Firebase console, replace the three `google-services.json` files, and put both ids
back. Either way, check the Maps key restrictions in Google Cloud Console →
Credentials, which are tied to a package name + SHA-1.

## Still to do

1. **iOS**: download `GoogleService-Info.plist` into each app's Xcode project,
   upload an APNs auth key (Project settings → Cloud Messaging), and run
   `pod install` (`cd user-app/ios && bundle exec pod install`) so the Firebase
   pods are added. Until then iOS builds have no Firebase config — `initPush()`
   swallows that and the inbox carries on.
2. **Test on real devices**: Android 13+ shows the permission prompt on first
   sign-in; check a notification arrives with the app closed, and that
   `Admin → Engagement → Notifications` broadcasts reach phones.
3. **Notification icon and channel** (Android, cosmetic): without a custom
   small icon FCM uses the app icon, which Android may render as a white square.
   Add `ic_notification` drawables and a default-channel `meta-data` entry when
   the launch icons are finalised.
4. **Deep links**: pushes carry `key`, `service`, `refType` and `refId` in their
   data. Tapping one currently just opens the app; routing to the booking it is
   about needs a handler on `getInitialNotification` / `onNotificationOpenedApp`.

## Housekeeping

- Two service-account private keys exist for
  `firebase-adminsdk-fbsvc@lifeline360-ea91d.iam.gserviceaccount.com`. Only the
  one in `backend/.env` is used — delete the other (Google Cloud Console → IAM →
  Service accounts → Keys). Rotate any key whose file has been shared around.
- Restrict the web API key by HTTP referrer and the Android key by package name +
  SHA-1 (Google Cloud Console → APIs & Services → Credentials).
- Keep the SDK version in `frontend/public/firebase-messaging-sw.js` in step with
  `firebase` in `frontend/package.json`.
