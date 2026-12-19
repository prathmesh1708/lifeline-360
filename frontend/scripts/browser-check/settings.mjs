/**
 * Browser check: Web settings and App settings in the admin panel. Opens every
 * section on a computer and a phone, edits a text, a list and a switch, and
 * checks that the saved values reach the website and apps.
 * Start the API (5097) and site (5197) as described in call-screens.mjs, then:
 *   cd frontend && node scripts/browser-check/settings.mjs
 */
import { writeFileSync } from 'node:fs'
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const SHOTS = process.env.SHOTS || ''
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}`)
  if (!pass) failures++
}
const boot = async (app) => (await (await fetch(`${ORIGIN}/api/v1/public/bootstrap?app=${app}`)).json()).data

const b = await launch(Number(process.env.CDP_PORT) || 9342)
const size = (width, height = 900) => b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })
const shot = async (name) => {
  if (!SHOTS) return
  const { data } = await b.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(data, 'base64'))
}
const waitFor = async (expr, label, ms = 10000) => {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(100)) if (await b.evaluate(`!!(${expr})`).catch(() => false)) return true
  throw new Error(`timed out waiting for ${label}; page said: ${(await b.evaluate('document.body.innerText')).slice(0, 600)}`)
}
const press = (re, scope = 'document') => b.evaluate(`(() => { const el = [...${scope}.querySelectorAll('button,a,[role=button]')].filter((e) => e.offsetParent).find((e) => ${re}.test((e.getAttribute('aria-label') || e.innerText).trim())); if (!el) return 'not found ${re}'; el.click(); return 'ok' })()`)
/** Types into the field saved under this key. */
const type = (key, value) => b.evaluate(`(() => { const el = document.querySelector('[data-field="${key}"]')?.querySelector('input:not([type=file]):not([type=color]),textarea,select'); if (!el) return 'no field ${key}';
  Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return 'ok' })()`)

try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__errs = []; addEventListener('error', (e) => window.__errs.push(e.message)); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason))); window.confirm = () => true` })
  await size(1280)
  await b.goto(`${B}/admin/login`)
  await waitFor(`document.querySelector('input[type=password]')`, 'the sign-in form')
  await b.evaluate(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) };
    set(document.querySelector('input[type=email]'), 'admin@lifeline360.in'); set(document.querySelector('input[type=password]'), 'Admin@123456'); document.querySelector('button[type=submit]').click() })()`)
  await waitFor(`!/login/.test(location.pathname)`, 'the dashboard')

  // --- every section opens, on a computer and a phone
  const SECTIONS = `[...document.querySelectorAll('nav[aria-label="Sections"] option')].map((o) => [o.value, o.textContent])`
  const pages = ['/admin/web-settings', '/admin/app-settings?app=user', '/admin/app-settings?app=driver', '/admin/app-settings?app=partner']
  const titles = {}
  for (const page of pages) {
    await b.goto(B + page)
    await waitFor(`document.querySelector('nav[aria-label="Sections"]')`, page)
    const sections = await b.evaluate(SECTIONS)
    titles[page] = sections.map(([, t]) => t)
    const bad = []
    for (const [key, title] of sections) {
      await b.evaluate(`(() => { const s = document.querySelector('nav[aria-label="Sections"] select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(key)}); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
      await sleep(60)
      // open every closed part
      await b.evaluate(`document.querySelectorAll('h3 [role=button][aria-expanded=false]').forEach((e) => e.click())`)
      await sleep(60)
      for (const width of [1280, 375]) {
        await size(width)
        await sleep(40)
        const r = await b.evaluate(`({ wide: document.documentElement.scrollWidth - innerWidth, errs: window.__errs, fields: document.querySelectorAll('[data-field]').length, table: !!document.querySelector('table') || /yet\\.|Add /.test(document.body.innerText), blankPictures: [...document.querySelectorAll('[data-field] img')].filter((i) => i.complete && !i.naturalWidth && i.offsetParent).map((i) => i.src).slice(0, 3) })`)
        if (r.wide > 1 || r.errs.length || r.blankPictures.length || !(r.fields || r.table)) bad.push([title, width, r])
      }
      await size(1280)
      if (['web_home', 'web_services', 'user_home', 'user_welcome', 'driver_login', 'partner_caretaker', 'banners', 'app_user'].includes(key)) await shot(`set-${page.split('=')[1] || 'web'}-${key}`)
    }
    ok(`${page}: ${sections.length} sections open at 1280 and 375 px`, sections.length >= 7 && !bad.length, bad)
  }
  if (process.env.LIST) console.log(titles)
  ok('old addresses lead to the new pages', await (async () => { await b.goto(`${B}/admin/app-content`); await waitFor(`/app-settings/.test(location.pathname)`, 'the redirect'); await b.goto(`${B}/admin/website`); return waitFor(`/web-settings/.test(location.pathname)`, 'the redirect') })())

  // --- a text with a mistake, then right
  await b.goto(`${B}/admin/web-settings?section=web_home`)
  await waitFor(`document.querySelector('nav[aria-label="Sections"]')`, 'the home page section')
  await press('/^Top of the page/')
  await b.evaluate(`document.querySelectorAll('h3 [role=button][aria-expanded=false]').forEach((e) => e.click())`)
  await waitFor(`document.querySelector('[data-field="web.home.hero.title"]')`, 'the heading field')
  await type('web.home.hero.title', '')
  await press('/^Save changes/')
  await waitFor(`/This can’t be empty/.test(document.body.innerText)`, 'the error by the field')
  ok('an empty heading is explained by the field', true)
  ok('heading typed', (await type('web.home.hero.title', 'Care for every home')) === 'ok')
  await press('/^Save changes/')
  await waitFor(`/Saved\\. The website/.test(document.body.innerText)`, 'saved')
  ok('the website is sent the new heading', (await boot('web')).content['web.home.hero.title'] === 'Care for every home')
  ok('"Use original" puts it back', (await press('/^Use the original: Heading/', `document.querySelector('[data-field="web.home.hero.title"]')`)) === 'ok')
  await press('/^Save changes/')
  await waitFor(`/Saved\\. The website/.test(document.body.innerText)`, 'saved')
  ok('nothing extra is sent any more', !('web.home.hero.title' in (await boot('web')).content))

  // --- a list: hide, reorder, edit, add
  await b.goto(`${B}/admin/app-settings?app=user&section=user_home`)
  await waitFor(`document.querySelector('[data-field="user.home.tiles"]')`, 'the home tiles')
  const tiles = `document.querySelector('[data-field="user.home.tiles"]')`
  await press('/^Move Lab tests up/', tiles)
  await b.evaluate(`${tiles}.querySelector('[role=switch]').click()`)
  await press('/^Save changes/')
  await waitFor(`/Saved\\. The app/.test(document.body.innerText)`, 'saved')
  let got = (await boot('user')).content['user.home.tiles']
  ok('tiles hidden and reordered', got[0].on === false && got[1].id === 'lab', got)
  await press('/^Use the original: Photo tiles/')
  await press('/^Save changes/')
  await waitFor(`!${tiles}.querySelector('[role=switch][aria-checked=false]')`, 'the original tiles')

  await b.goto(`${B}/admin/app-settings?app=user&section=user_welcome`)
  await waitFor(`document.querySelector('[data-field="user.welcome.slides"]')`, 'the slides')
  await press('/^Add slide/')
  await sleep(100)
  await press('/^Save changes/')
  await waitFor(`/This can’t be empty/.test(document.body.innerText)`, 'the new slide to ask for its photo')
  ok('a new slide opens by itself when something is missing', await b.evaluate(`!!document.querySelector('[data-field="user.welcome.slides.3.title"]')`))
  await shot('set-user-slide-error')
  await press('/^Discard/')

  // --- icon picker
  await b.goto(`${B}/admin/web-settings?section=web_services`)
  await waitFor(`document.querySelector('[data-field="web.services"]')`, 'the services')
  await b.evaluate(`document.querySelector('[data-field="web.services"] [role=button]').click()`)
  await sleep(150)
  await press('/^Change$/', `document.querySelector('[data-field="web.services.0.icon"]')`)
  await sleep(200)
  const icons = await b.evaluate(`[...document.querySelectorAll('dialog[open] li button')].map((e) => e.getAttribute('aria-label') + ':' + (e.querySelector('svg') ? 1 : 0))`)
  ok('icon picker draws every icon', icons.length >= 70 && icons.every((i) => i.endsWith(':1')), icons.filter((i) => !i.endsWith(':1')))
  await shot('set-icon-picker')
  ok('no page errors', !(await b.evaluate('window.__errs')).length, await b.evaluate('window.__errs'))
} catch (err) {
  await shot('set-failed')
  ok('finished', false, err.message)
} finally {
  await b.close()
}
console.log(failures ? `\n${failures} FAILED` : '\nAll settings checks passed')
process.exit(failures ? 1 : 0)
