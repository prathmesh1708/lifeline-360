/**
 * Browser check: how long the driver waits between finishing the
 * "SWIPE TO ACCEPT" gesture and the app actually moving to the trip screen.
 *
 * It splits that wait into the three places it can be spent, so a slow swipe
 * can be pinned on one of them instead of guessed at:
 *
 *   gesture end → request sent     (time the UI sits on the gesture itself)
 *   request sent → response        (the server)
 *   response → trip screen shown   (React re-render and navigation)
 *
 *   # 1. a local API on 5097 with a scratch database and a dev OTP
 *   cd backend && NODE_ENV=test MONGODB_URI=mongodb://127.0.0.1:27017/ll_swipe_check \
 *     PORT=5097 OTP_DEV_CODE=123456 OTP_RESEND_AFTER_SECONDS=0 SMS_PROVIDER=console \
 *     PAYMENT_PROVIDER=mock PUSH_PROVIDER=none CLIENT_URL=http://localhost:5197 \
 *     node src/scripts/seed.js && node tests/api/drivers.setup.mjs && node src/server.js
 *   # 2. the site, pointed at it
 *   cd frontend && VITE_API_PROXY_TARGET=http://localhost:5097 npx vite --port 5197 --bypass-lock
 *   # 3. this check
 *   node scripts/browser-check/swipe-latency.mjs
 */
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const API = process.env.API || 'http://localhost:5097/api/v1'
const DRIVER = process.env.DRIVER_PHONE || '9800000001'
const CUSTOMER = process.env.CUSTOMER_PHONE || '9811100011'
const OTP = process.env.OTP_DEV_CODE || '123456'
// Asha Near sits beside this pickup, so she is the first ALS offered.
const DRIVER_AT = { lat: 28.6325, lng: 77.2177 }
const PICKUP = { lat: 28.6315, lng: 77.2167 }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* ------------------------------------------------------------- the API */

async function api(method, path, body, token) {
  const r = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const b = await r.json().catch(() => ({}))
  return { s: r.status, b }
}

async function signInApi(phone, app, role) {
  await api('POST', '/auth/otp/send', { phone: `+91${phone}`, app })
  const r = await api('POST', '/auth/otp/verify', { phone: `+91${phone}`, code: OTP, app, ...(role ? { role } : {}) })
  if (!r.b?.data?.accessToken) throw new Error(`${app} sign-in failed: ${JSON.stringify(r.b).slice(0, 300)}`)
  return r.b.data.accessToken
}

/* --------------------------------------------------------- the browser */

const b = await launch()
// The app asks for a position as soon as the driver goes online; a headless
// Chrome has none, and a CDP emulation override dies with the session.
await b.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    navigator.geolocation = {
      getCurrentPosition: (ok) => ok({ coords: { latitude: ${DRIVER_AT.lat}, longitude: ${DRIVER_AT.lng}, accuracy: 8 }, timestamp: Date.now() }),
      watchPosition: (ok) => { ok({ coords: { latitude: ${DRIVER_AT.lat}, longitude: ${DRIVER_AT.lng}, accuracy: 8 }, timestamp: Date.now() }); return 1 },
      clearWatch: () => {},
    };
    // Every fetch is timestamped so the check can tell the gesture, the
    // network and the re-render apart.
    window.__calls = [];
    const real = window.fetch;
    window.fetch = function (...args) {
      const url = String(args[0]);
      const rec = { url, start: performance.now(), end: null };
      window.__calls.push(rec);
      return real.apply(this, args).then(
        (r) => { rec.end = performance.now(); return r },
        (e) => { rec.end = performance.now(); rec.failed = true; throw e },
      );
    };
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
  throw new Error(`timed out waiting for ${label}; page said:\n${(await text()).slice(0, 600)}`)
}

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

/** Both screens stay mounted in the navigator, so fields are found by placeholder. */
const typeInto = (placeholder, value) =>
  b.evaluate(`(() => {
    const el = [...document.querySelectorAll('input')].find((e) => (e.placeholder || '').toLowerCase().includes(${JSON.stringify(placeholder.toLowerCase())}));
    if (!el) return 'no field ' + ${JSON.stringify(placeholder)} + ' among: ' + [...document.querySelectorAll('input')].map((e) => e.placeholder).join('|');
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return 'ok';
  })()`)

const clickText = (label) =>
  b.evaluate(`(() => {
    const el = [...document.querySelectorAll('button,[role=button],a,div[tabindex]')]
      .reverse()
      .find((e) => e.innerText.trim().toLowerCase().includes(${JSON.stringify(label.toLowerCase())}));
    if (!el) return 'not found';
    el.click();
    return 'clicked';
  })()`)

/* ------------------------------------------------------------ the swipe */

/**
 * Drags the knob across the track with real pointer events and reports, in
 * page time, when the gesture ended and when the trip screen appeared.
 */
const doSwipe = () =>
  b.evaluate(`(async () => {
    const el = [...document.querySelectorAll('*')]
      .find((e) => /SWIPE TO ACCEPT/i.test(e.innerText || '') && e.getBoundingClientRect().height > 40 && e.getBoundingClientRect().height < 90);
    if (!el) return { error: 'no swipe track found' };
    const r = el.getBoundingClientRect();
    const y = r.top + r.height / 2;
    const x0 = r.left + 28;
    const x1 = r.right - 20;
    const pe = (type, x) => el.dispatchEvent(new PointerEvent(type, {
      pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true,
      clientX: x, clientY: y, pageX: x, pageY: y, buttons: type === 'pointerup' ? 0 : 1,
    }));
    el.setPointerCapture = () => {};
    pe('pointerdown', x0);
    // ~16 ms a step: the same rate a finger produces. Each step is timed, so a
    // knob that cannot keep up with the finger shows as a long frame here.
    const frames = [];
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      const t = performance.now();
      pe('pointermove', x0 + ((x1 - x0) * i) / steps);
      await new Promise((r) => requestAnimationFrame(r));
      frames.push(Math.round((performance.now() - t) * 10) / 10);
    }
    window.__calls.length = 0;
    const gestureEnd = performance.now();
    pe('pointerup', x1);

    // When does the driver actually see the trip screen?
    let shown = null;
    const deadline = performance.now() + 15000;
    while (performance.now() < deadline) {
      if (/NAVIGATE|ARRIVED AT PICKUP|PATIENT ON BOARD|Trip in progress/i.test(document.body.innerText)) { shown = performance.now(); break }
      await new Promise((r) => setTimeout(r, 10));
    }
    const isAccept = (c) => /\\/offers\\/[^/]+\\/accept/.test(c.url);
    // The trip screen can appear before the fetch promise has settled, which
    // would leave the server's share of the wait unmeasured.
    for (let i = 0; i < 300 && !window.__calls.find((c) => isAccept(c) && c.end); i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    const accept = window.__calls.find(isAccept);
    return {
      gestureEnd,
      frames,
      shown,
      requestSent: accept ? accept.start : null,
      responseAt: accept ? accept.end : null,
      calls: window.__calls.map((c) => ({ url: c.url.replace(/^.*\\/api\\/v1/, ''), at: Math.round(c.start - gestureEnd), took: c.end ? Math.round(c.end - c.start) : null })),
    };
  })()`)

/* -------------------------------------------------------------- the run */

let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + detail}`)
  if (!pass) failures++
}

try {
  // Driver signs in through the real UI and goes online.
  await b.goto(`${B}/driver/ambulance`)
  // /driver offers both of the app's logins; this check is the ambulance one.
  if (/Which login are you signing in with/i.test(await text())) {
    await clickText('Ambulance driver')
    await sleep(800)
  }
  await waitFor(/Mobile Number/i, 'driver phone screen')
  await type(0, DRIVER)
  await clickText('get otp')
  await waitFor(/Enter OTP Code/i, 'otp screen')
  await typeInto('6-digit OTP', OTP)
  await sleep(400)
  await clickText('verify & proceed')
  await sleep(2000)
  const home = await waitFor(/Go Online|You're Online|Online/i, 'driver home')
  ok('driver signed in and reached the home screen', true)

  void home
  // Duty status is a two-segment radio group, not a button labelled "Go online".
  const went = await b.evaluate(`(() => {
    const el = document.querySelector('[role=radio][aria-label="Online"]');
    if (!el) return 'no Online segment';
    el.click();
    return 'clicked';
  })()`)
  ok('tapped the Online segment of the duty switch', went === 'clicked', went)
  await waitFor(/GPS signal active/i, 'driver online', 15000)
  await sleep(1200)
  // Read the driver's own state through the session the browser already holds,
  // rather than a second sign-in (which would consume another dev OTP).
  const st = await b.evaluate(`(async () => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('ll.driver.session.v1'));
    const t = JSON.parse(localStorage.getItem(key)).accessToken;
    const r = await fetch('/api/v1/driver/state', { headers: { Authorization: 'Bearer ' + t } });
    return JSON.stringify((await r.json()).data);
  })()`)
  ok('driver is online with a position', JSON.parse(st)?.presence?.online === true, String(st).slice(0, 200))

  // A customer books an ambulance, so an offer lands on the driver's phone.
  const custToken = await signInApi(CUSTOMER, 'user')
  const bk = await api(
    'POST',
    '/app/ambulance/bookings',
    { ambulanceType: 'als', hospital: 'kalindi-care', pickup: { address: 'Block A, Connaught Place', location: PICKUP } },
    custToken,
  )
  ok('customer booking created', bk.s === 201, JSON.stringify(bk.b).slice(0, 300))

  await waitFor(/SWIPE TO ACCEPT/i, 'incoming request modal')
  ok('the offer reached the driver app', true)

  const m = await doSwipe()
  if (m.error) throw new Error(m.error)

  const gestureToRequest = m.requestSent == null ? null : Math.round(m.requestSent - m.gestureEnd)
  const server = m.responseAt == null ? null : Math.round(m.responseAt - m.requestSent)
  const renderAfter = m.shown == null || m.responseAt == null ? null : Math.round(m.shown - m.responseAt)
  const total = m.shown == null ? null : Math.round(m.shown - m.gestureEnd)

  console.log('\n── where the wait after the swipe goes')
  console.log(`  gesture end → accept sent    ${gestureToRequest} ms`)
  console.log(`  accept sent → response       ${server} ms`)
  console.log(`  response → trip screen       ${renderAfter} ms`)
  console.log(`  total felt delay             ${total} ms`)
  console.log('  calls after the gesture:', JSON.stringify(m.calls))
  const worst = Math.max(...m.frames)
  console.log(`\n── the drag itself (ms a frame, ${m.frames.length} moves)`)
  console.log('  ' + m.frames.join('  '))
  ok('the knob keeps up with the finger (no frame over 32 ms)', worst <= 32, `worst frame ${worst} ms`)

  ok('the trip screen appears at all', m.shown != null, 'the app never left the request screen')
  ok('the swipe feels immediate (under 400 ms)', total != null && total < 400, `${total} ms`)
} catch (e) {
  console.error('ERROR ' + e.message)
  failures++
} finally {
  b.close()
}

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED')
process.exit(failures ? 1 : 0)
