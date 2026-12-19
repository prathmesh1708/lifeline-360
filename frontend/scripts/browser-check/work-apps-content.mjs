/**
 * Browser check: the Driver app (/driver) and Partner app (/partner), all four
 * logins, show their original pictures and texts, then everything changed in
 * Admin → App settings: login choosers, splash, login, posters for one login
 * only, empty screens, support numbers, help, terms, maintenance.
 * Start the API and site as described in call-screens.mjs, and add approved
 * accounts with the same MONGODB_URI:
 *   cd backend && for s in drivers delivery-riders vendors caretakers; do node tests/api/$s.setup.mjs; done
 *   cd frontend && node scripts/browser-check/work-apps-content.mjs
 */
import { writeFileSync } from 'node:fs'
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const SHOTS = process.env.SHOTS || ''
const LOGINS = {
  driver: { app: 'driver', phone: '9800000001', path: '/driver/ambulance', home: /Shift Summary/i },
  medicine_delivery: { app: 'driver', phone: '9805000001', path: '/driver/rider', home: /Active Delivery/ },
  vendor: { app: 'partner', phone: '9700000001', path: '/partner/pharmacy', home: /Sales today/i },
  caretaker: { app: 'partner', phone: '9600000001', path: '/partner/nursing', home: /This week/i },
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}`)
  if (!pass) failures++
}
const call = async (method, path, body, headers = {}) => {
  const r = await fetch(`${ORIGIN}/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...headers }, body: body && JSON.stringify(body) })
  return { s: r.status, b: await r.json().catch(() => ({})), cookies: r.headers.getSetCookie() }
}
for (const [role, l] of Object.entries(LOGINS)) {
  await call('POST', '/auth/otp/send', { phone: `+91${l.phone}`, app: l.app, role })
  const r = await call('POST', '/auth/otp/verify', { phone: `+91${l.phone}`, app: l.app, role, code: '123456' })
  if (!r.b.data?.accessToken) throw new Error(`${role} sign-in: ${JSON.stringify(r.b)}`)
  l.keys = {
    [`${l.app}/${role}/ll.${l.app}.session.v1`]: JSON.stringify({ accessToken: r.b.data.accessToken, refreshToken: r.b.data.refreshToken }),
    [`${l.app}/${role}/@lifeline360_${l.app}_store_v2`]: JSON.stringify({ session: { isLoggedIn: true, isOnboarded: true, kycStatus: 'approved', role, phone: l.phone } }),
  }
}
const admin = { Cookie: (await call('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })).cookies.map((c) => c.split(';')[0]).join('; ') }
const changed = new Set()
const put = async (values) => {
  Object.keys(values).forEach((k) => changed.add(k))
  const r = await call('PATCH', '/admin/content', { values }, admin)
  if (r.s !== 200) throw new Error(`settings refused: ${JSON.stringify(r.b).slice(0, 300)}`)
}
const saved = (await call('GET', '/admin/content?module=apps', undefined, admin)).b.data.values
const posters = []

const b = await launch(Number(process.env.CDP_PORT) || 9344)
const shot = async (name) => {
  if (!SHOTS) return
  const { data } = await b.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(data, 'base64'))
}
const text = () => b.evaluate('document.body.innerText')
const waitFor = async (expr, label, ms = 12000) => {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(100)) if (await b.evaluate(`!!(${expr})`).catch(() => false)) return true
  throw new Error(`timed out waiting for ${label}; at ${await b.evaluate('location.pathname')} the page said: ${(await text()).slice(0, 400)}`)
}
const says = (re, ms) => waitFor(`${re}.test(document.body.innerText)`, String(re), ms)
const press = async (re) => {
  const r = await b.evaluate(`(() => { const el = [...document.querySelectorAll('button,a,[role=button],[role=radio],div[tabindex]')].filter((e) => e.offsetParent).reverse().find((e) => ${re}.test((e.getAttribute('aria-label') || e.innerText).trim())); if (!el) return 'not found'; el.click(); return 'ok' })()`)
  if (r !== 'ok') throw new Error(`no ${re} control; page said: ${(await text()).slice(0, 400)}`)
}
/** Opens a page with only this login (or none) signed in. */
const open = async (path, role) => {
  await b.send('Page.navigate', { url: `${B}/robots.txt` })
  await waitFor(`location.pathname === '/robots.txt' && document.readyState === 'complete'`, 'the blank page')
  await b.evaluate(`(() => { localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(role ? LOGINS[role].keys : {})})) localStorage.setItem(k, v) })()`)
  await b.goto(`${B}${path}`)
}
const has = (t, words) => words.filter((w) => !t.includes(w))
const fits = async () => (await b.evaluate('document.documentElement.scrollWidth - innerWidth')) <= 1
const broken = `[...document.images].filter((i) => i.offsetParent && i.complete && !i.naturalWidth).map((i) => i.src)`
const links = async (action) => {
  await b.evaluate(`window.__went = []; window.open = (u) => (window.__went.push(u), null); if (!window.__hooked) { window.__hooked = true; document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a) { window.__went.push(a.href); e.preventDefault() } }, true); navigation.addEventListener('navigate', (e) => { if (/^(tel|mailto):/.test(e.destination.url)) { window.__went.push(e.destination.url); e.preventDefault() } }) }`)
  await action()
  await sleep(250)
  return JSON.stringify(await b.evaluate('window.__went'))
}

try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__errs = []; addEventListener('error', (e) => window.__errs.push(e.message)); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason?.stack || e.reason)))` })
  await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 860, deviceScaleFactor: 2, mobile: true })

  // --- as shipped
  await open('/driver')
  await says(/Welcome Driver!/)
  let t = await text()
  ok('original driver chooser', !has(t, ['Lifeline 360', 'Care. Deliver. Save Lives.', 'Choose how you want to continue', 'Ambulance Driver', 'Medicine Delivery', 'Trusted Healthcare Partner']).length && !(await b.evaluate(broken)).length, t)
  await shot('driver-choice-original')
  await open('/partner')
  await says(/Welcome Partner!/)
  t = await text()
  ok('original partner chooser', !has(t, ['Lifeline 360', 'Which login are you signing in with?', 'Medicine vendor', 'Nurse or caretaker', 'Run your pharmacy', 'Trusted Healthcare Partner']).length && !(await b.evaluate(broken)).length, t)
  await shot('partner-choice-original')
  await open('/driver/ambulance')
  await says(/Emergency Ambulance Fleet Partner/)
  await says(/Log in or sign up/)
  ok('original driver login, with the helpline', /Need fleet support\? Contact 1800-360-911/.test(await text()), await text())
  await open('/partner/pharmacy')
  await says(/For pharmacies, nurses and caretakers/)
  await says(/Log in or sign up/)
  ok('original partner login', /Partner Terms and Privacy Policy/.test(await text()))
  for (const [role, l] of Object.entries(LOGINS)) {
    await open(l.path, role)
    ok(`${role} home opens, no poster`, await says(l.home).catch((e) => (console.log('   ' + e.message), false)) && !/Poster for/.test(await text()))
    await shot(`${role}-home-original`)
  }

  // --- everything changed in the admin panel
  const pic = 'builtin:partner/banner-meds.jpg'
  const lists = {}
  const set = (key, id, patch) => ({ [key]: (lists[key] = (lists[key] || saved[key]).map((x) => (x.id === id ? { ...x, ...patch } : x))) })
  await put({
    'driver.brand.name': 'Arogya Driver', 'driver.splash.tagline': 'We move fast', 'driver.splash.background': '#3A0B2B',
    'driver.login.title': 'Namaste, driver', 'driver.login.support': 'Stuck? Call {phone}', 'driver.login.image': 'builtin:driver/driver-imran.jpg',
    'driver.choice.name': 'Arogya Care', 'driver.choice.title': 'Hello Driver!', 'driver.choice.trust': 'Since 2026',
    ...set('driver.choice.cards', 'driver', { title: 'Ambulance pilot', image: 'builtin:driver/logo-mark.png' }),
    'emergency.driverHelpline': '1800 111 222', 'driver.support.whatsapp': '98765 43210', 'driver.support.hours': 'Day and night',
    'driver.sos.title': 'Control room', 'driver.sos.points': ['Only one reason.'], 'driver.ambulance.waiting': 'Stay near the hospital.',
    ...set('driver.ambulance.empty', 'trips', { title: 'Your first trip is coming' }),
    ...set('driver.rider.empty', 'home', { title: 'Time for a break', image: 'builtin:driver/logo-mark.png' }),
    'driver.rider.support.title': 'Rider help desk', 'driver.rider.about.title': 'About our riders',
    'partner.brand.name': 'Arogya Care', 'partner.brand.tag': 'For partners', 'partner.splash.tagline': 'Good care, good work', 'partner.splash.background': '#0B3B3A',
    'partner.login.title': 'Namaste, partner', 'partner.login.image': pic, 'partner.login.terms': 'You agree to our rules.',
    'partner.choice.webTitle': 'Hello Partner!', ...set('partner.choice.cards', 'vendor', { title: 'Chemist', webText: 'Sell medicines.', image: pic }),
    'partner.support.phone': '1800 300 400', 'partner.support.whatsapp': '', 'partner.support.hours': 'Mornings only',
    ...set('partner.vendor.empty', 'orders', { title: 'Quiet right now', image: pic }),
    ...set('partner.vendor.empty', 'history', { title: 'No old orders' }),
    ...set('partner.caretaker.empty', 'today', { title: 'A free day', image: pic }),
    ...set('partner.caretaker.empty', 'requests', { title: 'Nobody has asked yet' }),
  })
  for (const [role, l] of Object.entries(LOGINS)) {
    const r = await call('POST', '/admin/banners', { title: `Poster for ${role}`, apps: [l.app], logins: [role], placement: 'home', style: 'photo', imageUrl: pic, background: '#D9E6FB', ctaLabel: 'Open', linkType: 'url', linkValue: 'https://example.com/offer' }, admin)
    if (r.s !== 201) throw new Error(`banner refused: ${JSON.stringify(r.b)}`)
    posters.push(r.b.data.id)
  }
  await sleep(300)

  await open('/driver')
  await says(/Hello Driver!/)
  t = await text()
  ok('driver chooser changed', !has(t, ['Arogya Care', 'Ambulance pilot', 'Since 2026']).length && !(await b.evaluate(broken)).length && (await fits()), t)
  await shot('driver-choice-changed')
  await open('/partner')
  await says(/Hello Partner!/)
  t = await text()
  ok('partner chooser changed', !has(t, ['Arogya Care', 'Chemist', 'Sell medicines.']).length && !(await b.evaluate(broken)).length && (await fits()), t)
  await shot('partner-choice-changed')

  await open('/driver/ambulance')
  await says(/We move fast/)
  await shot('driver-splash-changed')
  ok('driver splash colour', await b.evaluate(`[...document.querySelectorAll('div')].some((d) => getComputedStyle(d).backgroundColor === 'rgb(58, 11, 43)')`))
  await says(/Namaste, driver/)
  ok('driver login changed', /Stuck\? Call 1800 111 222/.test(await text()) && /Arogya\s+Driver/.test(await text()) && (await b.evaluate('document.images.length')) >= 1 && (await fits()), await text())
  ok('support line calls the helpline', (await links(async () => b.evaluate(`[...document.querySelectorAll('*')].filter((e) => /^Stuck/.test(e.innerText || '')).pop().click()`))).includes('tel:1800111222'))
  await shot('driver-login-changed')
  await open('/partner/pharmacy')
  await says(/Good care, good work/)
  await shot('partner-splash-changed')
  await says(/Namaste, partner/)
  ok('partner login changed', !has(await text(), ['For partners', 'You agree to our rules.']).length && (await b.evaluate('document.images.length')) >= 1 && (await fits()), await text())
  await shot('partner-login-changed')

  // --- the four homes: only their own poster
  for (const [role, l] of Object.entries(LOGINS)) {
    await open(l.path, role)
    await says(l.home)
    const seen = await says(new RegExp(`Poster for ${role}`)).catch(() => false)
    t = await text()
    ok(`${role} sees its own poster only`, seen && t.match(/Poster for/g).length === 1 && (await fits()) && !(await b.evaluate(broken)).length, t.slice(0, 500))
    await b.evaluate(`[...document.querySelectorAll('*')].filter((e) => /^Poster for/.test(e.innerText || '')).pop().scrollIntoView({ block: 'center' })`)
    await sleep(300)
    await shot(`${role}-home-changed`)
    ok(`${role}: tapping it opens the link`, (await links(() => press(/^Poster for/))).includes('https://example.com/offer'))
    l.text = t
  }
  ok('ambulance: waiting line changed', LOGINS.driver.text.includes('Stay near the hospital.'), LOGINS.driver.text)
  ok('rider: empty home changed', LOGINS.medicine_delivery.text.includes('Time for a break'), LOGINS.medicine_delivery.text)
  ok('pharmacy: no orders changed', LOGINS.vendor.text.includes('Quiet right now'), LOGINS.vendor.text)
  ok('nurse: empty day changed', LOGINS.caretaker.text.includes('A free day'), LOGINS.caretaker.text)

  // --- ambulance driver
  const go = async (path, re) => { await b.goto(`${B}${path}`); return says(re).then(() => true, (e) => (console.log('   ' + e.message), false)) }
  await open('/driver/ambulance', 'driver')
  await says(LOGINS.driver.home)
  ok('trips: empty screen', await go('/driver/ambulance/trips', /Your first trip is coming/))
  await shot('driver-trips-empty')
  ok('SOS changed', (await go('/driver/ambulance/sos-control', /Only one reason\./)) && /CALL CONTROL ROOM \(1800 111 222\)/.test(await text()) && /Control room/.test(await text()), await text())
  await shot('driver-sos-changed')
  ok('profile opens', await go('/driver/ambulance/profile', /Help & support/))
  ok('profile shows initials, not a sample photo', !(await b.evaluate(`[...document.images].some((i) => /imran/.test(i.src))`)))
  await shot('driver-profile')
  await press(/^Help & support/)
  await says(/Common questions/)
  await says(/When do I get paid\?/)
  t = await text()
  ok('driver help', !has(t, ['1800 111 222', 'Day and night', 'WhatsApp', 'Email']).length && !/How do I finish a delivery/.test(t), t)
  await shot('driver-help')
  ok('driver chat opens WhatsApp', (await links(() => press(/^Chat/))).includes('wa.me/919876543210'))
  await press(/^Driver terms/)
  ok('driver terms', await says(/Driver agreement/).catch(() => false), await text())
  ok('driver privacy', await go('/driver/ambulance/legal?kind=privacy', /What we collect/))

  // --- medicine rider
  await open('/driver/rider', 'medicine_delivery')
  await says(LOGINS.medicine_delivery.home)
  await go('/driver/rider/profile', /Help & Support|Help and Support/i)
  await press(/^Help (&|and) Support/i)
  ok('rider support sheet', (await says(/Rider help desk/).catch(() => false)) && /Call Helpline \(1800 111 222\)/.test(await text()), await text())
  await shot('rider-support')
  await press(/^Questions, contact/)
  ok('rider help has the rider question', await says(/How do I finish a delivery\?/).catch(() => false), await text())

  // --- pharmacy
  await open('/partner/pharmacy', 'vendor')
  await says(LOGINS.vendor.home)
  ok('order history: empty screen', await go('/partner/pharmacy/order-history', /No old orders|Delivered|Declined/))
  ok('partner help', await go('/partner/pharmacy/help', /What if a medicine is out of stock\?/))
  t = await text()
  ok('partner help: phone, hours, no WhatsApp when empty', !has(t, ['1800 300 400', 'Mornings only']).length && !/WhatsApp/.test(t) && !/family’s code/.test(t), t)
  await shot('partner-help')
  ok('partner terms, with their own fee', (await go('/partner/pharmacy/legal', /Partner agreement/)) && /Your platform fee is currently \d+%/.test(await text()), await text())
  await press(/^Privacy policy$/)
  ok('partner privacy', await says(/What we collect/).catch(() => false), await text())

  // --- nurse
  await open('/partner/nursing', 'caretaker')
  await says(LOGINS.caretaker.home)
  await shot('caretaker-home-top')
  ok('nurse: no new requests', await go('/partner/nursing/caretaker-requests', /Nobody has asked yet/))
  ok('nurse profile shows initials', (await go('/partner/nursing/caretaker-profile', /Log out/)) && !(await b.evaluate(`[...document.images].some((i) => /sunita/.test(i.src))`)))
  await shot('caretaker-profile')
  ok('no page errors', !(await b.evaluate('window.__errs')).length, await b.evaluate('window.__errs'))

  // --- maintenance: each app on its own
  await put({ 'app.driver.maintenance': true, 'app.driver.maintenanceMessage': 'Driver app back at 6 PM.', 'app.partner.maintenance': true, 'app.partner.maintenanceMessage': 'Partner app back at 7 PM.' })
  for (const [role, re] of [['medicine_delivery', /Driver app back at 6 PM\./], ['caretaker', /Partner app back at 7 PM\./]]) {
    await open(LOGINS[role].path, role)
    ok(`${role}: maintenance covers the app`, (await says(re).catch(() => false)) && !LOGINS[role].home.test(await text()), await text())
    await shot(`${role}-maintenance`)
  }
  await put({ 'app.driver.maintenance': false, 'app.partner.maintenance': false })
  await press(/^Try again$/)
  ok('“Try again” opens the app once it is over', await says(LOGINS.caretaker.home).catch(() => false), await text())
} catch (err) {
  await shot('work-failed')
  ok('finished', false, err.message)
} finally {
  for (const id of posters) await call('DELETE', `/admin/banners/${id}`, undefined, admin)
  if (changed.size) await call('PATCH', '/admin/content', { values: Object.fromEntries([...changed].map((k) => [k, saved[k]])) }, admin)
  await b.close()
}
console.log(failures ? `\n${failures} FAILED` : '\nAll Driver and Partner app content checks passed')
process.exit(failures ? 1 : 0)
