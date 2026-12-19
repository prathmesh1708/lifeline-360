// Content the admin edits: banners per app and login, pictures (library, types, safe delete), and what each
// client receives at start-up; Web settings and App settings; help questions and terms.
const B = (process.env.API_ORIGIN || 'http://localhost:5099') + '/api/v1'; let fails = 0
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300)}`); if (!c) fails++ }
const client = () => {
  const jar = {}
  const save = (h) => { for (const c of h.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1) } }
  const call = async (m, p, b, { raw } = {}) => {
    const r = await fetch(B + '/admin' + p, { method: m, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), 'X-Requested-With': 'XMLHttpRequest', Cookie: Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ') }, body: raw || (b ? JSON.stringify(b) : undefined) })
    save(r.headers); const t = await r.text(); let body; try { body = JSON.parse(t) } catch { body = t } return { s: r.status, b: body }
  }
  return { call, login: (email, password) => call('POST', '/auth/login', { email, password }) }
}
const boot = async (app) => (await (await fetch(`${B}/public/bootstrap?app=${app}`)).json()).data
const A = client()
await A.login('admin@lifeline360.in', 'Admin@123456')
let r

// ---------- the banners the app opens with
let b = await boot('user')
const family = b.banners.find((x) => x.linkValue === 'membership')
ok('home banners are seeded and editable', family?.accent === 'whole family' && family.ctaLabel === 'View plans' && family.imageUrl === 'builtin:user/banner-family.jpg' && family.style === 'photo', b.banners)
ok('app is told not to use its built-in banners', b.builtInBanners === false)

// ---------- banner rules
const base = { title: 'Rider bonus', apps: ['driver'], logins: ['medicine_delivery'], placement: 'home' }
const bad = async (n, patch, field) => { const x = await A.call('POST', '/banners', { ...base, ...patch }); ok(n, x.s === 422 && x.b.fieldErrors?.[field], x) }
await bad('a login of another app is refused', { logins: ['vendor'] }, 'logins')
await bad('a script link is refused', { linkType: 'url', linkValue: 'javascript:alert(1)' }, 'linkValue')
await bad('a script picture is refused', { imageUrl: 'javascript:alert(1)' }, 'imageUrl')
await bad('a plain http picture is refused', { imageUrl: 'http://example.com/a.png' }, 'imageUrl')
await bad('an SVG shipped-photo name is refused', { imageUrl: 'builtin:user/x.svg' }, 'imageUrl')
await bad('a poster needs a picture', { style: 'poster' }, 'imageUrl')
await bad('an unknown place is refused', { placement: 'somewhere' }, 'placement')
await bad('a colour must be a colour', { background: 'red;}' }, 'background')
await bad('a screen of another app is refused', { linkType: 'screen', linkValue: 'Bookings' }, 'linkValue')
await bad('drivers have no services to open', { linkType: 'service', linkValue: 'lab' }, 'linkType')
r = await A.call('POST', '/banners', { title: 'Records', apps: ['user'], linkType: 'screen', linkValue: 'Health' }); ok('a screen of the app is accepted', r.s === 201, r.b)
await A.call('DELETE', `/banners/${r.b.data.id}`)
r = await A.call('POST', '/banners', base); ok('rider banner saved', r.s === 201, r.b)
b = await boot('driver'); ok('driver app gets it with who may see it', b.banners.some((x) => x.title === 'Rider bonus' && x.logins[0] === 'medicine_delivery'), b.banners)
b = await boot('user'); ok('user app does not', !b.banners.some((x) => x.title === 'Rider bonus'))

// ---------- editing reaches the app
r = await A.call('PUT', `/banners/${family.id}`, { ...family, apps: ['user'], title: 'Family cover for', ctaLabel: 'See prices' }); ok('family banner edited', r.s === 200, r.b)
b = await boot('user'); ok('the app gets the new text at once', b.banners.some((x) => x.title === 'Family cover for' && x.ctaLabel === 'See prices'))

// ---------- pictures
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
const send = (buf, type, name) => { const fd = new FormData(); fd.append('file', new Blob([buf], { type }), name); return A.call('POST', '/media', null, { raw: fd }) }
const up = await send(PNG, 'image/png', 'poster.png'); ok('picture uploaded', up.s === 201, up.b)
r = await send(GIF, 'image/gif', 'moving.gif'); ok('GIF animation uploaded', r.s === 201 && r.b.data.contentType === 'image/gif', r.b)
r = await send(Buffer.from('<svg onload="alert(1)"/>'), 'image/svg+xml', 'x.svg'); ok('SVG refused', r.s === 422, r.b)
r = await send(Buffer.from('<script>1</script>'), 'image/gif', 'x.gif'); ok('a script named .gif is refused', r.s === 422, r.b)
r = await send(Buffer.concat([PNG, Buffer.alloc(4.5 * 1024 * 1024)]), 'image/png', 'big.png'); ok('over 4 MB refused, saying so', r.s >= 400 && JSON.stringify(r.b).includes('4 MB'), r.b)
r = await A.call('GET', '/media'); ok('library lists uploads, newest first', r.b.data?.[0]?.filename === 'moving.gif' && r.b.data.some((m) => m.url === up.b.data.url), r.b)
ok('library never sends the file bytes', !JSON.stringify(r.b).includes('"data":{'))
r = await fetch(B.replace('/api/v1', '') + up.b.data.url); ok('picture is served with a long cache', r.status === 200 && /immutable/.test(r.headers.get('cache-control')) && r.headers.get('ratelimit') === null)
const used = await A.call('POST', '/banners', { title: 'Poster', style: 'poster', imageUrl: up.b.data.url, apps: ['user'] })
r = await A.call('DELETE', `/media/${up.b.data.id}`); ok('a picture in use is kept, naming where', r.s === 409 && r.b.message.includes('Poster'), r.b)
await A.call('DELETE', `/banners/${used.b.data.id}`)
r = await A.call('DELETE', `/media/${up.b.data.id}`); ok('an unused picture is deleted', r.s === 200, r.b)

// ---------- switching every banner off hides them, rather than bringing the built-in ones back
const all = (await A.call('GET', '/banners?limit=100')).b.data.filter((x) => x.apps.includes('user') && x.active)
for (const x of all) await A.call('PUT', `/banners/${x.id}`, { ...x, active: false })
b = await boot('user'); ok('no live banners: the app shows none', b.banners.length === 0 && b.builtInBanners === false, b)
for (const x of all) await A.call('PUT', `/banners/${x.id}`, { ...x, active: true })

// ---------- Web settings and App settings
const { SETTINGS_FIELDS, SETTINGS_GROUPS, FIELD_BY_KEY } = await import('../../src/config/settingsRegistry.js')
const { cleanValues, sameValue } = await import('../../src/services/settingValues.js')
const { ICON_SETS } = await import('../../src/config/content/icons.js')
const { staleExports } = await import('../../src/scripts/export-content.js')
const { existsSync, readFileSync } = await import('node:fs')
const root = new URL('../../../', import.meta.url)
const keys = SETTINGS_FIELDS.map((f) => f.key)
ok('every setting has its own key', new Set(keys).size === keys.length, keys.filter((k, i) => keys.indexOf(k) !== i))
try {
  const tidy = cleanValues(SETTINGS_FIELDS.map((f) => [f.key, f.default]), (k) => FIELD_BY_KEY.get(k))
  const off = SETTINGS_FIELDS.filter((f) => !sameValue(tidy[f.key], f.default)).map((f) => f.key)
  ok('every original value passes its own rules unchanged', !off.length, off)
} catch (e) { ok('every original value passes its own rules unchanged', false, e.fieldErrors || e.message) }
ok('website and app copies of the originals are up to date (npm run content:export)', !staleExports().length, staleExports())
const PHOTOS = { web: 'frontend/src/modules/landing-page/assets/images/', user: 'user-app/src/assets/images/', driver: 'driver-app/src/assets/images/', partner: 'partner-app/src/assets/images/' }
const shipped = [...new Set(JSON.stringify(SETTINGS_FIELDS.map((f) => f.default)).match(/builtin:[^"]+/g))].map((v) => v.slice(8).split('/'))
const lost = shipped.filter(([app, file]) => !existsSync(new URL(PHOTOS[app] + file, root)) || (app !== 'web' && !existsSync(new URL(`frontend/src/modules/${app}-app/assets/images/${file}`, root))))
ok('every original photo exists in the app and its web copy', shipped.length > 20 && !lost.length, lost)
const iconFile = readFileSync(new URL('frontend/src/components/ui/Icon.jsx', root), 'utf8')
const noIcon = ICON_SETS.web.filter((n) => !new RegExp(`\\b${n}\\b`).test(iconFile))
ok('every icon on offer can be drawn', !noIcon.length, noIcon)

const content = async (m) => (await A.call('GET', `/content?module=${m}`)).b.data
let web = await content('web'); const apps = await content('apps')
ok('web settings list every web section', web.groups.length >= 15 && web.groups.every((g) => g.module === 'web' && g.fields.every((f) => f.key in web.values)), web.groups.map((g) => g.key))
ok('app settings cover the three apps and their logins', ['user', 'driver', 'partner'].every((a) => apps.groups.some((g) => g.app === a)) && ['driver', 'medicine_delivery', 'vendor', 'caretaker'].every((l) => apps.groups.some((g) => g.login === l)))
r = await A.call('GET', '/content?module=secrets'); ok('an unknown module is refused', r.s === 422, r.b)
const put = (values) => A.call('PATCH', '/content', { values })
ok('nothing changed: clients are sent no texts', !Object.keys((await boot('web')).content).length && !Object.keys((await boot('user')).content).length)

r = await put({ 'web.home.hero.title': 'Care for every home', 'user.splash.tagline': 'Here for you' }); ok('texts saved', r.s === 200 && r.b.data.values['web.home.hero.title'] === 'Care for every home', r.b)
b = await boot('web'); ok('website gets its change only', b.content['web.home.hero.title'] === 'Care for every home' && Object.keys(b.content).length === 1, b.content)
b = await boot('user'); ok('User app gets its change only', b.content['user.splash.tagline'] === 'Here for you' && Object.keys(b.content).length === 1, b.content)
ok('Driver app gets neither', !Object.keys((await boot('driver')).content).length)
r = await put({ 'web.home.hero.title': null, 'user.splash.tagline': FIELD_BY_KEY.get('user.splash.tagline').default }); ok('originals put back', r.s === 200, r.b)
ok('and nothing is stored or sent any more', !Object.keys((await boot('web')).content).length && !Object.keys((await boot('user')).content).length)

const refuse = async (n, values, field) => { const x = await put(values); ok(n, x.s === 422 && x.b.fieldErrors?.[field], x) }
await refuse('an empty heading is refused', { 'web.home.hero.title': ' ' }, 'web.home.hero.title')
await refuse('a script link is refused', { 'web.home.hero.buttonLink': 'javascript:alert(1)' }, 'web.home.hero.buttonLink')
await refuse('a disguised outside link is refused', { 'web.home.hero.buttonLink': '//evil.example' }, 'web.home.hero.buttonLink')
await refuse('a script picture is refused', { 'user.splash.image': 'javascript:alert(1)' }, 'user.splash.image')
await refuse('a colour must be a colour', { 'user.splash.background': 'red;}' }, 'user.splash.background')
await refuse('an unknown animation is refused', { 'web.anim.entrance': 'spin' }, 'web.anim.entrance')
await refuse('a platform setting cannot be changed here', { 'service.lab.enabled': false }, 'service.lab.enabled')
const slides = FIELD_BY_KEY.get('user.welcome.slides').default
await refuse('a mistake inside a list names the exact line', { 'user.welcome.slides': [slides[0], { ...slides[1], title: '' }] }, 'user.welcome.slides.1.title')
await refuse('the last slide cannot be removed', { 'user.welcome.slides': [] }, 'user.welcome.slides')
const tiles = FIELD_BY_KEY.get('user.home.tiles').default
await refuse('a home tile cannot be removed, only switched off', { 'user.home.tiles': tiles.slice(1) }, 'user.home.tiles')
r = await put({ 'user.home.tiles': [tiles[2], { ...tiles[0], on: false, title: 'Find a hospital' }, tiles[1], tiles[3]] }); ok('tiles renamed, hidden and reordered', r.s === 200, r.b)
b = (await boot('user')).content['user.home.tiles']; ok('the app gets them in the new order', b[0].id === 'lab' && b[1].on === false && b[1].title === 'Find a hospital', b)
r = await put({ 'user.welcome.slides': [...slides, { id: slides[0].id, image: slides[0].image, title: 'New slide', text: '', hack: 'x' }] })
b = r.b.data?.values['user.welcome.slides']; ok('a new slide gets its own id and no extra fields', b?.length === 4 && new Set(b.map((s) => s.id)).size === 4 && !('hack' in b[3]), r.b)
await put({ 'user.home.tiles': null, 'user.welcome.slides': null })

// a picture used by a setting can't be deleted
const logo = await send(PNG, 'image/png', 'logo.png')
await put({ 'user.brand.logo': logo.b.data.url })
r = await A.call('DELETE', `/media/${logo.b.data.id}`); ok('a picture used in App settings is kept, naming where', r.s === 409 && r.b.message.includes('User app'), r.b)
await put({ 'user.brand.logo': null })
r = await A.call('DELETE', `/media/${logo.b.data.id}`); ok('and can go once nothing uses it', r.s === 200, r.b)

// who may change what
const roles = (await A.call('GET', '/roles')).b.data
const editor = roles.find((x) => x.key === 'content_manager') || roles.find((x) => x.permissions?.includes('content.write') && !x.permissions.includes('settings.write') && x.key !== 'super_admin')
if (editor) {
  const email = `content.${Date.now()}@example.test`
  const made = await A.call('POST', '/staff', { name: 'Content Person', email, role: editor.id, password: 'Content@12345' })
  const C = client(); const inn = await C.login(email, 'Content@12345')
  r = await C.call('PATCH', '/content', { values: { 'web.home.hero.title': 'By the content team' } }); ok('content staff can change texts', r.s === 200, [made.s, made.b, inn.b, r.b])
  r = await C.call('PATCH', '/content', { values: { 'app.user.maintenance': true } }); ok('content staff cannot pause an app', r.s === 403, r.b)
  r = await C.call('GET', '/content?module=apps'); ok('version and maintenance are locked or hidden for them', !r.b.data?.groups.some((g) => g.key === 'app_user' && !g.readOnly), r.b)
  r = await C.call('PATCH', '/settings', { values: { 'service.lab.enabled': false } }); ok('content staff cannot change platform settings', r.s === 403, r.b)
  await put({ 'web.home.hero.title': null })
} else ok('a content role exists to test with', false, roles.map((x) => [x.key, x.permissions]))
r = await fetch(`${B}/admin/content?module=web`); ok('nobody else can read the editor', r.status === 401)

// ---------- help questions and terms of the apps
const get = async (p) => { const x = await fetch(B + p); return { s: x.status, d: (await x.json()).data } }
for (const [app, login] of [['user', null], ['driver', 'medicine_delivery'], ['partner', 'vendor'], ['partner', 'caretaker']]) {
  const items = (await get(`/public/faqs?app=${app}`)).d.categories.flatMap((c) => c.items)
  ok(`${login || app} has help questions`, items.some((q) => (login ? q.logins.includes(login) : !q.logins.length)), items)
}
for (const slug of ['terms', 'privacy-policy', 'driver-terms', 'driver-privacy', 'partner-terms', 'partner-privacy']) { r = await get(`/public/legal/${slug}`); ok(`/${slug} is there`, r.s === 200 && r.d.sections.length, r) }
r = await A.call('POST', '/faqs', { audience: 'driver', logins: ['vendor'], category: 'general', categoryLabel: 'General', question: 'A wrong login?', answer: 'Not possible.' }); ok('a question for a login of another app is refused', r.s === 422 && r.b.fieldErrors?.logins, r.b)

console.log(fails ? `\n${fails} FAILED` : '\nAll content checks passed'); process.exit(fails ? 1 : 0)
