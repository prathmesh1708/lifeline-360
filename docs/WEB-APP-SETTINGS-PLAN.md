# Web settings & App settings: implementation plan

> **Status: built on 19 Dec 2026.** How to use it: [WEB-APP-SETTINGS-GUIDE.md](WEB-APP-SETTINGS-GUIDE.md).
> Not done: Lottie animation files. Testing them needs a phone app build, so only GIF and animated
> WebP are supported for now.
> Goal: every photo, poster, icon, animation, text, address and link on the website and in the
> apps is changed from the admin panel, without a developer.

The admin panel gets two modules:

- **Web settings**: everything on the public website.
- **App settings**: everything in the User app, the Driver app (ambulance driver and medicine
  rider) and the Partner app (pharmacy and nurse/caretaker), on phones and at `/app`, `/driver`
  and `/partner`.

They **replace** today's "Website CMS" and "App content" pages and take over the matching groups in
System → Settings, so each thing has one place to edit it.

---

## 1. What is true today

Checked in the code, and against the local API (which returned 0 banners for all four clients).

### Already in the admin panel

| Thing | Where | Keep |
| --- | --- | --- |
| Settings with types, defaults, validation, audit log and an auto-drawn form | [settingsRegistry.js](../backend/src/config/settingsRegistry.js), [settings.service.js](../backend/src/services/settings.service.js), [SettingsPage.jsx](../frontend/src/modules/admin-panel/pages/settings/SettingsPage.jsx) | Yes, this is the base for both modules |
| Banners with image, schedule, order, link | [Banner.js](../backend/src/models/content/Banner.js), [BannerManager.jsx](../frontend/src/modules/admin-panel/components/content/BannerManager.jsx) | Extend |
| Image upload (PNG, JPG, WebP, 2 MB, stored in MongoDB) | [media.controller.js](../backend/src/controllers/admin/media.controller.js) | Extend |
| One start-up call per client | `GET /public/bootstrap?app=` in [public.controller.js](../backend/src/controllers/public/public.controller.js) | Extend |
| FAQs and legal pages for the website | Website CMS | Move into Web settings |

### Controls that exist but do nothing

| In the admin panel | What really happens |
| --- | --- |
| Banners for the **User app** | Only the web copy at `/app` shows them. The phone app never reads them: its two banners are written in [user-app home.tsx](../user-app/src/screens/home.tsx) |
| Banners for the **website**, **Driver** and **Partner** apps | No screen shows them anywhere |
| FAQs for the User, Driver and Partner apps | No app loads them. Each app has its own list in code |
| App versions, "must update", maintenance mode, store links | No app reads them |
| Driver helpline number | The Driver app never loads settings. `1800-360-911` is typed into its screens |
| Medicine photos in Catalogue | Saved, but no app shows them |
| Banner link to "Ayushman" | Tapping does nothing: the app's link table has no entry for it |

### Written in code, with no admin control

- **Website:** 21 photo places (19 files), the logo, favicon and every heading, paragraph, button,
  menu and footer link. Store badges always say "Coming soon". The brand name setting does not reach
  the logo or the page titles.
- **User app:** 13 photo places: splash logo, 3 onboarding slides, 2 home banners, 4 service tiles,
  and the lab, nursing and membership headers.
- **Driver and Partner apps:** the logo, drawn illustrations, splash and login text, and support
  contacts. The partner WhatsApp number `918045670911` and `partners@lifeline360.in` are in code.
- **User app → Help:** "Email" opens a box reading "support@lifeline360.in (placeholder)".

### Faults to fix on the way

1. **The cut-off "View plans" button in the screenshot.** The banner is a fixed 158 px high with
   122 px inside it. A two-line title, two lines of text and the button need 128 px, and the
   three-line title in the screenshot needs 154 px. The phone app has the same fault (114 px
   available, 121 px needed).
2. **Every driver, rider and nurse sees a stranger as their own profile photo.** `driver-imran.jpg`
   and `ct-sunita.jpg` are hardcoded in both profile screens.
3. **Uploaded images count against the API limit** of 120 requests a minute per network
   ([rateLimiter.js](../backend/src/middleware/rateLimiter.js)). With every photo coming from the
   admin panel, an office or mobile network sharing one address would start losing pictures.
4. **Settings are cached in each server's memory with no expiry.** With more than one server copy,
   which is how the root `vercel.json` would run the API, some copies keep serving old content after
   a save.

---

## 2. The two modules

### Web settings (`/admin/web-settings`)

| Section | What the admin changes |
| --- | --- |
| **Brand & logo** | Name, tagline, description, logo for light and dark backgrounds, browser-tab icon |
| **Contact & address** | Phone, email, partner email, WhatsApp, office address, map link, emergency number, social links |
| **App & login links** | Play Store and App Store links for the three apps (empty = "Coming soon"). Log-in links for patients, pharmacies, nurses, ambulance drivers, medicine riders, labs, blood banks and hospitals |
| **Home page** | Hero photo, heading, text and buttons. For each section below it: heading, text, photo, icons, on/off and order |
| **Service pages** | Ambulance, Nursing, Medicine, Laboratory, Blood bank, Ayushman hospitals and Membership: both photos, icon, title, summary, steps, features |
| **Other pages** | About, Services, Partners, Contact, Membership: photos, headings, text, lists |
| **Banners** | Website banners, with a place to show them: home top strip, home middle, services page |
| **Menu & footer** | Header menu, footer columns and links |
| **Animations** | Entrance style (fade, slide, zoom, none), the hero's floating cards and rotating ring on/off, hero animation file |
| **FAQs** · **Legal pages** | As today, moved here |
| **Search & sharing** | Title and description for each page |
| **Website notices** | The two switches and "accept website forms" now in Settings |

### App settings (`/admin/app-settings`)

The admin first picks an app, then a login, so a medicine rider's poster never reaches an ambulance
driver:

`User app` · `Driver app → Ambulance driver | Medicine rider` · `Partner app → Pharmacy | Nurse & caretaker`

| Section | User | Ambulance driver | Medicine rider | Pharmacy | Nurse |
| --- | :-: | :-: | :-: | :-: | :-: |
| **Logo & splash screen**: logo, name, tagline, colour | ✓ | app-wide | app-wide | app-wide | app-wide |
| **Welcome slides**: photo, title, text, add, remove, reorder | ✓ | – | – | – | – |
| **Login & role choice**: photo or illustration, heading, text | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Home posters & banners** | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Service tiles & icons**: photo, icon, title, subtitle, order | ✓ | – | – | – | – |
| **Screen banners**: lab, nursing, membership, medicine, ambulance, blood | ✓ | – | – | – | – |
| **Empty-screen pictures**: "no orders", "no trips" | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Support & links**: phone, WhatsApp, email, hours | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Help questions** · **Terms & privacy** | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Version & maintenance**: latest and minimum version, message, store links | ✓ | app-wide | app-wide | app-wide | app-wide |

Home posters are new for drivers and partners, whose home screens have no banner space today. The
poster sits below the online/offline switch and any active job, so it never pushes live work down.

**Catalogue keeps its own photos.** Doctors and medicines stay in Catalogue. This plan makes the
apps show the medicine photos already uploaded there.

---

## 3. How it works

### Storage: extend the settings registry

`settingsRegistry.js` already gives each field a type, default, validation, audit entry and a form
drawn automatically. Both modules use it, so there is no new collection and no second system.

- New file `backend/src/config/contentRegistry.js` holds the web and app groups in the same format.
- Each group gains `module: 'system' | 'web' | 'apps'`, an optional `login`, and the permission it
  needs.
- New field types: `image`, `animation`, `icon`, `color`, `link`, `list`.

```js
{
  key: 'user.home.tiles', label: 'Service tiles', type: 'list', fixed: true, public: true, apps: ['user'],
  item: { photo: 'image', icon: 'icon', title: 'text', subtitle: 'text' },
  default: [
    { id: 'medicine', photo: 'builtin:user/svc-meds.jpg', title: 'Order medicines', subtitle: 'Upload prescription' },
    // hospital, lab, nursing…
  ],
}
```

`fixed: true` means the admin can restyle and reorder the items but not add one, because each tile
opens a screen that has to exist. On/off stays with the existing "Services on / off" switches.

### An image value is one of three things

| Value | Meaning |
| --- | --- |
| `builtin:user/svc-meds.jpg` | The photo that ships with the app. This is the default, so nothing changes on day one |
| `/api/v1/public/media/<id>` | Uploaded in the admin panel |
| `https://…` | A picture hosted elsewhere |

The admin panel lives in the same project as these photos, so it shows the real current picture in
every slot. **"Use original"** puts the default back.

### Reaching the website and apps

1. `GET /public/bootstrap?app=` already returns public settings, so the new fields travel with it.
2. Each client saves the last copy on the device and draws from it at once.
3. It refreshes on open, on return to the foreground, and every 30 seconds while a screen is in use,
   as the User app does now.
4. If the server can't be reached or a picture fails to load, the built-in one shows. No screen goes
   blank.
5. On a visitor's first website visit, the hero photo shows its loading shimmer until the settings
   arrive (at most 0.8 s), so a replaced photo doesn't flash the old one.

### Banners

New fields on the existing model: `style` (full poster, or photo with text), `accent` (the coloured
words), `ctaLabel`, `background`, `logins` (empty = all) and a checked list of `placement` values.
"When tapped" also gains "Open a screen" for the Driver and Partner apps.

The editor shows a **live preview at phone size**. The card grows with its text, so a button can't be
cut off again. The two current home banners become real, editable banners through `npm run seed`.

### Uploads

- **Photos are shrunk in the browser before upload** (long side 1600 px, WebP), so admins can pick a
  picture straight from a phone.
- **Media library**: choose an earlier upload instead of uploading again. A picture in use can't be
  deleted.
- **Icons**: pick from the built-in set or upload a transparent PNG/WebP. SVG stays blocked because
  it can carry scripts.
- **Animations**: GIF and animated WebP everywhere; Lottie files on the website (see decision 2).
- Picture requests leave the API limit and get a long CDN cache. Settings caches expire after
  15 seconds.

### Safety

Text is always shown as plain text, never HTML. Links accept only `https:`, `tel:`, `mailto:` and
pages inside the site. Lottie files are checked for structure, may not load outside files, and play
in the player build that cannot run scripts.

### Permissions

`content.view` and `content.write` open both modules, so the Content Editor role works as it is.
Version and maintenance controls keep needing `settings.write`, because they can lock people out of
an app.

---

## 4. Build order

Each phase ends with something usable and is checked before the next starts.

### Phase 0: clean start
- Commit the pricing and role-choice work now in the tree (31 changed files, plus a new folder). Two
  of them are the User app home screens that Phase 1 edits.

### Phase 1: banners that work (fixes the screenshot)
- **Backend:** new banner fields and validation, media listing and safe delete, picture requests out
  of the API limit, 15-second cache expiry, the two current banners seeded.
- **Admin:** banner editor with placement, login, button text, colours and phone preview; photo
  shrinking; media library picker.
- **User app, phone and web:** one shared carousel that reads the banners, grows with its text and
  opens Ayushman.
- **Done when:** editing the family banner's photo, text and button in the admin panel changes it at
  `/app` within 30 seconds, and nothing is cut off at 320, 375 and 430 px wide.

### Phase 2: the two modules
- **Backend:** `contentRegistry.js`, the new field types, filtering by module and permission.
- **Admin:** `WebSettingsPage` and `AppSettingsPage` with the sections above; editors for image, icon,
  animation, link, colour and list. Old addresses `/admin/website` and `/admin/app-content` redirect.
  System → Settings keeps only business rules (services, operations, medicine, lab, languages…).
- **Done when:** every section opens, shows the picture and text in use now, saves, and "Use original"
  works.

### Phase 3: User app
- Splash, welcome slides, login, service tiles, quick icons, screen banners, empty screens, support
  contacts, help questions, terms and privacy, medicine photos from Catalogue.
- `112` follows the emergency number setting.
- Every change goes into both `user-app/` and `frontend/src/modules/user-app/`.

### Phase 4: Driver and Partner apps
- One small settings loader per app (they have none today).
- Splash, login, role-choice screens, home posters per login, support contacts, help questions, terms.
- Profile photos: the person's own approved photo, or their initials.
- **Done when:** a poster for medicine riders shows on `/driver/rider` and not on `/driver/ambulance`,
  and the same holds for `/partner/pharmacy` and `/partner/nursing`.

### Phase 5: website
- Photos, text, logo, menu, footer, store badges, login links, banners, page titles and animation
  controls, one page at a time, starting with Home.
- Adds the missing medicine rider and hospital log-in links to the footer.

### Phase 6: version control and animation files
- "Update available", "must update" and maintenance screens in all three apps.
- Animation files in every animation slot.
- Guide for admins, and updates to `BACKEND-MASTER-PLAN.md` and `LAUNCH-CHECKLIST.md`.

### Testing
- New API suite `p19-content.test.mjs`, added to `ORDER` in `run-api-tests.mjs`: each field type
  accepts good values and refuses bad ones (script links, SVG, wrong login, unknown built-in photo);
  a content editor can save content but not maintenance mode; each client receives only its own
  fields; a saved change appears in bootstrap.
- A unit test that every `builtin:` photo named in the registry exists in the app that uses it.
- Browser checks of the website, `/app`, both `/driver` logins and both `/partner` logins.
- Phone apps: type checks and unit tests, with no Gradle build unless you ask for one.

---

## 5. What an admin panel cannot change

- **The icon on the phone's home screen, the app's name under it, and Play Store pictures.** The first
  two are inside the installed app and need a new release. Store pictures are changed in Play Console.
- **The apps need one new release** to learn to read these settings. After that, content changes need
  none. All three are still version 1.0.0, so the best time is before the first public release.
- **Link previews in WhatsApp and Facebook.** They read the page without running it, so they keep the
  built-in title and have no picture. Fixing that needs a small server-side addition, not included here.
- **Control icons** such as back, close, bell and call stay in code. Changing them would break the
  screens that rely on them.
- **A completely new section or screen** still needs a developer.
- **Content is in one language.** Hindi text would be a later addition to the same registry.

---

## 6. Decisions

| # | Question | Plan assumes |
| --- | --- | --- |
| 1 | Replace "Website CMS" and "App content", or keep them beside the new modules? | Replace. Two places for the same banner would cause mistakes |
| 2 | Animation format in the phone apps? | GIF and animated WebP. Lottie is sharper and smaller, but I found no statement that its React Native library supports your version (0.87). I will test it in Phase 6 and add it if it works |
| 3 | Where do uploads live? | MongoDB, as now. Move to S3 or Cloudflare R2 when there are many large files; only the upload and serving code would change |

Playing GIFs on Android needs two extra image modules (`animated-gif`, `animated-webp`), matched to
the Fresco 3.7.0 that React Native 0.87 uses. They go into the same release as the rest.
