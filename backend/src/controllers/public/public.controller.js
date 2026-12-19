import Banner from '../../models/content/Banner.js'
import Faq from '../../models/content/Faq.js'
import LegalPage from '../../models/content/LegalPage.js'
import Media from '../../models/content/Media.js'
import Setting from '../../models/content/Setting.js'
import Zone from '../../models/content/Zone.js'
import { SERVICE_KEYS } from '../../config/settingsRegistry.js'
import { getPublicContent, getPublicSettings } from '../../services/settings.service.js'
import { ApiError } from '../../utils/ApiError.js'

const CLIENTS = ['web', 'user', 'driver', 'partner']
const clientOf = (req) => {
  const app = String(req.query.app || 'web')
  if (!CLIENTS.includes(app)) throw ApiError.validation('Unknown app', { app: 'Use web, user, driver or partner' })
  return app
}

/** Short shared caching: admin edits show up within a minute. */
const cacheFor = (res, seconds = 60) => res.set('Cache-Control', `public, max-age=${seconds}`)

function activeBannerFilter(app) {
  const now = new Date()
  return {
    apps: app,
    active: true,
    $and: [
      { $or: [{ startsAt: null }, { startsAt: { $exists: false } }, { startsAt: { $lte: now } }] },
      { $or: [{ endsAt: null }, { endsAt: { $exists: false } }, { endsAt: { $gt: now } }] },
    ],
  }
}

const bannerOut = (b) => ({
  id: b._id,
  title: b.title,
  accent: b.accent || '',
  // Banners made before these fields existed keep the look they had.
  style: b.style || (b.imageUrl ? 'poster' : 'photo'),
  ctaLabel: b.ctaLabel ?? 'Learn more',
  background: b.background || '',
  logins: b.logins || [],
  subtitle: b.subtitle,
  imageUrl: b.imageUrl,
  placement: b.placement,
  linkType: b.linkType,
  linkValue: b.linkValue,
})

/**
 * True until the database has had banners (npm run seed loads the first ones):
 * the apps then show the ones built into them. Afterwards an empty list means
 * the admin removed or switched off every banner, and the apps show none.
 */
const neverHadBanners = async () => !(await Banner.exists({})) && !(await Setting.exists({ key: 'seed.banners' }))

/**
 * GET /api/v1/public/bootstrap?app=web|user|driver|partner
 * Everything a client needs at start-up, in one call: settings (contact,
 * versions, maintenance, timers, languages), which services are on, banners, and
 * the texts and pictures an admin has changed (`content`).
 */
export async function bootstrap(req, res) {
  const app = clientOf(req)
  const [settings, content, banners] = await Promise.all([
    getPublicSettings(app),
    getPublicContent(app),
    Banner.find(activeBannerFilter(app)).sort({ sortOrder: 1, createdAt: -1 }).limit(20).lean(),
  ])
  const services = {}
  if (app === 'web' || app === 'user') {
    for (const { key } of SERVICE_KEYS) services[key] = settings[`service.${key}.enabled`] !== false
  }
  // Carries charges the apps show (delivery fee, discounts): re-check each time instead of a minute-old copy.
  res.set('Cache-Control', 'no-cache')
  res.json({ success: true, data: { app, settings, content, services, banners: banners.map(bannerOut), builtInBanners: !banners.length && (await neverHadBanners()), serverTime: new Date().toISOString() } })
}

/** GET /api/v1/public/faqs?app=web — grouped by category in display order. */
export async function faqs(req, res) {
  const app = clientOf(req)
  const items = await Faq.find({ audience: app, active: true }).sort({ sortOrder: 1, createdAt: 1 }).lean()
  const categories = []
  const byId = new Map()
  for (const f of items) {
    if (!byId.has(f.category)) {
      const cat = { id: f.category, label: f.categoryLabel, items: [] }
      byId.set(f.category, cat)
      categories.push(cat)
    }
    byId.get(f.category).items.push({ id: f._id, q: f.question, a: f.answer, featured: f.featured, services: f.services, logins: f.logins || [] })
  }
  cacheFor(res)
  res.json({ success: true, data: { categories } })
}

/** GET /api/v1/public/legal/:slug */
export async function legal(req, res) {
  const page = await LegalPage.findOne({ slug: req.params.slug, active: true }).lean()
  if (!page) throw new ApiError(404, 'Page not found')
  cacheFor(res)
  res.json({
    success: true,
    data: { slug: page.slug, title: page.title, intro: page.intro, sections: page.sections, lastUpdated: page.lastUpdated },
  })
}

/** GET /api/v1/public/banners?app=user&placement=home */
export async function banners(req, res) {
  const app = clientOf(req)
  const filter = activeBannerFilter(app)
  if (req.query.placement) filter.placement = String(req.query.placement)
  const items = await Banner.find(filter).sort({ sortOrder: 1, createdAt: -1 }).limit(20).lean()
  cacheFor(res)
  res.json({ success: true, data: items.map(bannerOut) })
}

/** GET /api/v1/public/serviceability?pincode=411001 — is this area served, and which services. */
export async function serviceability(req, res) {
  const pincode = String(req.query.pincode || '')
  if (!/^\d{6}$/.test(pincode)) throw ApiError.validation('Enter a 6-digit pincode', { pincode: 'Enter a 6-digit pincode' })
  const zone = await Zone.findOne({ pincodes: pincode, active: true }).lean()
  cacheFor(res, 300)
  res.json({
    success: true,
    data: zone
      ? { served: true, zone: { id: zone._id, name: zone.name, city: zone.city }, services: zone.services }
      : { served: false, services: [] },
  })
}

/** GET /api/v1/public/media/:id — images uploaded in the admin panel, stored in MongoDB. */
export async function media(req, res) {
  const file = await Media.findById(req.params.id).select('+data')
  if (!file) throw new ApiError(404, 'Not found')
  res.set({
    'Content-Type': file.contentType,
    'Content-Length': file.data.length,
    // An upload never changes (a new picture gets a new id), so phones and the CDN can keep it for good.
    'Cache-Control': 'public, max-age=31536000, immutable',
    'CDN-Cache-Control': 'public, max-age=31536000, immutable',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(file.data)
}
