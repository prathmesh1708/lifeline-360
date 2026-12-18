# Lifeline 360 — Frontend

The public Lifeline 360 website (Scope of Work §13): the landing page and every
public page, built with React 19, Vite, Tailwind CSS v4 and Motion.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build into dist/
npm run lint     # oxlint
npm run smoke    # renders every route and checks one <h1> per page
```

## Routes

| Path                        | Page                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| `/`                         | Landing page: hero, Ayushman (PM-JAY) hospital search, 7 more sections, app/partner call to action |
| `/about`                    | About Lifeline 360 and the seven apps and panels                                                   |
| `/ayushman-hospitals`       | Full PM-JAY hospital locator, scheme facts, journey and FAQs                                       |
| `/services`                 | All services                                                                                       |
| `/services/:slug`           | `ambulance`, `nursing-caretaker`, `medicine`, `laboratory`, `blood-bank`                           |
| `/membership`               | Membership plans and benefits                                                                      |
| `/partners`                 | Partner types, onboarding and registration form                                                    |
| `/contact`                  | Contact channels and form (`?topic=membership` preselects a topic)                                 |
| `/faqs`                     | Searchable FAQs                                                                                    |
| `/privacy-policy`, `/terms` | Legal pages (drafts, see below)                                                                    |

## Web apps: User (`/app`), Driver (`/driver`), Partner (`/partner`)

The three mobile apps also run in the browser, with the same screens, flows and
look. On phones they fill the screen; on tablets and desktops they show the same
phone layout in a centred column. Each loads only when its URL is opened.

The Driver and Partner apps each serve **two separate logins**, so each login has
its own path. The URL alone decides which panel opens and which stored session it
uses; bare `/driver` and `/partner` ask which login it is (and go straight through
when only one of the two is signed in on that browser).

| Path                  | App                                        | Signs in as          |
| --------------------- | ------------------------------------------ | -------------------- |
| `/app/*`              | User app (customers); `/user` also works    | `customer`           |
| `/driver`             | Asks which Driver login                     | —                    |
| `/driver/ambulance/*` | Driver app — ambulance drivers              | `driver`             |
| `/driver/rider/*`     | Driver app — medicine delivery riders       | `medicine_delivery`  |
| `/partner`            | Asks which Partner login                    | —                    |
| `/partner/pharmacy/*` | Partner app — medicine vendors              | `vendor`             |
| `/partner/nursing/*`  | Partner app — nurses / caretakers           | `caretaker`          |

Every screen has its own URL (e.g. `/app/medicine-store`,
`/app/doctor-profile?id=d13`). The browser back button moves back one screen.
Opening a link runs the app's splash (session check) first, then opens the
screen. Each app keeps its own session (`ll.user|driver|partner.session.v1` in
localStorage), so one browser can be signed in to all three. In the two-login
apps each login's own data is filed under its own prefix
(`driver/medicine_delivery/…`, `partner/caretaker/…`, see
`src/modules/app-kit/login-scope.ts`), so both logins can be signed in side by
side and a pasted link opens the login it names rather than whichever one signed
in last. In development the
seeded demo numbers `90000 00001`–`00004` sign in with the dev OTP from
`backend/.env`.

**How they're built.** The screens are the mobile apps' own source, ported
file for file (`src/modules/user-app`, `driver-app`, `partner-app`). They import
a small web kit, `src/modules/app-kit`, which provides the same components and
APIs as React Native:

- `rn/`: View, Text, Pressable, ScrollView, FlatList, Image, TextInput, Switch,
  Modal, Alert, Animated, PanResponder and the rest, rendered as DOM elements
  with React Native's layout rules (numbers are pixels, `flex: 1`, shadows,
  transforms).
- `navigation/`: stack and bottom-tab navigation with React Navigation's API
  (`navigate`, `goBack`, `reset`, focus events), on top of React Router.
- `native/`: web versions of the device features. AsyncStorage uses
  localStorage, the image picker uses the file chooser (the camera on phones),
  geolocation uses `navigator.geolocation`, keep-awake uses the Screen Wake
  Lock API, and Razorpay uses Checkout.js (same order and signature flow).
- `svg.tsx`, `safe-area.tsx`, `AppFrame.tsx` (phone column + alert dialogs),
  plus the Plus Jakarta Sans fonts.

The bottom tab bar in all three apps is the LumaBar
(`src/components/ui/futuristic-nav.tsx`): a glass pill with a glow behind
the active tab. Each app's `navigation/RootNavigator.tsx` passes it the tabs,
badges and brand colours. The web version uses it in place of the mobile
apps' flat tab bar.

The Driver dashboard (`/driver/ambulance`) has an enhanced web-only layout:
`driver-app/screens/home/HomeScreen.tsx` and `DashboardParts.tsx`. It uses the same
store data and actions as the mobile Home screen, and the sync script skips it.

The Caretaker Home (Today) and Earnings tabs (`/partner/nursing`) also have an enhanced
web-only layout: `partner-app/screens/caretaker/DashboardScreens.tsx`, with
`DashboardParts.tsx` and `dashboardTokens.ts`, wired in `navigation/RootNavigator.tsx`.
They use the same store data and actions as the mobile `CaretakerTodayScreen` and
`EarningsScreen`, which are still synced as usual (the vendor tabs keep
`EarningsScreen`). These files do not exist in the mobile app, so the sync script
never touches them: when the mobile Today or Earnings screen changes, port the
change into `DashboardScreens.tsx` by hand.

**Keeping them in sync with the mobile apps.** After a screen changes in a
mobile app, copy it over:

```bash
node scripts/port-native-app.mjs user-app screens/home.tsx   # one file
node scripts/port-native-app.mjs driver-app                  # whole app
```

The script rewrites imports for the web kit and converts images. The handful of
files with web-only edits (`api/config.ts`, `api/client.ts`, the upload helpers,
`navigation/RootNavigator.tsx`) are skipped. Port those by hand. Prettier
ignores the three app folders, so they stay line-for-line comparable with the
mobile sources.

**Browser limits.**

- Dispatch offers (Driver) and new-order or booking alerts (Partner) arrive only
  while the tab is open. Mobile browsers pause GPS and sockets when the phone
  locks or the tab is in the background, so drivers on duty should use the
  Android app.
- Alerts vibrate on Android browsers. Everywhere else they play a chime, once
  the person has tapped the page at least once.
- Location, the camera and wake lock need HTTPS in production (localhost is
  fine).
- Push notifications are not wired for the web yet. That needs FCM web setup
  and `platform: 'web'` in the backend's device registration.
- If the apps are served from a different domain than the API, add that origin
  to the backend's `CLIENT_URL`.

## Structure

Each product area is a module under `src/modules`. The public website is the
`landing-page` module, mounted at `/` by `src/routes/AppRoutes.jsx`; later
modules (e.g. an admin panel) mount beside it.

```text
src/
├── components/          shared building blocks (no page knowledge)
│   ├── brand/           Logo + LogoMark
│   ├── forms/           FloatingField, SelectField, SubmitButton, FormStatus, HoneypotField
│   ├── layout/          BackToTop
│   ├── motion/          Reveal, StaggerGroup, PageTransition, shared variants
│   ├── seo/             per-page <title> and meta tags
│   └── ui/              Button, Icon, Photo, Container, SectionHeading, Badge
├── config/              site.js (brand + contact details), env.js
├── hooks/               useFormSubmit, useScrolled, useLockBodyScroll
├── index.css            design tokens (the whole theme lives here)
├── modules/
│   └── landing-page/
│       ├── LandingRoutes.jsx   route table for the public site
│       ├── assets/images/      optimised WebP photography
│       ├── components/
│       │   ├── common/         PageHero, ServiceCard, JourneyTimeline, FaqAccordion, CtaBand…
│       │   ├── forms/          ContactForm, PartnerForm
│       │   ├── mockups/        app UI illustrations (status cards, live map, phone, membership card)
│       │   └── sections/       the landing page sections
│       ├── data/               all copy: services, FAQs, membership, partners, legal, navigation
│       ├── layout/             SiteHeader, ServicesMenu, MobileNav, SiteFooter, LandingLayout
│       ├── pages/              one file per route
│       ├── schemas.js          zod validation for the forms
│       └── services/           enquiryService (form submission)
└── routes/              AppRoutes, ScrollToTop
```

## Design system

All colours, fonts, shadows and animations are tokens in `src/index.css`
(`@theme`). Components use the token utilities (`bg-brand-600`, `text-ink-500`,
`shadow-card`…), never raw hex values.

- **brand** (medical blue): primary actions, links, focus
- **aqua** (clinical cyan): live states and secondary highlights
- **ink** (blue-tinted neutrals): text, borders, surfaces, dark bands
- **emergency** (red): reserved for ambulance and blood requests only
- **Fonts**: Manrope (headings) and Figtree (body), loaded from Google Fonts in
  `index.html`. Devanagari falls back per glyph, ready for Hindi.

Motion respects `prefers-reduced-motion` globally (`MotionConfig` in `App.jsx`
plus a CSS kill switch in `index.css`).

## Content and placeholders

- **All copy** lives in `src/modules/landing-page/data/` and is drawn from the
  Scope of Work. Change a service there and the cards, menu, service page and
  journeys update together.
- **Placeholders to replace before launch** (all in `src/config/site.js`):
  phone `+91 98765 43210`, `care@lifeline360.in`, `partners@lifeline360.in`,
  office address. Social links go in `siteConfig.socials`.
- **Membership prices** are not set: plans show "Price announced at launch".
  Fill `price` in `data/membership.js` and the cards render it.
- **App store badges** say "Coming soon"; swap in the official badges and links
  once the apps are published (`components/common/StoreBadges.jsx`).
- **Legal pages** are drafts written from the Scope of Work and are marked as
  such on screen. They must be reviewed by the client's legal counsel.
- **App mockups** use sample names and figures (e.g. "Aarav Sharma", ETA 7 min)
  purely as illustration.
- **Ayushman (PM-JAY) hospitals are sample listings** (`data/hospitals.js`):
  names, numbers and bed counts are invented, every card says "Sample listing",
  and sample phone numbers are never dialable. Load the official list of
  PM-JAY empanelled hospitals, set `isSampleDirectory = false`, and the labels
  disappear and numbers become tap-to-call. Each record needs
  `name, state, city, area, coords [lat, lng], phone, beds, specialities,
emergency24x7, bloodBank`; new cities go in `cities` with their centre.

## Forms (contact, partner registration, ambulance and blood requests)

The backend has no enquiry endpoints yet, so the forms validate fully but run in
**preview mode**: nothing is sent, and the form says so on screen. To go live,
set `VITE_ENQUIRY_API_URL` (see `.env.example`). The forms then `POST` JSON to
`${VITE_ENQUIRY_API_URL}/contact`, `/partner`, `/ambulance` and `/blood` (the
last two come from the hospital locator and include `hospitalId` and
`hospitalName`). The endpoint should reply `{ message }`, or `{ message, fieldErrors }` with a 4xx
status, and field errors show under the matching inputs.

## Photography

Free-to-use photos from [Pexels](https://www.pexels.com/license/) (no attribution
required), cropped and converted to WebP. Sources, for the record:

| File                | Pexels photo                                                                           |
| ------------------- | -------------------------------------------------------------------------------------- |
| hero-doctor-patient | [18870282](https://www.pexels.com/photo/18870282/) (cropped to remove a clinic poster) |
| ambulance-pune      | [7527770](https://www.pexels.com/photo/7527770/)                                       |
| caretaker-home      | [7551654](https://www.pexels.com/photo/7551654/)                                       |
| nurse-home-visit    | [7345465](https://www.pexels.com/photo/7345465/)                                       |
| medicine-strips     | [3873150](https://www.pexels.com/photo/3873150/)                                       |
| medicine-tablets    | [28300481](https://www.pexels.com/photo/28300481/)                                     |
| lab-sample          | [6627693](https://www.pexels.com/photo/6627693/)                                       |
| lab-technician      | [6285380](https://www.pexels.com/photo/6285380/)                                       |
| blood-donor         | [12820063](https://www.pexels.com/photo/12820063/)                                     |
| blood-bag           | [4680222](https://www.pexels.com/photo/4680222/)                                       |
| family-generations  | [18394079](https://www.pexels.com/photo/18394079/)                                     |
| senior-couple       | [19811308](https://www.pexels.com/photo/19811308/)                                     |
| doctor-lab-delhi    | [5738735](https://www.pexels.com/photo/5738735/)                                       |
| doctors-xray        | [8770713](https://www.pexels.com/photo/8770713/)                                       |
| support-agent       | [7709255](https://www.pexels.com/photo/7709255/)                                       |
| partners-phone      | [5327867](https://www.pexels.com/photo/5327867/)                                       |
| doctor-consultation | [14558560](https://www.pexels.com/photo/14558560/)                                     |
| hospital-entrance   | [263402](https://www.pexels.com/photo/263402/)                                         |
| hospital-help-desk  | [4269274](https://www.pexels.com/photo/4269274/)                                       |
