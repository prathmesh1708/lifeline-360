/**
 * Browser check: the User app (/app) shows its original pictures and texts, then
 * everything changed in Admin → App settings: splash, welcome slides, login, home
 * tiles, posters on service screens, help, terms, empty screens, maintenance.
 * Start the API and site as described in call-screens.mjs, then:
 *   cd frontend && node scripts/browser-check/user-content.mjs
 */
import { writeFileSync } from 'node:fs'
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const SHOTS = process.env.SHOTS || ''
const PHONE = '9811100045'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500)}`)
  if (!pass) failures++
}
const call = async (method, path, body, headers = {}) => {
  const r = await fetch(`${ORIGIN}/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...headers }, body: body && JSON.stringify(body) })
  return { s: r.status, b: await r.json().catch(() => ({})), cookies: r.headers.getSetCookie() }
}
await call('POST', '/auth/otp/send', { phone: `+91${PHONE}`, app: 'user' })
const { accessToken, refreshToken } = (await call('POST', '/auth/otp/verify', { phone: `+91${PHONE}`, app: 'user', code: '123456' })).b.data
const admin = { Cookie: (await call('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })).cookies.map((c) => c.split(';')[0]).join('; ') }
const changed = new Set()
const put = async (values) => {
  Object.keys(values).forEach((k) => changed.add(k))
  const r = await call('PATCH', '/admin/content', { values }, admin)
  if (r.s !== 200) throw new Error(`settings refused: ${JSON.stringify(r.b).slice(0, 300)}`)
}
const saved = (await call('GET', '/admin/content?module=apps', undefined, admin)).b.data.values
const posters = []

const b = await launch(Number(process.env.CDP_PORT) || 9343)
const shot = async (name) => {
  if (!SHOTS) return
  const { data } = await b.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(data, 'base64'))
}
const text = () => b.evaluate('document.body.innerText')
const waitFor = async (expr, label, ms = 12000) => {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(100)) if (await b.evaluate(`!!(${expr})`).catch(() => false)) return true
  throw new Error(`timed out waiting for ${label}; page said: ${(await text()).slice(0, 400)}`)
}
const says = (re, label = String(re)) => waitFor(`${re}.test(document.body.innerText)`, label)
const press = (re) => b.evaluate(`(() => { const el = [...document.querySelectorAll('button,a,[role=button]')].filter((e) => e.offsetParent).find((e) => ${re}.test((e.getAttribute('aria-label') || e.innerText).trim())); if (!el) return 'not found ${re}'; el.click(); return 'ok' })()`)
const signedIn = { session: JSON.stringify({ accessToken, refreshToken }), store: JSON.stringify({ onboarded: true, user: { phone: PHONE, name: 'Meera Shah', gender: 'Female', dob: '1980-01-01', bloodGroup: 'O+', email: '' } }) }
const open = async (path, { guest = false, onboarded = false } = {}) => {
  // A page of the same site without the app, so the app can't write back over what is set here.
  await b.send('Page.navigate', { url: `${B}/robots.txt` })
  await waitFor(`location.pathname === '/robots.txt' && document.readyState === 'complete'`, 'the blank page')
  await b.evaluate(`(() => { localStorage.clear(); ${guest ? `localStorage.setItem('lifeline360.user.v1', ${JSON.stringify(JSON.stringify({ onboarded }))})` : `localStorage.setItem('ll.user.session.v1', ${JSON.stringify(signedIn.session)}); localStorage.setItem('lifeline360.user.v1', ${JSON.stringify(signedIn.store)})`} })()`)
  await b.goto(`${B}${path}`)
}
const broken = `[...document.querySelectorAll('img')].filter((i) => i.offsetParent && i.complete && !i.naturalWidth).map((i) => i.src)`

try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__errs = []; addEventListener('error', (e) => window.__errs.push(e.message)); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason)))` })
  await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 860, deviceScaleFactor: 2, mobile: true })

  // --- as shipped
  await open('/app', { guest: true })
  await says(/LIFE LINE 360/)
  await shot('user-splash')
  ok('original splash', /SINCE 2026/.test(await text()) && /Healthcare, one tap away/.test(await text()))
  await says(/Doctors you can trust/)
  ok('original welcome slides', (await b.evaluate(broken)).length === 0, await b.evaluate(broken))
  await open('/app', { guest: true, onboarded: true })
  await says(/Log in or sign up/)
  ok('original login', /Enter your mobile number\. We’ll send/.test(await text()) && /By continuing you agree/.test(await text()))
  await open('/app')
  await says(/Popular health checkups/)
  let t = await text()
  ok('original home', /Lifeline\s+360/.test(t) && /HEALTHCARE/.test(t) && ['Hospitals', 'Order medicines', 'Lab tests', 'Nursing care', 'Ambulance', 'Blood bank', 'Membership', '24/7', 'Emergency ambulance'].every((w) => t.includes(w)), t)
  await shot('user-home-original')

  // --- everything changed in the admin panel
  const tiles = saved['user.home.tiles']
  const quick = saved['user.home.quick']
  await put({
    'user.brand.name': 'Arogya Care', 'user.brand.tag': 'FAMILY HEALTH',
    'user.splash.title': 'AROGYA', 'user.splash.tagline': 'Care for every home', 'user.splash.background': '#0B3B3A', 'user.splash.titleColor': '#FFFFFF',
    'user.welcome.slides': [{ id: 'one', image: 'builtin:user/svc-nurse.jpg', title: 'Nurses in an hour', text: 'Only in your city.' }],
    'user.login.title': 'Namaste', 'user.login.image': 'builtin:user/banner-family.jpg',
    'user.home.search': 'What do you need today?', 'user.home.checkups': 'Checkups for you',
    'user.home.tiles': [{ ...tiles[2], title: 'Blood tests', background: '#20304F' }, { ...tiles[0], on: false }, tiles[1], tiles[3]],
    'user.home.quick': quick.map((q) => (q.id === 'ambulance' ? { ...q, badge: 'FREE' } : q)),
    'user.sos.title': 'Call an ambulance',
    'user.lab.title': 'Tests without travel', 'user.nursing.title': 'Nurses who care', 'user.nursing.points': ['Police verified'],
    'user.membership.title': 'One card for everyone', 'user.membership.note': 'Prices include tax.',
    'user.empty': saved['user.empty'].map((e) => (e.id === 'cart' ? { ...e, title: 'Nothing in the bag', image: 'builtin:user/svc-meds.jpg' } : e)),
    'user.support.phone': '1800 200 300', 'user.support.whatsapp': '98765 43210', 'user.support.hours': 'Open all day, every day', 'user.about.text': 'We are Arogya.',
  })
  const places = ['doctor', 'medicine', 'lab', 'nursing', 'blood', 'hospital', 'membership']
  for (const placement of places) {
    const r = await call('POST', '/admin/banners', { title: `Poster on ${placement}`, apps: ['user'], placement, style: 'photo', imageUrl: 'builtin:user/banner-family.jpg', background: '#FFEFC2', linkType: 'none' }, admin)
    if (r.s !== 201) throw new Error(`banner refused: ${JSON.stringify(r.b)}`)
    posters.push(r.b.data.id)
  }
  await sleep(300)

  await open('/app', { guest: true })
  await says(/AROGYA/)
  await shot('user-splash-changed')
  ok('splash changed', /Care for every home/.test(await text()))
  await says(/Nurses in an hour/)
  ok('one slide only, so it says Get started', /Get started/.test(await text()) && !/Doctors you can trust/.test(await text()))
  await open('/app', { guest: true, onboarded: true })
  await says(/Namaste/)
  await shot('user-login-changed')
  ok('login changed, with the photo and name', /Arogya\s+Care/.test(await text()) && (await b.evaluate(`document.images.length`)) >= 1)
  await open('/app')
  await says(/Checkups for you/)
  t = await text()
  ok('home changed', ['FAMILY HEALTH', 'What do you need today?', 'Blood tests', 'FREE', 'Call an ambulance'].every((w) => t.includes(w)) && t.indexOf('Blood tests') < t.indexOf('Order medicines'), t)
  ok('hidden tile is gone', !/\nHospitals\n/.test(t), t)
  await shot('user-home-changed')

  const screens = [['doctor', 'find-doctor'], ['medicine', 'medicine-store'], ['lab', 'lab-home', /Tests without travel/], ['nursing', 'nursing-home', /Nurses who care/], ['blood', 'blood-request'], ['hospital', 'hospital-home']]
  for (const [placement, path, re] of screens) {
    await b.goto(`${B}/app/${path}`)
    const seen = await says(new RegExp(`Poster on ${placement}`)).catch(() => false)
    const wide = await b.evaluate('document.documentElement.scrollWidth - innerWidth')
    ok(`${placement} screen shows its poster${re ? ' and new heading' : ''}`, seen && (!re || re.test(await text())) && wide <= 1, [path, wide, await b.evaluate('location.pathname'), (await text()).slice(0, 200)])
    await shot(`user-${placement}-changed`)
  }
  await b.goto(`${B}/app/membership`)
  await says(/Poster on membership/).catch(() => {})
  t = await text()
  ok('membership changed', ['Poster on membership', 'Prices include tax.'].every((w) => t.includes(w)) && /One card for\s+everyone|One card\s+for everyone/.test(t), [await b.evaluate('location.pathname'), t.slice(0, 400)])
  await shot('user-membership-changed')

  await b.goto(`${B}/app/cart`)
  await says(/Nothing in the bag/)
  ok('empty cart changed, with a picture', await b.evaluate(`[...document.images].some((i) => i.offsetParent && i.naturalWidth)`))
  await shot('user-cart-empty')

  await b.goto(`${B}/app/help`)
  await says(/How do I cancel a booking/)
  ok('help shows the hours and the questions', /Open all day, every day/.test(await text()))
  await b.evaluate(`window.__opened = []; window.open = (u) => (window.__opened.push(u), null); document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a) { window.__opened.push(a.href); e.preventDefault() } }, true)`)
  ok('chat button is there', (await press(/^Chat$/)) === 'ok')
  await sleep(200)
  const went = await b.evaluate('[window.__opened, location.href]')
  ok('chat opens WhatsApp with the country code', JSON.stringify(went).includes('wa.me/919876543210'), went)
  for (const [kind, re] of [['terms', /Using our services|Terms/], ['privacy', /Information we collect/], ['about', /We are Arogya\./]]) {
    await b.goto(`${B}/app/legal?kind=${kind}`)
    ok(`${kind} page opens`, await says(re).catch(() => false), [await b.evaluate('location.pathname'), (await text()).slice(0, 200)])
  }
  ok('no page errors', !(await b.evaluate('window.__errs')).length, await b.evaluate('window.__errs'))

  // --- maintenance
  await put({ 'app.user.maintenance': true, 'app.user.maintenanceMessage': 'Back at 6 PM.' })
  await b.goto(`${B}/app`)
  await says(/Back at 6 PM\./)
  ok('maintenance covers the app', !/Checkups for you/.test(await text()))
  await shot('user-maintenance')
  await put({ 'app.user.maintenance': false })
  await press(/^Try again$/)
  ok('“Try again” opens the app once it is over', await says(/Checkups for you/).catch(() => false), await text())
} catch (err) {
  await shot('user-failed')
  ok('finished', false, err.message)
} finally {
  for (const id of posters) await call('DELETE', `/admin/banners/${id}`, undefined, admin)
  if (changed.size) await call('PATCH', '/admin/content', { values: Object.fromEntries([...changed].map((k) => [k, saved[k]])) }, admin)
  await b.close()
}
console.log(failures ? `\n${failures} FAILED` : '\nAll User app content checks passed')
process.exit(failures ? 1 : 0)
