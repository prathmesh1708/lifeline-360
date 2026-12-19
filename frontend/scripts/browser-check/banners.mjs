/**
 * Browser check: home banners on /app follow the admin panel, and nothing in
 * them is cut off on small, usual and large phones.
 * Start the API (5097) and site (5197) as described in call-screens.mjs, then:
 *   cd frontend && node scripts/browser-check/banners.mjs
 */
import { writeFileSync } from 'node:fs'
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const SHOTS = process.env.SHOTS || ''
const PHONE = '9811100044'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500)}`)
  if (!pass) failures++
}
const api = async (method, path, body) => (await fetch(`${ORIGIN}/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).json()
await api('POST', '/auth/otp/send', { phone: `+91${PHONE}`, app: 'user' })
const { accessToken, refreshToken } = (await api('POST', '/auth/otp/verify', { phone: `+91${PHONE}`, app: 'user', code: '123456' })).data

const b = await launch(Number(process.env.CDP_PORT) || 9341)
const size = (width, height = 860) => b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: width < 600 })
const shot = async (name) => {
  if (!SHOTS) return
  const { data } = await b.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(data, 'base64'))
}
const waitFor = async (expr, label, ms = 10000) => {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(200)) if (await b.evaluate(`!!(${expr})`).catch(() => false)) return true
  throw new Error(`timed out waiting for ${label}; page said: ${(await b.evaluate('document.body.innerText')).slice(0, 600)}`)
}
try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `localStorage.setItem('ll.user.session.v1', ${JSON.stringify(JSON.stringify({ accessToken, refreshToken }))});
      localStorage.setItem('lifeline360.user.v1', ${JSON.stringify(JSON.stringify({ onboarded: true, user: { phone: PHONE, name: 'Meera Shah', gender: 'Female', dob: '1980-01-01', bloodGroup: 'O+', email: '' } }))});
      window.__errs = []; addEventListener('error', (e) => window.__errs.push(e.message)); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason)));`,
  })
  /** Every piece of text and the button must sit fully inside its banner. */
  const fits = `(() => [...document.querySelectorAll('[aria-label^="Family"],[aria-label^="One membership"],[aria-label^="Lab tests at home"]')].filter((e) => e.querySelector('img')).map((card) => {
    const c = card.getBoundingClientRect();
    const worst = Math.max(...[...card.querySelectorAll('span,div')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => e.getBoundingClientRect().bottom - c.bottom));
    return { label: card.getAttribute('aria-label'), h: Math.round(c.height), spill: Math.round(worst) } }))()`

  await size(375)
  await b.goto(`${B}/app`)
  await waitFor(`/whole family/.test(document.body.innerText)`, 'the family banner')
  const notNow = () => b.evaluate(`[...document.querySelectorAll('button')].find((e) => e.innerText.trim() === 'Not now')?.click()`)
  await notNow()
  for (const w of [320, 375, 430]) {
    await size(w)
    await sleep(500)
    const cards = await b.evaluate(fits)
    ok(`banners fit at ${w} px`, cards.length >= 2 && cards.every((c) => c.spill <= -10), cards)
    await shot(`app-home-${w}`)
  }

  // --- an admin edits it
  await size(1280, 900)
  await b.goto(`${B}/admin/login`)
  const type = (label, value) => b.evaluate(`(() => { const l = [...document.querySelectorAll('label')].filter((x) => x.offsetParent).find((x) => x.textContent.trim() === ${JSON.stringify(label)}); const el = document.getElementById(l?.htmlFor); if (!el) return 'no field ${label}';
    Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return 'ok' })()`)
  const press = (re, scope = 'document') => b.evaluate(`(() => { const el = [...${scope}.querySelectorAll('button,a')].filter((e) => e.offsetParent).find((e) => ${re}.test((e.getAttribute('aria-label') || e.innerText).trim())); if (!el) return 'not found'; el.click(); return 'ok' })()`)
  if (!(await b.evaluate(`/admin\\/dashboard/.test(location.pathname)`))) {
    await waitFor(`document.querySelector('input[type=password]')`, 'the sign-in form')
    await b.evaluate(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) };
      set(document.querySelector('input[type=email]'), 'admin@lifeline360.in'); set(document.querySelector('input[type=password]'), 'Admin@123456'); document.querySelector('button[type=submit]').click() })()`)
    await waitFor(`!/login/.test(location.pathname)`, 'the dashboard')
  }
  await b.goto(`${B}${process.env.BANNERS_PATH || '/admin/app-settings?app=user&section=banners'}`)
  await waitFor(`/whole family/.test(document.body.innerText)`, 'the banner list')
  await shot('admin-banner-list')
  ok('opens the editor', (await press('/^Edit One membership/')) === 'ok')
  await waitFor(`document.querySelector('[data-testid=banner-preview]')`, 'the preview')
  const long = 'One membership for every single person in'
  ok('title typed', (await type('Title', long)) === 'ok')
  await type('Button text', 'See all plans')
  await sleep(300)
  const preview = await b.evaluate(`document.querySelector('[data-testid=banner-preview]').innerText`)
  ok('preview follows the typing', preview.includes(long) && preview.includes('See all plans'), preview)
  const spill = await b.evaluate(`(() => { const p = document.querySelector('[data-testid=banner-preview]'); const card = p.firstElementChild.getBoundingClientRect(); return Math.max(...[...p.querySelectorAll('span,div')].filter((e) => !e.children.length && e.textContent.trim()).map((e) => e.getBoundingClientRect().bottom - card.bottom)) })()`)
  ok('a four-line title still shows its button', spill <= -10, String(spill))
  await shot('admin-banner-editor')

  // a 3000 px photo is shrunk and uploaded
  const upload = await b.evaluate(`(async () => { const c = document.createElement('canvas'); c.width = 3000; c.height = 1500; const x = c.getContext('2d'); for (let i = 0; i < 4000; i++) { x.fillStyle = 'hsl(' + (i * 7) % 360 + ' 70% 60%)'; x.fillRect((i * 37) % 3000, (i * 91) % 1500, 90, 60) }
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95)); const dt = new DataTransfer(); dt.items.add(new File([blob], 'holiday.jpg', { type: 'image/jpeg' }));
    const input = document.querySelector('dialog[open] input[type=file]'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); return blob.size })()`)
  await waitFor(`[...document.querySelectorAll('[data-testid=banner-preview] img')].some((i) => i.src.includes('/public/media/') && i.naturalWidth)`, 'the uploaded photo in the preview')
  const stored = await b.evaluate(`(async () => { const i = document.querySelector('[data-testid=banner-preview] img'); const r = await fetch(i.src); return { w: i.naturalWidth, type: r.headers.get('content-type'), size: (await r.blob()).size } })()`)
  ok('a large photo is shrunk before upload', stored.w === 1600 && stored.type === 'image/webp' && stored.size < upload, { upload, stored })
  await press('/^Save banner$/', `document.querySelector('dialog[open]')`)
  await waitFor(`/Changes saved/.test(document.body.innerText)`, 'the saved notice')

  // --- and the app follows
  await size(375)
  await b.goto(`${B}/app`)
  await waitFor(`/See all plans/.test(document.body.innerText)`, 'the edited banner in the app', 30000)
  ok('the app shows the edited banner', await b.evaluate(`document.body.innerText.includes(${JSON.stringify(long)})`))
  await notNow()
  await sleep(600)
  await shot('app-home-edited')
  ok('the new button opens the plans', (await b.evaluate(`(() => { const el = document.querySelector('[aria-label^="One membership for every"]'); el?.click(); return !!el })()`)) && (await waitFor(`/plan/i.test(document.body.innerText) && /₹/.test(document.body.innerText)`, 'the plans screen')))
  ok('no page errors', (await b.evaluate('window.__errs.length')) === 0, await b.evaluate('JSON.stringify(window.__errs)'))
} catch (e) {
  ok('ran to the end', false, e.message)
  await shot('failed')
} finally {
  b.close()
}
console.log(failures ? `\n${failures} FAILED` : '\nAll banner checks passed')
process.exit(failures ? 1 : 0)
