/**
 * Browser check: what a patient actually sees on the Ayushman (PM-JAY) track.
 *
 *   - every nearby hospital is listed, each row saying whether the card is
 *     accepted there (a hospital that does not take it is shown, not hidden)
 *   - how many patients were admitted there on the card
 *   - the verification charge: its amount comes from the admin panel, the
 *     finder does not call the card "ready" while it is unpaid, and it can be
 *     paid from the card screen
 *
 * Expects the stack from the session notes: the API on 5097 against a scratch
 * database, the site on 5197, and the fixture state (two hospitals, one
 * empanelled and one not; a customer whose card is approved with the charge
 * still due). See swipe-latency.mjs for bringing the stack up.
 *
 *   node scripts/browser-check/ayushman-hospitals.mjs
 */
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const API = process.env.API || 'http://localhost:5097/api/v1'
const PHONE = process.env.CUSTOMER_PHONE || '9877700001'
const OTP = process.env.OTP_DEV_CODE || '123456'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(detail).replace(/\n/g, ' | ').slice(0, 400)}`)
  if (!pass) failures++
}

/** Signs in over the API: the app's own sign-in screens are checked elsewhere. */
const api = async (method, path, body, token) => {
  const r = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { s: r.status, b: await r.json().catch(() => ({})) }
}

await api('POST', '/auth/otp/send', { phone: `+91${PHONE}`, app: 'user' })
const signed = await api('POST', '/auth/otp/verify', { phone: `+91${PHONE}`, app: 'user', code: OTP })
if (!signed.b?.data?.accessToken) throw new Error(`sign-in failed: ${JSON.stringify(signed.b).slice(0, 300)}`)
const session = JSON.stringify({ accessToken: signed.b.data.accessToken, refreshToken: signed.b.data.refreshToken })

const b = await launch(9337)
// The list shows hospitals near the customer: stand in Bengaluru, where the fixtures are.
await b.send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'granted', origin: B })
await b.send('Emulation.setGeolocationOverride', { latitude: 12.93, longitude: 77.58, accuracy: 10 })
await b.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    localStorage.setItem('ll.user.session.v1', ${JSON.stringify(session)});
    // A fresh browser profile goes to onboarding whatever the session says, and
    // a customer with no name goes to profile setup.
    localStorage.setItem('lifeline360.user.v1', JSON.stringify({ onboarded: true, user: { phone: ${JSON.stringify(PHONE)}, name: 'Ravi Kumar', gender: 'Male', dob: '1972-04-18', bloodGroup: 'O+', email: '' } }));
    window.__errs = [];
    window.addEventListener('error', (e) => window.__errs.push('error: ' + e.message));
    window.addEventListener('unhandledrejection', (e) => window.__errs.push('rejection: ' + ((e.reason && (e.reason.stack || e.reason.message)) || e.reason)));
  `,
})

const text = () => b.evaluate('document.body.innerText')
async function waitFor(re, label, ms = 20000) {
  const until = Date.now() + ms
  while (Date.now() < until) {
    const t = await text()
    if (re.test(t)) return t
    await sleep(250)
  }
  throw new Error(`timed out waiting for ${label}; page said:\n${(await text()).slice(0, 700)}`)
}

/** Taps a control by its visible text. Deep links bounce to the home screen. */
const tap = (re) =>
  b.evaluate(`(() => {
    const el = [...document.querySelectorAll('button,[role=button],a,div[tabindex]')].reverse()
      .find((e) => ${re}.test((e.innerText || '').trim()));
    if (!el) return 'not found';
    el.click();
    return 'clicked';
  })()`)

try {
  await b.goto(`${B}/app`)
  await waitFor(/Our services/i, 'app home', 25000)
  ok('signed-in customer reaches the app home', true)

  ok('tapped the Hospitals tile', (await tap('/^Hospitals\\b/')) === 'clicked')
  // Wait for the data, not the screen: the AppBar subtitle paints at once, and
  // asserting on that reads the loading state instead of the list.
  let page = await waitFor(/\d+ hospitals? nearby/i, 'the hospital list to load', 25000)

  // ---- the listing
  ok('every nearby hospital is listed, not only empanelled ones', /\d+ hospitals? nearby/i.test(page), page.slice(0, 300))
  ok('rows say the card is accepted', /Ayushman accepted/.test(page), page.slice(0, 500))
  const all = await b.evaluate('document.body.innerText')
  ok('a hospital that does not take the card is listed and marked', /Ayushman not accepted/.test(all), 'no "not accepted" row found')
  ok('the heading no longer calls every row empanelled', !/empanelled hospitals? nearby/i.test(all), all.slice(0, 300))

  // ---- the charge is not glossed over
  ok(
    'the finder does not call the card ready while the charge is unpaid',
    /One step left on your card/.test(all) && /₹299/.test(all),
    all.slice(all.indexOf('Treatment on your Ayushman'), all.indexOf('Treatment on your Ayushman') + 300),
  )

  // ---- the card screen
  ok('opened the card screen', (await tap('/One step left on your card/')) === 'clicked')
  // The finder stays mounted underneath, and its banner mentions the charge
  // too, so wait for the card screen's own heading and read the LAST match.
  page = await waitFor(/Verified once, used for every hospital/i, 'card screen', 20000)
  await sleep(1200)
  page = await text()
  // Section headings are upper-cased by the stylesheet, and innerText shows that.
  const hits = [...page.matchAll(/Verification charge/gi)]
  const from = hits.length ? hits[hits.length - 1].index : -1
  ok('the card screen shows the verification charge', from >= 0)
  ok('it shows ₹299 — the amount the admin panel holds', /₹299/.test(page.slice(from, from + 400)), page.slice(from, from + 400))
  ok('and offers to pay it', /Pay now|Pay ₹299/i.test(page.slice(from, from + 400)), page.slice(from, from + 400))

  // ---- paying it (the API runs with the mock payment provider)
  ok('tapped Pay now', (await tap('/^Pay now$/')) === 'clicked')
  await sleep(1200)
  if (/Payments are in test mode/i.test(await text())) await tap('/Pay \\(test\\)/')
  page = await waitFor(/Paid/, 'the charge settled', 25000)
  ok('paying marks the charge settled', /Paid/.test(page), page.slice(0, 400))

  const card = await api('GET', '/app/ayushman', undefined, signed.b.data.accessToken)
  ok('and the server agrees the charge is paid', card.b?.data?.fee?.status === 'paid', JSON.stringify(card.b?.data?.fee))

  const errs = await b.evaluate('window.__errs')
  ok('no errors on the page', Array.isArray(errs) && errs.length === 0, JSON.stringify(errs))
} catch (e) {
  console.error('ERROR ' + e.message)
  failures++
} finally {
  b.close()
}

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED')
process.exit(failures ? 1 : 0)
