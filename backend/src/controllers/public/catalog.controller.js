import { CATALOG, CATALOG_KEYS } from '../../config/catalogRegistry.js'
import { ApiError } from '../../utils/ApiError.js'
import { Partner } from '../../models/partners/index.js'

const HIDDEN = new Set(['_id', '__v', 'createdAt', 'updatedAt', 'active', 'sortOrder', 'partner', 'addedBy', 'addedByName', 'adminPrice'])

/**
 * A blood bank's per-group unit counts are the bank's own business: a patient
 * is told whether their request can be met, never how many units sit in the
 * fridge. The counts stay in the Blood Bank panel and the admin panel, and
 * never go over the wire to a customer, so they cannot be read out of the
 * network tab either.
 *
 * `groups` is which groups the bank holds at all (no numbers), which is what
 * the "other banks with this group" list needs. When the request is known,
 * `canSupply` answers it outright, so the app never has to do the arithmetic.
 */
function bloodBankPublic(doc, { group, units } = {}) {
  const stock = doc.stock instanceof Map ? Object.fromEntries(doc.stock) : doc.stock || {}
  const out = toPublic(doc)
  delete out.stock
  out.groups = Object.entries(stock)
    .filter(([, n]) => Number(n) > 0)
    .map(([g]) => g)
  if (group) {
    const held = Number(stock[group]) || 0
    out.hasGroup = held > 0
    out.canSupply = doc.accepting !== false && held >= Math.max(1, Number(units) || 1)
  }
  return out
}

/** Public shape: `id` is the stable code; internal fields dropped. */
function toPublic(doc) {
  const out = { id: doc.code }
  for (const [k, v] of Object.entries(doc)) {
    if (k === 'lab' && doc.labName !== undefined) out.labId = v ? String(v) : '' // lab tests: which registered lab offers it
    else if (!HIDDEN.has(k) && k !== 'code') out[k] = v
  }
  return out
}

const sortFor = (r) => r.publicSort || { sortOrder: 1, createdAt: 1 }

/** Lab tests show only while their lab is approved (Lifeline's own tests always show). */
async function visibleLabTests() {
  const approved = await Partner.find({ role: 'lab', status: 'approved', 'details.homeCollection': { $ne: false } }).distinct('_id')
  return { $or: [{ lab: null }, { lab: { $in: approved } }] }
}

async function activeItems(key, extraFilter = {}, query = {}) {
  const r = CATALOG[key]
  const scope = key === 'lab-tests' ? await visibleLabTests() : {}
  const rows = await r.Model.find({ active: true, ...scope, ...extraFilter }).sort(sortFor(r)).lean()
  if (key === 'blood-banks') return rows.map((b) => bloodBankPublic(b, query))
  return rows.map(toPublic)
}

/**
 * GET /api/v1/public/catalog — every active catalogue list in one response,
 * plus `version` (latest edit time) so apps can cache it and skip re-downloading.
 */
export async function snapshot(req, res) {
  const keys = CATALOG_KEYS
  const [lists, latest] = await Promise.all([
    Promise.all(keys.map((k) => activeItems(k))),
    Promise.all(keys.map((k) => CATALOG[k].Model.findOne().sort({ updatedAt: -1 }).select('updatedAt').lean())),
  ])
  const version = latest.reduce((max, d) => Math.max(max, d?.updatedAt ? new Date(d.updatedAt).getTime() : 0), 0)
  // Deleted items don't bump updatedAt, so include counts in the version too.
  const signature = `${version}-${lists.map((l) => l.length).join('.')}`
  // Always re-checked (a 304 when nothing changed), so a price edited in the admin panel is never served stale.
  res.set('Cache-Control', 'no-cache')
  res.json({ success: true, data: { version: signature, ...Object.fromEntries(keys.map((k, i) => [k, lists[i]])) } })
}

/**
 * GET /api/v1/public/catalog/:resource?city=&state=&ayushman=true&kind=&category=&specialty=
 * Blood banks also take ?group=&units=, which answers "can this bank meet my
 * request" without ever sending the unit counts themselves.
 */
export async function list(req, res) {
  const r = CATALOG[req.params.resource]
  if (!r) throw new ApiError(404, 'Unknown catalogue')
  const filter = {}
  for (const f of r.filterFields || []) {
    const v = req.query[f]
    if (v === undefined || v === '') continue
    filter[f] = v === 'true' ? true : v === 'false' ? false : String(v)
  }
  // Blood stock changes minute to minute: the "check availability" step must see it live.
  res.set('Cache-Control', req.params.resource === 'blood-banks' ? 'no-store' : 'public, max-age=60')
  res.json({
    success: true,
    data: await activeItems(req.params.resource, filter, { group: req.query.group, units: req.query.units }),
  })
}

/** GET /api/v1/public/hospital-cities — states/cities that have hospitals, with a centre point for distances. */
export async function hospitalCities(req, res) {
  const filter = { active: true }
  if (req.query.ayushman === 'true') filter.ayushman = true
  const rows = await CATALOG.hospitals.Model.aggregate([
    { $match: filter },
    {
      $group: {
        _id: { state: '$state', city: '$city' },
        lat: { $avg: '$location.lat' },
        lng: { $avg: '$location.lng' },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.state': 1, '_id.city': 1 } },
  ])
  res.set('Cache-Control', 'public, max-age=300')
  res.json({
    success: true,
    data: rows.map((r) => ({ state: r._id.state, city: r._id.city, centre: r.lat != null ? [r.lat, r.lng] : null, count: r.count })),
  })
}
