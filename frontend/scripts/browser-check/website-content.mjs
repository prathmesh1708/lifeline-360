/**
 * Browser check: the website (/) shows its original words and photos, then
 * everything changed in Admin → Web settings. The sweep changes EVERY text,
 * link, photo and icon of the website to its own marker and looks for each one
 * on the pages, so a field nobody reads fails here.
 * Start the API (5097) and site (5197) as described in call-screens.mjs, then:
 *   cd frontend && node scripts/browser-check/website-content.mjs
 */
import { writeFileSync } from 'node:fs'
import { launch } from './cdp.mjs'

const B = process.env.BASE || 'http://localhost:5197'
const ORIGIN = process.env.API_ORIGIN || 'http://localhost:5097'
const SHOTS = process.env.SHOTS || ''
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const ok = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900)}`)
  if (!pass) failures++
}
const call = async (method, path, body, headers = {}) => {
  const form = body instanceof FormData
  const r = await fetch(`${ORIGIN}/api/v1${path}`, { method, headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), 'X-Requested-With': 'XMLHttpRequest', ...headers }, body: form ? body : body && JSON.stringify(body) })
  return { s: r.status, b: await r.json().catch(() => ({})), cookies: r.headers.getSetCookie() }
}
const admin = { Cookie: (await call('POST', '/admin/auth/login', { email: 'admin@lifeline360.in', password: 'Admin@123456' })).cookies.map((c) => c.split(';')[0]).join('; ') }
const { groups, values: saved } = (await call('GET', '/admin/content?module=web', undefined, admin)).b.data
const changed = new Set()
const put = async (values) => {
  Object.keys(values).forEach((k) => changed.add(k))
  const r = await call('PATCH', '/admin/content', { values }, admin)
  if (r.s !== 200) throw new Error(`settings refused: ${JSON.stringify(r.b).slice(0, 500)}`)
}
const restore = async () => {
  if (changed.size) await call('PATCH', '/admin/content', { values: Object.fromEntries([...changed].map((k) => [k, saved[k]])) }, admin)
  changed.clear()
}
const banners = []
const addBanner = async (fields) => {
  const r = await call('POST', '/admin/banners', { title: 'Banner', apps: ['web'], placement: 'home', ...fields }, admin)
  if (r.s !== 201) throw new Error(`banner refused: ${JSON.stringify(r.b)}`)
  banners.push(r.b.data.id)
}

const b = await launch(Number(process.env.CDP_PORT) || 9345)
const size = (width, height = 820) => b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })
const shot = async (name, full = false) => {
  if (!SHOTS) return
  if (full) {
    await walk()
    const [w, h] = await b.evaluate('[innerWidth, document.documentElement.scrollHeight]')
    const { data } = await b.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } })
    return writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(data, 'base64'))
  }
  const { data } = await b.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(data, 'base64'))
}
const text = () => b.evaluate('document.body.innerText')
const waitFor = async (expr, label, ms = 12000) => {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(100)) if (await b.evaluate(`!!(${expr})`).catch(() => false)) return true
  throw new Error(`timed out waiting for ${label}; at ${await b.evaluate('location.pathname')} the page said: ${(await text()).slice(0, 400)}`)
}
/** Scrolls to the bottom and back, so lazy photos load and every section appears. */
const walk = async () => {
  await b.evaluate(`(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 90)) } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 250)) })()`)
}
/** Opens a page as a first-time visitor (no remembered answer), unless `keep`. */
const open = async (path, keep = false) => {
  await b.send('Page.navigate', { url: `${B}/robots.txt` })
  await waitFor(`location.pathname === '/robots.txt' && document.readyState === 'complete'`, 'the blank page')
  if (!keep) await b.evaluate('localStorage.clear()')
  await b.goto(`${B}${path}`)
  await waitFor(`document.querySelector('h1')`, `the heading of ${path}`)
}
const links = () => b.evaluate(`[...document.querySelectorAll('a[href]')].map((a) => [a.textContent.trim(), a.getAttribute('href'), a.target])`)
const PAGES = ['/', '/services', ...saved['web.services'].map((s) => s.id).filter((id) => !['membership', 'ayushman-hospitals'].includes(id)).map((id) => `/services/${id}`), '/ayushman-hospitals', '/membership', '/partners', '/about', '/contact', '/faqs', '/privacy-policy', '/no-such-page']

try {
  await b.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__errs = []; addEventListener('error', (e) => window.__errs.push(e.message || 'failed: ' + (e.target?.src || ''))); addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason)));
      window.__failed = ''; addEventListener('error', (e) => { if (e.target?.src) window.__failed += e.target.src + ' ' }, true);
      window.__seen = ''; new MutationObserver(() => { const h = document.querySelector('h1'); if (h) window.__seen += h.textContent + '|' }).observe(document, { childList: true, subtree: true, characterData: true });`,
  })

  // --- as shipped
  for (const w of [1280, 375]) {
    await size(w)
    const bad = []
    for (const p of PAGES) {
      await open(p)
      await walk()
      const r = await b.evaluate(`({ h1: document.querySelectorAll('h1').length, wide: document.documentElement.scrollWidth - innerWidth, broken: [...document.images].filter((i) => i.complete && !i.naturalWidth && i.offsetParent).map((i) => i.src), errs: window.__errs, title: document.title, braces: /\\{\\w+\\}/.test(document.body.innerText) })`)
      if (r.h1 !== 1 || r.wide > 0 || r.broken.length || r.errs.length || !/Lifeline 360/.test(r.title) || r.braces) bad.push([p, r])
    }
    ok(`all ${PAGES.length} pages are sound at ${w} px`, !bad.length, bad)
  }
  await size(1280)
  await open('/')
  const t = await text()
  const miss = ['Care that reaches you,', 'the moment you need it.', '6 healthcare services. 1 app.', 'Find PM-JAY hospitals near you', 'When every minute counts', 'Built for trust', 'One membership, benefits', 'Questions, answered', 'Partner with Lifeline 360', 'call 112', '+91 98765 43210', 'Launching on Android and iOS'].filter((w) => !t.includes(w))
  ok('home shows its original words', !miss.length, miss)
  ok('no WhatsApp and no social icons until they are filled in', !/WhatsApp/.test(t) && !(await links()).some(([, h]) => /instagram|wa\.me/.test(h)))

  // --- brand, contact, links
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const fd = new FormData()
  fd.append('file', new Blob([PNG], { type: 'image/png' }), 'logo.png')
  const up = await call('POST', '/admin/media', fd, admin)
  const picture = up.b.data?.url
  ok('a picture uploads', /^\/api\/v1\/public\/media\//.test(picture || ''), up)
  await put({
    'brand.name': 'Care Plus', 'web.brand.logo': picture, 'web.brand.logoWithName': false, 'web.brand.favicon': picture,
    'contact.phone': '+91 90000 11111', 'contact.whatsapp': '90000 22222', 'contact.address': '12 Ring Road, Pune', 'web.contact.mapLink': 'https://maps.google.com/?q=pune',
    'emergency.number': '108', 'social.instagram': 'https://instagram.com/careplus', 'social.x': 'https://x.com/careplus',
    'app.user.androidUrl': 'https://play.google.com/store/apps/details?id=a.b', 'app.partner.iosUrl': 'https://apps.apple.com/app/id1',
    'web.home.hero.title': 'New first line', 'web.home.hero.photo': picture, 'web.home.hero.photoAlt': 'Our own photo',
    'web.home.hero.buttonLink': 'https://example.com/book', 'web.home.hero.button2': '', 'web.home.hero.shortcut': '',
  })
  await open('/')
  const l1 = await links()
  const href = (re) => l1.find(([, h]) => re.test(h))
  const look = await b.evaluate(`({ title: document.title, header: document.querySelector('header').innerText, logo: document.querySelector('header img')?.getAttribute('src'), icon: document.querySelector('link[rel=icon]').getAttribute('href'), body: document.body.innerText, hero: document.querySelector('img[alt="Our own photo"]')?.getAttribute('src'), seen: window.__seen, x: !!document.querySelector('a[href="https://x.com/careplus"] svg path') })`)
  ok('name and logo change', /^Care Plus — /.test(look.title) && look.logo === picture && !/Lifeline|Care Plus/.test(look.header.split('\n')[0]) && /© \d{4} Care Plus\./.test(look.body), look)
  ok('browser tab icon changes', look.icon === picture, look.icon)
  ok('phone, WhatsApp, address, map and emergency number change', href(/^tel:\+919000011111$/) && href(/wa\.me\/919000022222/) && href(/maps\.google/)?.[0] === '12 Ring Road, Pune' && /call 108/.test(look.body) && !/call 112/.test(look.body), l1.filter(([, h]) => /tel|wa|maps/.test(h)))
  ok('social icons appear, X with its logo', href(/instagram\.com/) && look.x)
  ok('a store link goes live, the other stays "coming soon"', /get it on\s+google play/i.test(look.body) && /coming soon on\s+ios/i.test(look.body) && href(/play\.google/)?.[2] === '_blank', look.body.slice(-900))
  ok('hero words, photo and outside link change', /New first line/.test(look.body) && look.hero === picture && href(/example\.com\/book/)?.[2] === '_blank', look.hero)
  ok('emptied button and shortcut disappear', !/Book an ambulance\n|Find PM-JAY hospitals near you/.test(look.body.slice(0, 900)))
  ok('a first-time visitor never sees the old heading flash', !/Care that reaches you/.test(look.seen), look.seen.slice(0, 200))
  await shot('web-brand')
  await open('/partners')
  ok('partner app store link shows for pharmacies', (await links()).some(([, h]) => /apps\.apple\.com/.test(h)))
  await b.evaluate(`document.getElementById('partner-tab-ambulance').click()`)
  await sleep(700)
  ok('and not for ambulance drivers', !(await b.evaluate(`!!document.querySelector('#partner-panel a[href*="apps.apple.com"]')`)))
  await size(375)
  await open('/')
  await b.evaluate(`document.querySelector('[aria-label="Open menu"]').click()`)
  await waitFor(`document.querySelector('[role=dialog] a')`, 'the phone menu')
  await sleep(500)
  await shot('web-menu-375')
  ok('phone menu has the new number', /90000 11111/.test(await b.evaluate(`document.querySelector('[role=dialog]').innerText`)))
  await size(1280)

  // --- the page follows the admin without a reload
  await open('/')
  await put({ 'web.home.hero.title': 'Changed while you were away' })
  await b.evaluate(`(() => { const now = Date.now.bind(Date); Date.now = () => now() + 120000; document.dispatchEvent(new Event('visibilitychange')) })()`)
  await waitFor(`/Changed while you were away/.test(document.body.innerText)`, 'the new heading without a reload')
  ok('coming back to the tab shows the change', true)
  await b.send('Network.enable')
  await b.send('Network.setBlockedURLs', { urls: ['*/api/v1/*'] })
  await open('/', true)
  ok('with the server down a returning visitor still sees the last version', /Changed while you were away/.test(await text()))
  await open('/')
  ok('and a new visitor sees the built-in site', /Care that reaches you/.test(await text()))
  await b.send('Network.setBlockedURLs', { urls: [] })
  await restore()

  // --- sections and animations
  const order = ['faq', 'trust', 'services', 'emergency', 'download']
  await put({
    'web.home.sections': [...order.map((id) => ({ id, on: true })), ...['banners', 'ayushman', 'how', 'membership'].map((id) => ({ id, on: false }))],
    'web.services': [...saved['web.services']].reverse().map((s) => (s.id === 'medicine' ? { ...s, title: 'Dawai at home', icon: picture, image: 'builtin:web/blood-bag.webp', badge: 'Fast' } : s)),
    'web.anim.entrance': 'none', 'web.anim.heroCards': false, 'web.anim.heroRing': false, 'web.anim.pulseLine': false,
  })
  await open('/')
  const s1 = await b.evaluate(`(() => { const main = document.querySelector('#main'); const t = main.innerText; return { at: ['Questions, answered', 'Built for trust', 'Everything your family needs', 'When every minute counts', 'Every service, one app'].map((w) => t.indexOf(w)), off: /How PM-JAY works|From a tap to care|benefits across services/.test(t), cards: [...main.querySelectorAll('h3')].map((h) => h.textContent), ring: !!main.querySelector('.animate-spin-slow'), floats: main.querySelectorAll('.animate-float, .animate-float-slow').length, pulse: !!main.querySelector('.animate-pulse-travel'), faded: [...main.querySelectorAll('section *')].filter((e) => e.style.opacity && +e.style.opacity < 1 && e.getBoundingClientRect().top > innerHeight).length, shortcut: [...document.querySelectorAll('a')].find((a) => /Find PM-JAY/.test(a.innerText))?.getAttribute('href') } })()`)
  ok('sections follow the new order and hidden ones are gone', s1.at.every((x, i) => x > 0 && (!i || x > s1.at[i - 1])) && !s1.off, s1)
  ok('the hospital shortcut opens the full page when its section is off', s1.shortcut === '/ayushman-hospitals', s1.shortcut)
  ok('services follow the new order and title', s1.cards.indexOf('Dawai at home') > -1 && s1.cards.findIndex((c) => /Membership/.test(c)) < s1.cards.indexOf('Dawai at home'), s1.cards)
  ok('switched-off animations are off', !s1.ring && !s1.floats && !s1.pulse && !s1.faded, s1)
  await shot('web-sections', true)
  await open('/services/medicine')
  const s2 = await b.evaluate(`({ t: document.body.innerText, crumb: document.title, photo: document.querySelector('#main img').getAttribute('src'), icon: !!document.querySelector('#main img[src="${picture}"]') })`)
  ok('the service page follows', /Dawai at home, the Lifeline 360 way/.test(s2.t) && /^Dawai at home/.test(s2.crumb) && /blood-bag/.test(s2.photo) && s2.icon, { ...s2, t: s2.t.slice(0, 500) })
  await restore()

  // --- banners
  await addBanner({ title: 'Free ambulance', style: 'photo', accent: 'this week', subtitle: 'For every member in Delhi NCR, booked from the app in a few taps.', imageUrl: 'builtin:web/ambulance-pune.webp', ctaLabel: 'See plans', background: '#FFEFC2', linkType: 'url', linkValue: '/membership' })
  await open('/')
  const card = `[aria-label=Announcements]`
  await waitFor(`document.querySelector('${card}')`, 'the banner')
  ok('one banner fills the row, right under the hero', await b.evaluate(`(() => { const s = document.querySelector('${card}'); return s.previousElementSibling.querySelector('h1') && s.querySelector('li').offsetWidth > 1100 })()`))
  ok('its words and button are shown', /Free ambulance this week[\s\S]*Delhi NCR[\s\S]*See plans/.test(await b.evaluate(`document.querySelector('${card}').innerText`)))
  await b.evaluate(`document.querySelector('${card}').scrollIntoView({ block: 'center' })`)
  await sleep(1200)
  await shot('web-banner-one')
  await b.evaluate(`document.querySelector('${card} a').click()`)
  await waitFor(`location.pathname === '/membership'`, 'the membership page')
  ok('a banner opens a page of the site', true)
  await addBanner({ title: 'Blood camp poster', style: 'poster', imageUrl: 'builtin:web/blood-donor.webp', linkType: 'service', linkValue: 'blood', sortOrder: 2 })
  await addBanner({ title: 'A very long banner title that keeps going to see whether anything is cut off', style: 'photo', subtitle: 'And a long line of text under it, as long as the admin panel allows it to be, so that it wraps over several lines on a small phone without being cut.', background: '#101828', sortOrder: 3 })
  await addBanner({ title: 'Only on services', style: 'photo', placement: 'services' })
  for (const w of [1280, 375]) {
    await size(w)
    await open('/')
    await b.evaluate(`document.querySelector('${card}').scrollIntoView({ block: 'center' })`)
    await sleep(1200)
    await shot(`web-banners-${w}`)
    const r = await b.evaluate(`({ n: document.querySelectorAll('${card} li').length, wide: document.documentElement.scrollWidth - innerWidth, cut: [...document.querySelectorAll('${card} li p')].filter((p) => p.scrollHeight > p.clientHeight + 2 || p.getBoundingClientRect().bottom > p.closest('li').getBoundingClientRect().bottom).length, tall: Math.max(...[...document.querySelectorAll('${card} li')].map((e) => e.offsetHeight)), hrefs: [...document.querySelectorAll('${card} a')].map((a) => a.getAttribute('href')), other: /Only on services/.test(document.body.innerText) })`)
    ok(`three banners at ${w} px: nothing cut, links right`, r.n === 3 && r.wide <= 0 && !r.cut && r.tall < 560 && r.hrefs.join() === '/membership,/services/blood-bank' && !r.other, r)
  }
  await size(1280)
  await open('/services')
  ok('the services page has its own banner', /Only on services/.test(await text()) && !/Free ambulance/.test(await text()))
  const refused = await call('POST', '/admin/banners', { title: 'Bad', apps: ['web', 'user'], linkType: 'url', linkValue: '/membership' }, admin)
  ok('a site page is refused when the banner is also in an app', refused.s === 400 || refused.s === 422, refused)
  for (const id of banners.splice(0)) await call('DELETE', `/admin/banners/${id}`, undefined, admin)

  // --- the sweep: every editable field, each with its own marker
  const marks = []
  let n = 0
  const mark = (type, where) => {
    const id = String(++n).padStart(4, '0')
    const value =
      type === 'link' || type === 'url' ? `https://example.test/l${id}q` : type === 'image' || type === 'icon' ? `https://example.test/p${id}q.png` : type === 'email' ? `m${id}q@example.test` : type === 'phone' ? `+91 9000 0${id.slice(0, 1)} ${id.slice(1)}00` : `Zq${id}q`
    marks.push({ where, value, type })
    return value
  }
  const fillField = (f, value, where) => {
    if (f.type === 'list') return value.map((item) => ({ ...item, ...Object.fromEntries((f.item || []).filter((s) => !s.notFor?.includes(item.id)).map((s) => [s.key, fillField(s, item[s.key] ?? (s.type === 'list' || s.type === 'lines' ? [] : ''), `${where}[${item.id}].${s.key}`)])) }))
    if (f.type === 'lines') return value.map((_, i) => mark('text', `${where}[${i}]`))
    if (['text', 'textarea', 'link', 'url', 'image', 'icon', 'email', 'phone'].includes(f.type)) return mark(f.type, where)
    return value
  }
  const sweep = {}
  for (const g of groups) for (const f of g.fields) if (f.key !== 'brand.name') sweep[f.key] = fillField(f, saved[f.key], f.key)
  // Pages the visitor reaches from the menu keep their address, so the Services panel can be checked too.
  sweep['web.menu.items'] = sweep['web.menu.items'].map((item, i) => (i ? item : { ...item, link: '/services' }))
  await put(sweep)
  let html = ''
  const collect = async () => (html += await b.evaluate(`document.documentElement.outerHTML + window.__failed`))
  for (const p of PAGES) {
    await open(p)
    await collect()
    const tabs = await b.evaluate(`document.querySelectorAll('#main [role=tab]').length`)
    for (let i = 0; i < tabs; i++) {
      await b.evaluate(`document.querySelectorAll('#main [role=tab]')[${i}].click()`)
      await sleep(650)
      await collect()
    }
  }
  // The number itself is checked above; here the sweep replaced every {emergency} with a marker.
  const skip = /^web\.menu\.items\[menu1\]\.link$|^emergency\.number$/
  const lost = marks.filter((m) => !skip.test(m.where) && !html.includes(m.value))
  ok(`every one of the ${marks.length} editable values is used on the website`, !lost.length, lost.map((m) => m.where).join(', '))
  ok('no page broke with everything changed', !(await b.evaluate('window.__errs.length')))
  await shot('web-sweep')
  await restore()
  await open('/')
  ok('putting the originals back restores the site', /Care that reaches you/.test(await text()))
} finally {
  for (const id of banners) await call('DELETE', `/admin/banners/${id}`, undefined, admin)
  await restore()
  await b.close()
}
console.log(failures ? `\n${failures} FAILED` : '\nAll website content checks passed')
process.exit(failures ? 1 : 0)
