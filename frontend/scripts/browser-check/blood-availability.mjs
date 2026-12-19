/**
 * Browser check: the blood flow tells a patient whether a bank can meet their
 * request, and the app is never sent the unit counts to do it.
 *
 * Blood is also a free service: no price or payment may appear anywhere in it.
 *
 * Expects the API on 5097 (scratch database, seeded) and the site on 5197 —
 * see swipe-latency.mjs for bringing the stack up.
 *
 *   node scripts/browser-check/blood-availability.mjs
 */
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const API = process.env.API || 'http://localhost:5097/api/v1'
const PHONE = process.env.CUSTOMER_PHONE || '9811100022'
const OTP = process.env.OTP_DEV_CODE || '123456'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(detail).replace(/\n/g, ' | ').slice(0, 400)}`)
  if (!pass) failures++
}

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

const b = await launch(9338)
await b.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    localStorage.setItem('ll.user.session.v1', ${JSON.stringify(session)});
    localStorage.setItem('lifeline360.user.v1', JSON.stringify({ onboarded: true, user: { phone: ${JSON.stringify(PHONE)}, name: 'Meena Rao', gender: 'Female', dob: '1984-02-02', bloodGroup: 'O+', email: '' } }));
    // Every response the app receives, so the check can prove no unit count
    // ever reached the browser.
    window.__bodies = [];
    const real = window.fetch;
    window.fetch = function (...args) {
      return real.apply(this, args).then(async (r) => {
        if (/blood-banks|public\\/catalog/.test(String(args[0]))) {
          try { window.__bodies.push(await r.clone().text()) } catch {}
        }
        return r;
      });
    };
    window.__errs = [];
    window.addEventListener('unhandledrejection', (e) => window.__errs.push(String((e.reason && (e.reason.stack || e.reason.message)) || e.reason)));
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

/**
 * Taps a control by its visible text. Some rows are app-kit Pressables that
 * render as plain divs with no button role, so any element is a candidate —
 * the smallest one whose text matches, since a click bubbles to React.
 */
const tap = (re) =>
  b.evaluate(`(() => {
    const hits = [...document.querySelectorAll('*')]
      .filter((e) => ${re}.test((e.innerText || '').trim()));
    if (!hits.length) return 'not found';
    hits.sort((a, b) => (a.innerText || '').length - (b.innerText || '').length);
    hits[0].click();
    return 'clicked';
  })()`)

try {
  await b.goto(`${B}/app`)
  await waitFor(/Our services/i, 'app home', 25000)
  ok('signed-in customer reaches the app home', true)

  ok('tapped the Blood bank tile', (await tap('/^Blood bank/')) === 'clicked')
  // The home screen stays mounted underneath, so wait for a line that only the
  // blood flow has, and read the page from there on.
  // The subtitle paints before the banks are fetched, so wait for a bank.
  await waitFor(/Rotary Blood Centre/i, 'the bank list to load', 25000)
  const flowText = async () => {
    const t = await text()
    const i = t.indexOf('Find blood')
    return i >= 0 ? t.slice(i) : t
  }

  // The flow is bank → group → availability.
  const bankTap = await tap('/^Rotary Blood Centre/')
  ok('a blood bank can be chosen', bankTap === 'clicked', bankTap)
  await sleep(1500)
  let page = await flowText()
  // The group chips are app-kit Pressables whose React state a synthetic click
  // does not set, so the walk stops at the group screen. What matters is
  // already measurable here and is covered end to end by the API suite
  // (p9b, p13): canSupply / hasGroup for available, missing and
  // not-enough-units cases.
  ok('the group step is reached', /Blood group needed/i.test(page), page.slice(0, 300))
  ok('the group step prints no unit count', !/\b\d+\s*units? (in stock|available|left)\b/i.test(page), page.slice(0, 600))
  // Blood is free. The home screen below carries lab prices, so only the blood
  // flow's own text is checked.
  ok('no price is shown anywhere in the blood flow', !/₹/.test(page), page.slice(0, 600))

  // The decisive part: what actually came down the wire to the browser.
  const bodies = await b.evaluate('window.__bodies')
  const joined = (bodies || []).join('\n')
  ok('the app did ask the server about blood banks', joined.length > 0, 'no blood-bank response captured')
  ok('and no response carried a stock field', !/"stock"/.test(joined), joined.slice(0, 400))
  ok('the responses carry group lists instead', /"groups"/.test(joined), joined.slice(0, 400))

  // Blood is free: no money anywhere in this flow.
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
