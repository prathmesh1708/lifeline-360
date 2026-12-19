/**
 * Browser check: location off → told to turn it on; on → only hospitals nearby,
 * a search reaches every hospital, and a hospital shows its road route.
 * Start the API (with GOOGLE_MAPS_API_KEY) and site as in call-screens.mjs.
 *   node scripts/browser-check/location.mjs
 */
import { writeFileSync } from 'node:fs'
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const CUSTOMER = '98' + String(Date.now()).slice(-8)
const AT = { lat: 28.6315, lng: 77.2167 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(detail).replace(/\n/g, ' | ').slice(0, 500)}`)
  if (!pass) failures++
}
const api = async (method, path, body, token) => {
  const r = await fetch(`${ORIGIN}/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  return { s: r.status, b: await r.json().catch(() => ({})) }
}
const signIn = async (phone, app, role) => {
  await api('POST', '/auth/otp/send', { phone: `+91${phone}`, app, role })
  const r = await api('POST', '/auth/otp/verify', { phone: `+91${phone}`, app, role, code: '123456' })
  if (!r.b.data?.accessToken) throw new Error(`${app} sign-in: ${JSON.stringify(r.b)}`)
  return r.b.data
}
const cust = await signIn(CUSTOMER, 'user')
await api('PATCH', '/auth/me', { name: 'Meera Shah' }, cust.accessToken)
const b = await launch(9350)
const permit = (setting) => b.send('Browser.setPermission', { permission: { name: 'geolocation' }, setting, origin: B })
await b.send('Emulation.setGeolocationOverride', { latitude: AT.lat, longitude: AT.lng, accuracy: 10 })
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `
  localStorage.setItem('ll.user.session.v1', localStorage.getItem('ll.user.session.v1') || ${JSON.stringify(JSON.stringify({ accessToken: cust.accessToken, refreshToken: cust.refreshToken }))});
  if (!localStorage.getItem('lifeline360.user.v1')) localStorage.setItem('lifeline360.user.v1', ${JSON.stringify(JSON.stringify({ onboarded: true, user: { phone: CUSTOMER, name: 'Meera Shah', gender: 'Female', dob: '1980-01-01', bloodGroup: 'O+', email: '' } }))});
  window.__errs = [];
  addEventListener('error', (e) => window.__errs.push(e.message));
  addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason?.stack || e.reason)));
  window.gm_authFailure = () => window.__errs.push('Google Maps refused the browser key');
` })
const text = () => b.evaluate('document.body.innerText')
const waitFor = async (re, label, ms = 15000) => {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(200)) {
    const t = await text()
    if (re.test(t)) return t
  }
  throw new Error(`timed out waiting for ${label}; page said: ${(await text()).slice(0, 900)}`)
}
const tap = async (re, label) => {
  const r = await b.evaluate(`(() => {
    const el = [...document.querySelectorAll('button,[role=button],a,div[tabindex]')].reverse().find((e) => ${re}.test((e.getAttribute('aria-label') || e.innerText || '').trim()));
    if (!el) return 'not found'; el.click(); return 'ok' })()`)
  if (r !== 'ok') throw new Error(`no "${label}" control; page said: ${(await text()).slice(0, 900)}`)
}
const shown = async (re, name) => ok(name, await waitFor(re, name, 8000).then(() => true, (e) => console.log('   ' + e.message.slice(0, 500))))
const noErrors = async (who) => { const e = await b.evaluate('window.__errs'); ok(`no page errors (${who})`, e.length === 0, JSON.stringify(e)) }

const shot = async (name) => { if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${name}.png`, Buffer.from((await b.send('Page.captureScreenshot')).data, 'base64')) }

const type = (v) => b.evaluate(`(() => { const el = [...document.querySelectorAll('input')].filter((e) => e.offsetParent && /hospital, area/i.test(e.placeholder)).pop(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input', { bubbles: true })) })()`.replace('${v}', v))

try {
  await permit('denied')
  await b.goto(`${B}/app`)
  await shown(/Turn on your location/, 'location off: a popup asks to turn it on'); await shot('loc-popup')
  await tap('/^Turn on$/', 'Turn on'); await shown(/set Location to Allow/, 'and says how'); await tap('/^OK$/i', 'OK'); await sleep(400)
  await shown(/Location is off/, 'a notice stays on the home screen')
  await tap('/^Hospitals\\b/', 'Hospitals'); await shown(/Where are you\?/, 'no made-up "nearby" list without a location'); await shot('loc-off')
  await permit('granted')
  await shown(/[1-9]\d* hospitals? nearby/, 'switching it on fills the list by itself'); await sleep(2500)
  let t = await text(); ok('the list is Delhi only', !/Bengaluru|Mumbai|Indore|Pune/.test(t.slice(t.indexOf('nearby'))), t.slice(t.indexOf('nearby'), t.indexOf('nearby') + 600))
  await shown(/More hospitals near you/, 'with more hospitals from Google Maps'); await shot('loc-on')
  await type('Manipal'); await shown(/[1-9]\d* hospitals? found[\s\S]*Manipal/, 'a search reaches hospitals in any city'); await shown(/More from Google Maps/, 'and Google’s'); await shot('loc-search')
  await type(''); await shown(/[1-9]\d* hospitals? nearby/, 'clearing it returns to nearby'); await sleep(600)
  await b.evaluate(`[...document.querySelectorAll('[role=button]')].filter((e) => e.offsetParent && /Ayushman accepted/.test(e.innerText))[0].click()`)
  await shown(process.env.NO_ROUTES ? /About [\d.]+ km in a straight line/ : /[\d.]+ km · \d+ min drive/, process.env.NO_ROUTES ? 'without the Routes API it says the distance is an estimate' : 'the hospital shows the real driving distance and time')
  await b.evaluate(`[...document.querySelectorAll('*')].filter((e) => e.offsetParent && e.innerText === 'Directions').pop()?.scrollIntoView({ block: 'center' })`); await sleep(4000); await shot(process.env.NO_ROUTES ? 'loc-estimate' : 'loc-route')
  await noErrors('customer')

  // ---- an ambulance driver going online with location off
  const d = await signIn('9800000002', 'driver', 'driver')
  await permit('denied')
  await b.evaluate(`localStorage.setItem('driver/driver/ll.driver.session.v1', ${JSON.stringify(JSON.stringify({ accessToken: d.accessToken, refreshToken: d.refreshToken }))}); localStorage.setItem('driver/driver/@lifeline360_driver_store_v2', ${JSON.stringify(JSON.stringify({ session: { isLoggedIn: true, role: 'driver', phone: '9800000002' } }))})`)
  await b.goto(`${B}/driver/ambulance`); await waitFor(/Offline/i, 'driver home', 20000); await sleep(800)
  await tap('/^Online$/i', 'Online'); await shown(/Turn on your location/, 'a driver going online is told to turn location on'); await shot('loc-driver')
  ok('and is not put online without it', (await api('GET', '/driver/state', undefined, d.accessToken)).b.data?.presence?.online !== true)
} catch (e) {
  console.error('ERROR ' + e.message)
  failures++
  await shot('error-location').catch(() => {})
} finally {
  b.close()
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED')
process.exit(failures ? 1 : 0)
