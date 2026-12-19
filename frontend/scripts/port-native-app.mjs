/**
 * Copies screens from a mobile app into its web version.
 *
 *   node scripts/port-native-app.mjs user-app                      # every file
 *   node scripts/port-native-app.mjs driver-app screens/trips/TripsListScreen.tsx
 *
 * Reads ../<app>/src (never changes it) and writes src/modules/<app>/ with LF
 * line endings, imports pointed at the web kit (src/modules/app-kit) and
 * require()'d images turned into imports.
 *
 * A few files carry small web-only edits and are skipped unless named
 * explicitly. Port those by hand (compare with git diff):
 *   api/config.ts            API_URL from VITE_API_URL
 *   api/client.ts            per-app SESSION_KEY
 *   api/medicine.ts          (user) prescription upload sends the browser File
 *   api/hospital.ts          (user) Ayushman card / report upload sends the browser File
 *   api/partner.ts           (driver, partner) document upload sends the browser File
 *   navigation/RootNavigator.tsx   LINKING (URL prefix), TAB_GROUPS and the LumaBar tab bar
 *   screens/home/HomeScreen.tsx    (driver) enhanced web dashboard (+ DashboardParts.tsx)
 *   user-app: theme/index.ts, components/ui.tsx and screens/{home,doctor,medicine,
 *     membership,ambulance,profile}.tsx   web UI redesign (same logic, new presentation)
 *   partner-app: screens/vendor/{OrderScreens,CatalogueScreens,FulfilScreens}.tsx
 *     pharmacy web UI redesign (same logic, new presentation)
 *   index.tsx                web entry (does not exist in the mobile app)
 *
 * Web-only files (not in the mobile app, never overwritten) that mirror a mobile
 * screen and need changes ported by hand:
 *   partner-app screens/caretaker/DashboardScreens.tsx   CaretakerTodayScreen + EarningsScreen (caretaker)
 *   partner-app screens/vendor/AnalyticsScreen.tsx          vendor Earnings tab (pharmacy analytics)
 *   partner-app screens/vendor/PharmacyAccountScreens.tsx   vendor Profile tab + PharmacyProfileScreen
 *   partner-app components/pharmacy-ui.tsx, components/PharmacyBottomNav.tsx,
 *     theme/pharmacyTheme.ts                               pharmacy design system
 *
 * To move a web redesign the other way, into the React Native apps, use
 * scripts/backport-web-ui.mjs.
 */
import fs from 'node:fs'
import path from 'node:path'

const [app, ...only] = process.argv.slice(2)
if (!['user-app', 'driver-app', 'partner-app'].includes(app)) {
  console.error(
    'Usage: node scripts/port-native-app.mjs <user-app|driver-app|partner-app> [file …]'
  )
  process.exit(1)
}

const frontend = path.resolve(import.meta.dirname, '..')
const src = path.resolve(frontend, '..', app, 'src')
const dest = path.join(frontend, 'src', 'modules', app)

const WEB_EDITED = new Set([
  'api/config.ts',
  'api/client.ts',
  'api/medicine.ts',
  'api/hospital.ts',
  'api/partner.ts',
  'navigation/RootNavigator.tsx',
  'screens/home/HomeScreen.tsx',
  // user-app web redesign (app-scoped: driver/partner have files at the same paths)
  'user-app:theme/index.ts',
  'user-app:components/ui.tsx',
  'user-app:screens/home.tsx',
  'user-app:screens/doctor.tsx',
  'user-app:screens/medicine.tsx',
  'user-app:screens/membership.tsx',
  'user-app:screens/ambulance.tsx',
  'user-app:screens/profile.tsx',
  // web blood flow: bank → group → availability → request → response → confirmation (Blood Bank panel era)
  'user-app:screens/blood.tsx',
  // Laboratory panel era: tests carry their lab (labId/labName), one lab per booking, per-lab slots
  'user-app:screens/lab.tsx',
  // partner-app pharmacy web redesign (same logic and API calls, new presentation)
  'partner-app:screens/vendor/OrderScreens.tsx',
  'partner-app:screens/vendor/CatalogueScreens.tsx',
  'partner-app:screens/vendor/FulfilScreens.tsx',
  // Backported pairs: these exist in both trees now (scripts/backport-web-ui.mjs
  // moved the redesign into the native apps), but each side keeps its own
  // animation and tab-bar layer — motion/react + DOM on the web, Animated +
  // react-native here — so neither direction may overwrite the other.
  'driver-app:components/DeliveryBottomNav.tsx',
  'driver-app:components/delivery-ui.tsx',
  'driver-app:components/delivery-finance-profile-ui.tsx',
  'partner-app:components/PharmacyBottomNav.tsx',
  'partner-app:components/pharmacy-ui.tsx',
  'user-app:api/catalog.ts',
  'user-app:api/phase9.ts',
  'user-app:data/catalog.ts',
  // sockets honour REALTIME (off on Vercel, which cannot hold WebSockets)
  'user-app:api/ambulance.ts',
  'driver-app:api/dispatch.ts',
])

const MAP = {
  'react-native': '@/modules/app-kit/rn',
  'react-native-svg': '@/modules/app-kit/svg',
  '@react-navigation/native': '@/modules/app-kit/navigation',
  '@react-navigation/native-stack': '@/modules/app-kit/navigation',
  '@react-navigation/bottom-tabs': '@/modules/app-kit/navigation',
  'react-native-safe-area-context': '@/modules/app-kit/safe-area',
  'lucide-react-native': 'lucide-react',
  '@react-native-async-storage/async-storage': '@/modules/app-kit/native/async-storage',
  'react-native-image-picker': '@/modules/app-kit/native/image-picker',
  '@react-native-community/geolocation': '@/modules/app-kit/native/geolocation',
  '@sayem314/react-native-keep-awake': '@/modules/app-kit/native/keep-awake',
  'react-native-razorpay': '@/modules/app-kit/native/razorpay',
  'react-native-maps': '@/modules/app-kit/native/maps',
  '@react-native-firebase/messaging': '@/modules/app-kit/native/messaging',
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

function port(code) {
  code = code.replace(/\r\n/g, '\n')
  code = code.replace(/(from\s+|import\s+)'([^']+)'/g, (m, kw, spec) =>
    MAP[spec] ? `${kw}'${MAP[spec]}'` : m
  )
  const imgs = new Map()
  code = code.replace(/require\('([^']+\.(?:png|jpe?g|webp|gif|svg))'\)/g, (_m, spec) => {
    if (!imgs.has(spec)) {
      const base = path
        .basename(spec)
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9]+(.)?/g, (_x, c) => (c ? c.toUpperCase() : ''))
      imgs.set(spec, `img${base[0].toUpperCase()}${base.slice(1)}`)
    }
    return imgs.get(spec)
  })
  if (imgs.size) {
    const lines = [...imgs].map(([spec, id]) => `import ${id} from '${spec}';`).join('\n')
    const re = /^import[\s\S]*?from\s+'[^']+';?\s*$/gm
    let last = -1
    let m
    while ((m = re.exec(code))) last = m.index + m[0].length
    code =
      last >= 0
        ? code.slice(0, last) + '\n' + lines + code.slice(last)
        : `${lines}\n${code}`
  }
  return code
}

const files = only.length ? only.map((f) => path.join(src, f)) : walk(src)
let copied = 0
const skipped = []
for (const file of files) {
  const rel = path.relative(src, file).split(path.sep).join('/')
  if (rel.startsWith('types/')) continue // native module typings
  if (!only.length && (WEB_EDITED.has(rel) || WEB_EDITED.has(`${app}:${rel}`))) {
    skipped.push(rel)
    continue
  }
  const to = path.join(dest, rel)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  if (/\.(tsx?|jsx?)$/.test(file))
    fs.writeFileSync(to, port(fs.readFileSync(file, 'utf8')))
  else fs.copyFileSync(file, to)
  copied++
}
console.log(`${app}: ${copied} file(s) → src/modules/${app}`)
if (skipped.length)
  console.log(`Skipped (web edits, port by hand): ${skipped.join(', ')}`)
