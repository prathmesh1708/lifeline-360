/**
 * Browser check: the Driver and Partner apps each serve two separate logins, and
 * the URL — not whichever session was saved last — decides which one opens.
 *
 * Drives a real headless Chrome through both sign-ins of both apps, on one phone
 * number, and checks that each login keeps its own session side by side.
 *
 *   # 1. a local API on 5098 with a scratch database and a dev OTP
 *   cd backend && NODE_ENV=test MONGODB_URI=mongodb://127.0.0.1:27017/ll_login_check \
 *     PORT=5098 OTP_DEV_CODE=123456 OTP_RESEND_AFTER_SECONDS=0 SMS_PROVIDER=console \
 *     PUSH_PROVIDER=none CLIENT_URL=http://localhost:5188 node src/scripts/seed.js &&
 *     ... node src/server.js
 *   # 2. the site, pointed at it
 *   cd frontend && VITE_API_PROXY_TARGET=http://localhost:5098 npx vite --port 5188
 *   # 3. this check
 *   node scripts/browser-check/login-routing.mjs
 *
 * Each run needs phone numbers that are not registered yet; pass PHONE,
 * PARTNER_PHONE and LEGACY_PHONE to use different ones (or start a new database).
 * BASE and CHROME_PATH override the site and the browser.
 */
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5188'
const PHONE = process.env.PHONE || '9876500061'
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + detail}`)
  if (!pass) failures++
}

const b = await launch()
const text = () => b.evaluate('document.body.innerText')
async function waitFor(re, label) {
  for (let i = 0; i < 40; i++) {
    const t = await text()
    if (re.test(t)) return t
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(
    `timed out waiting for ${label}; page said:\n${(await text()).slice(0, 500)}`
  )
}

/** Types into an input the way React listens for; negative n counts from the end. */
const type = (n, value) =>
  b.evaluate(`(() => {
  const all = document.querySelectorAll('input');
  const el = ${n} < 0 ? all[all.length + ${n}] : all[${n}];
  if (!el) return 'no input ${n}';
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return 'ok';
})()`)

const clickText = (label) =>
  b.evaluate(`(() => {
  const el = [...document.querySelectorAll('button,[role=button],a')]
    .find((e) => e.innerText.trim().toLowerCase().includes(${JSON.stringify(label.toLowerCase())}));
  if (!el) return 'not found';
  el.click();
  return 'clicked';
})()`)

/** Signs in through the real UI at a login's own URL. */
async function signIn(url, phone) {
  await b.goto(url)
  await waitFor(/Mobile Number/i, 'phone screen')
  await type(0, phone)
  await new Promise((r) => setTimeout(r, 200))
  const sent = await clickText('get otp')
  if (sent !== 'clicked') throw new Error('no Get OTP button on ' + url)
  await waitFor(/Enter OTP Code/i, 'otp screen')
  await type(-1, '123456')
  await new Promise((r) => setTimeout(r, 400))
  const verified = await clickText('verify & proceed')
  if (verified !== 'clicked') throw new Error('no Verify button on ' + url)
  // Signed in: the app has left sign-in for onboarding or the console.
  await waitFor(
    /Step 1\/3|account is created|Go online|Dashboard|Today/i,
    'the app after sign-in at ' + url
  )
  await new Promise((r) => setTimeout(r, 600))
}

/** The Partner app: one phone input, then a 6-digit code that submits itself. */
async function signInPartner(url, phone) {
  await b.goto(url)
  await waitFor(/Mobile number/i, 'partner phone screen')
  await type(0, phone)
  await new Promise((r) => setTimeout(r, 200))
  if ((await clickText('get otp')) !== 'clicked')
    throw new Error('no Get OTP button on ' + url)
  await waitFor(/Enter the code/i, 'partner otp screen')
  await type(-1, '123456')
  await waitFor(
    /Step 1 of|account is created|Today|Orders/i,
    'the Partner app after sign-in at ' + url
  )
  await new Promise((r) => setTimeout(r, 600))
}

const storageKeys = () => b.evaluate('JSON.stringify(Object.keys(localStorage).sort())')

try {
  /* 1. Bare /driver asks which login, instead of guessing. */
  await b.goto(`${B}/driver`)
  const chooser = await waitFor(/Medicine delivery/i, 'the login chooser')
  ok(
    'bare /driver offers both Driver logins',
    /Ambulance driver/i.test(chooser) && /Medicine delivery/i.test(chooser),
    chooser.slice(0, 200)
  )

  /* 2. Sign in as an ambulance driver at its own URL. */
  await signIn(`${B}/driver/ambulance`, PHONE)
  const afterAmb = await text()
  ok(
    'ambulance sign-in lands in the Driver app',
    /Step 1\/3|account is created|Go online|Dashboard/i.test(afterAmb),
    afterAmb.slice(-200)
  )
  const ambKeys = JSON.parse(await storageKeys())
  ok(
    'the ambulance login stores under its own scope',
    ambKeys.some((k) => k.startsWith('driver/driver/')) &&
      !ambKeys.some((k) => k.startsWith('driver/medicine_delivery/')),
    JSON.stringify(ambKeys)
  )

  /* 3. THE BUG: the rider URL must not reopen the ambulance panel. */
  await b.goto(`${B}/driver/rider`)
  const riderCold = await waitFor(/Mobile Number/i, 'rider sign-in')
  ok(
    '/driver/rider asks for a sign-in instead of reopening the ambulance panel',
    !/Go online|Dashboard/i.test(riderCold),
    riderCold.slice(0, 200)
  )

  /* 4. The same number signs in as a rider: a separate login, not the ambulance one. */
  await signIn(`${B}/driver/rider`, PHONE)
  const afterRider = await text()
  ok(
    'the same number reaches the rider panel, not the ambulance one',
    /Bike Details|deliveries/i.test(afterRider),
    afterRider.slice(-200)
  )
  const bothKeys = JSON.parse(await storageKeys())
  ok(
    'both Driver logins are signed in at once in one browser',
    bothKeys.some((k) => k.startsWith('driver/driver/ll.driver.session')) &&
      bothKeys.some((k) => k.startsWith('driver/medicine_delivery/ll.driver.session')),
    JSON.stringify(bothKeys)
  )

  /* 5. The server really made two accounts for the one number. */
  const roles = await b.evaluate(`(async () => {
    const out = {};
    for (const scope of ['driver', 'medicine_delivery']) {
      const s = JSON.parse(localStorage.getItem('driver/' + scope + '/ll.driver.session.v1') || 'null');
      const r = await fetch('${B}/api/v1/auth/me', { headers: { Authorization: 'Bearer ' + s.accessToken } }).then((x) => x.json());
      out[scope] = r?.data?.user?.role;
    }
    return JSON.stringify(out);
  })()`)
  ok(
    "each slot holds that login's own server account",
    roles === '{"driver":"driver","medicine_delivery":"medicine_delivery"}',
    roles
  )

  /* 6. Going back to the ambulance URL reopens the ambulance login, still signed in. */
  await b.goto(`${B}/driver/ambulance`)
  const back = await waitFor(/./, 'ambulance again')
  ok(
    'the ambulance login survived the rider sign-in',
    !/Mobile Number/i.test(back),
    back.slice(0, 200)
  )

  /* 7. The same for the Partner app's two logins. */
  await b.goto(`${B}/partner`)
  const pChooser = await text()
  ok(
    'bare /partner offers both Partner logins',
    /vendor|Pharmac/i.test(pChooser) && /caretaker|Nurse/i.test(pChooser),
    pChooser.slice(0, 200)
  )

  /* 8. The Partner app's two logins, same story: pharmacy then nursing on one number. */
  const PPHONE = process.env.PARTNER_PHONE || '9876500081'
  await signInPartner(`${B}/partner/pharmacy`, PPHONE)
  const afterVendor = await text()
  ok(
    'pharmacy sign-in opens the pharmacy registration',
    /Pharmacy details|Pharmacy name/i.test(afterVendor),
    afterVendor.slice(-200)
  )

  await b.goto(`${B}/partner/nursing`)
  const nurseCold = await waitFor(/Mobile number/i, 'nursing sign-in')
  ok(
    '/partner/nursing asks for a sign-in instead of reopening the pharmacy panel',
    !/Pharmacy name|Catalogue/i.test(nurseCold),
    nurseCold.slice(0, 200)
  )

  await signInPartner(`${B}/partner/nursing`, PPHONE)
  const afterNurse = await text()
  ok(
    'the same number reaches the nursing panel, not the pharmacy one',
    !/Pharmacy name/i.test(afterNurse),
    afterNurse.slice(-250)
  )

  const partnerKeys = JSON.parse(await storageKeys())
  ok(
    'both Partner logins are signed in at once in one browser',
    partnerKeys.some((k) => k.startsWith('partner/vendor/ll.partner.session')) &&
      partnerKeys.some((k) => k.startsWith('partner/caretaker/ll.partner.session')),
    JSON.stringify(partnerKeys)
  )

  /* 9. A session saved before this change: moved into its login's slot, not signed out. */
  const LPHONE = process.env.LEGACY_PHONE || '9876500091'
  await b.goto(`${B}/driver/ambulance`)
  await b.evaluate('localStorage.clear()') // a browser that has never seen the new build
  await signIn(`${B}/driver/ambulance`, LPHONE)
  await b.evaluate(`(() => {
    // Put it back the way the old build stored it: no scope prefix.
    for (const k of ['ll.driver.session.v1', '@lifeline360_driver_store_v2']) {
      localStorage.setItem(k, localStorage.getItem('driver/driver/' + k));
      localStorage.removeItem('driver/driver/' + k);
    }
  })()`)
  const legacyBefore = JSON.parse(await storageKeys())
  ok(
    'an old-style session is set up for the check',
    legacyBefore.includes('ll.driver.session.v1') &&
      !legacyBefore.includes('driver/driver/ll.driver.session.v1'),
    JSON.stringify(legacyBefore)
  )

  await b.goto(`${B}/driver`)
  const afterMigrate = await waitFor(
    /Step 1\/3|account is created|Go online|Dashboard/i,
    'the app after migrating an old session'
  )
  ok(
    'bare /driver sends the one signed-in login straight through, not to the chooser',
    !/Welcome Driver/i.test(afterMigrate) &&
      (await b.evaluate('location.pathname')).startsWith('/driver/ambulance'),
    await b.evaluate('location.pathname')
  )
  const legacyAfter = JSON.parse(await storageKeys())
  ok(
    'the old session moved into the ambulance slot',
    legacyAfter.includes('driver/driver/ll.driver.session.v1') &&
      !legacyAfter.includes('ll.driver.session.v1'),
    JSON.stringify(legacyAfter)
  )
} catch (err) {
  failures++
  console.log('FAIL  ' + err.message)
} finally {
  b.close()
}
console.log(
  failures === 0 ? '\n✅ all checks passed' : `\n❌ ${failures} check(s) failed`
)
process.exit(failures ? 1 : 0)
