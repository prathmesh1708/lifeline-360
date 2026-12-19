/**
 * Copies a redesigned web screen back into its React Native app.
 *
 *   node scripts/backport-web-ui.mjs driver-app screens/home/DeliveryHomeScreen.tsx
 *   node scripts/backport-web-ui.mjs partner-app            # every file in LIST
 *
 * The reverse of port-native-app.mjs: reads src/modules/<app>/ and writes
 * ../<app>/src/ with CRLF line endings, imports pointed back at react-native,
 * image imports turned into require(), web `boxShadow` strings spread as RN
 * shadow styles, and motion/react stripped.
 *
 * Files that are hand-written per platform and NEVER copied:
 *   components/DeliveryBottomNav.tsx, components/PharmacyBottomNav.tsx
 *     (DOM/tailwind on the web; the native apps have RN rewrites)
 *   navigation/RootNavigator.tsx, api/*, index.tsx
 */
import fs from 'node:fs'
import path from 'node:path'

const LIST = {
  'driver-app': [
    // the rider-notice feed the redesigned home screen reads was web-only too
    'api/delivery.ts',
    'store/DeliveryStore.tsx',
    'theme/deliveryTheme.ts',
    'components/delivery-ui.tsx',
    'components/delivery-finance-profile-ui.tsx',
    'screens/home/DeliveryHomeScreen.tsx',
    'screens/delivery/DeliveriesListScreen.tsx',
    'screens/delivery/ActiveDeliveryScreen.tsx',
    'screens/delivery/IncomingDeliveryModal.tsx',
    'screens/earnings/EarningsScreen.tsx',
    'screens/profile/ProfileScreen.tsx',
    'screens/profile/SettingsScreen.tsx',
  ],
  'partner-app': [
    'theme/pharmacyTheme.ts',
    'components/pharmacy-ui.tsx',
    'screens/vendor/OrderScreens.tsx',
    'screens/vendor/CatalogueScreens.tsx',
    'screens/vendor/FulfilScreens.tsx',
    'screens/vendor/AnalyticsScreen.tsx',
    'screens/vendor/PharmacyAccountScreens.tsx',
  ],
}

const NEVER = new Set([
  'components/DeliveryBottomNav.tsx',
  'components/PharmacyBottomNav.tsx',
  'navigation/RootNavigator.tsx',
  'index.tsx',
])

const [app, ...only] = process.argv.slice(2)
if (!LIST[app]) {
  console.error('Usage: node scripts/backport-web-ui.mjs <driver-app|partner-app> [file …]')
  process.exit(1)
}

const frontend = path.resolve(import.meta.dirname, '..')
const src = path.join(frontend, 'src', 'modules', app)
const dest = path.resolve(frontend, '..', app, 'src')

// Reverse of port-native-app.mjs's MAP.
const MAP = {
  '@/modules/app-kit/rn': 'react-native',
  '@/modules/app-kit/svg': 'react-native-svg',
  '@/modules/app-kit/navigation': '@react-navigation/native',
  '@/modules/app-kit/safe-area': 'react-native-safe-area-context',
  'lucide-react': 'lucide-react-native',
  '@/modules/app-kit/native/async-storage': '@react-native-async-storage/async-storage',
  '@/modules/app-kit/native/image-picker': 'react-native-image-picker',
  '@/modules/app-kit/native/geolocation': '@react-native-community/geolocation',
  '@/modules/app-kit/native/keep-awake': '@sayem314/react-native-keep-awake',
  '@/modules/app-kit/native/razorpay': 'react-native-razorpay',
  '@/modules/app-kit/native/maps': 'react-native-maps',
  '@/modules/app-kit/native/messaging': '@react-native-firebase/messaging',
}

/**
 * motion/react's fade-in has no native counterpart, so the stripped wrapper is
 * rebuilt on Animated — same 280ms ease-out rise, same `delay` prop, so callers
 * need no change.
 */
function nativeFadeIn(code) {
  const re = /export function (\w*FadeIn)\(\{[\s\S]*?\n\}\n/
  const m = code.match(re)
  if (!m) return code
  const name = m[1]
  const body = `export function ${name}({
  delay = 0,
  children,
}: {
  delay?: number;
  children: React.ReactNode;
}) {
  const progress = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 280,
      delay,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [delay, progress]);

  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
      }}>
      {children}
    </Animated.View>
  );
}
`
  code = code.replace(re, body)
  // Animated and Easing come from react-native; add them to its import
  return code.replace(
    /import \{([\s\S]*?)\} from 'react-native';/,
    (full, names) => {
      const list = names
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
      for (const extra of ['Animated', 'Easing']) if (!list.includes(extra)) list.push(extra)
      list.sort((a, b) => a.localeCompare(b))
      return `import {\n  ${list.join(',\n  ')},\n} from 'react-native';`
    }
  )
}

/** Removes `name={…}` JSX props, matching nested braces, and empty lines left behind. */
function stripProps(code, names) {
  for (const name of names) {
    let at
    while ((at = code.search(new RegExp(`(^|\\s)${name}=\\{`, 'm'))) !== -1) {
      const start = code.indexOf(`${name}={`, at)
      let i = start + name.length + 1
      let depth = 0
      for (; i < code.length; i++) {
        if (code[i] === '{') depth++
        else if (code[i] === '}' && --depth === 0) {
          i++
          break
        }
      }
      let from = start
      while (from > 0 && (code[from - 1] === ' ' || code[from - 1] === '\t')) from--
      let to = i
      if (code[from - 1] === '\n' && code[to] === '\n') to++
      else from = start
      code = code.slice(0, from) + code.slice(to)
    }
  }
  return code
}

function backport(code) {
  code = code.replace(/\r\n/g, '\n')

  // 1. imports back to the real native packages
  code = code.replace(/(from\s+|import\s+)'([^']+)'/g, (m, kw, spec) =>
    MAP[spec] ? `${kw}'${MAP[spec]}'` : m
  )

  // 2. motion/react has no native equivalent — drop the import, unwrap the
  //    elements and strip the web-only animation props (brace-aware, since the
  //    values are object literals: animate={{ opacity: 1 }}).
  code = code.replace(/^import\s*\{[^}]*\}\s*from\s*'motion\/react';?\n/gm, '')
  code = code.replace(/<motion\.div\b/g, '<View').replace(/<\/motion\.div>/g, '</View>')
  code = stripProps(code, [
    'initial',
    'animate',
    'exit',
    'transition',
    'layoutId',
    'whileTap',
    'whileHover',
  ])
  code = nativeFadeIn(code)

  // 3. image imports back to require()
  const imgs = []
  code = code.replace(
    /^import\s+(\w+)\s+from\s+'([^']+\.(?:png|jpe?g|webp|gif|svg))';?\n/gm,
    (_m, id, spec) => {
      imgs.push([id, spec])
      return ''
    }
  )
  for (const [id, spec] of imgs)
    code = code.replace(new RegExp(`\\b${id}\\b`, 'g'), `require('${spec}')`)

  // 4. Shadows need no translation: React Native 0.76+ on the New Architecture
  //    supports the same `boxShadow` strings the web uses, so they copy verbatim.

  // 5. `border: '1px solid X'` is the one CSS shorthand React Native lacks,
  //    and CSS transitions have no native equivalent (Animated does that work).
  code = code.replace(
    /^(\s*)border:\s*`1px solid \$\{([^}]+)\}`,$/gm,
    '$1borderWidth: 1,\n$1borderColor: $2,'
  )
  code = code.replace(/^\s*transition:\s*'[^']*',\n/gm, '')

  // 5. the web kit accepts React's `accessibilitySelected`; native wants state
  code = code.replace(
    /accessibilitySelected=\{([^{}]*)\}/g,
    'accessibilityState={{ selected: $1 }}'
  )

  // 6. className is a no-op on native
  code = code.replace(/^\s*className=(\{[^}]*\}|"[^"]*")\n/gm, '')
  code = code.replace(/\s+className=(\{[^}]*\}|"[^"]*")(?=[\s/>])/g, '')

  return code.replace(/\n/g, '\r\n')
}

const files = only.length ? only : LIST[app]
let copied = 0
for (const rel of files) {
  if (NEVER.has(rel)) {
    console.log(`skip (hand-written per platform): ${rel}`)
    continue
  }
  const from = path.join(src, rel)
  if (!fs.existsSync(from)) {
    console.error(`missing: ${from}`)
    process.exit(1)
  }
  const to = path.join(dest, rel)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.writeFileSync(to, backport(fs.readFileSync(from, 'utf8')))
  copied++
}
console.log(`${app}: ${copied} file(s) → ../${app}/src`)
