import { CATALOG } from '../../config/catalogRegistry.js'
import { ApiError } from '../../utils/ApiError.js'
import { Partner } from '../../models/partners/index.js'
import { accountModel } from '../../models/auth/accounts.js'
import VendorItem from '../../models/partners/VendorItem.js'
import { crudController } from './crud.factory.js'

/** One CRUD controller per catalogue resource, built from the registry. */
const controllers = Object.fromEntries(
  Object.entries(CATALOG).map(([key, r]) => [
    key,
    crudController({
      Model: r.Model,
      entity: r.label,
      action: `catalog.${key}`,
      searchFields: r.searchFields,
      filterFields: [...(r.filterFields || []), 'active'],
      sortFields: ['sortOrder', 'createdAt', 'updatedAt', 'code', ...(r.searchFields || [])],
      defaultSort: 'sortOrder',
    }),
  ])
)

/** Which resources point at `key`, and through which field (for delete protection). */
const referencedBy = (key) =>
  Object.entries(CATALOG).flatMap(([other, r]) =>
    Object.entries(r.refs || {})
      .filter(([, target]) => target === key)
      .map(([field]) => ({ other, field }))
  )

/** Resolves :resource, rejecting unknown names. */
export function resolve(req, res, next) {
  const resource = CATALOG[req.params.resource]
  if (!resource) throw new ApiError(404, 'Unknown catalogue')
  req.catalog = { key: req.params.resource, ...resource, ctrl: controllers[req.params.resource] }
  next()
}

/** Validates the body against the resource's schema, then checks its references exist. */
export async function validateBody(req, res, next) {
  const parsed = req.catalog.schema.safeParse(req.body)
  if (!parsed.success) {
    const fieldErrors = {}
    for (const issue of parsed.error.issues) fieldErrors[issue.path.join('.') || '_form'] ??= issue.message
    throw ApiError.validation('Please correct the highlighted fields.', fieldErrors)
  }
  req.body = parsed.data
  for (const [field, target] of Object.entries(req.catalog.refs || {})) {
    if (!(await CATALOG[target].Model.exists({ code: req.body[field] }))) {
      throw ApiError.validation('Please correct the highlighted fields.', { [field]: `No ${CATALOG[target].label.toLowerCase()} with code “${req.body[field]}”` })
    }
  }
  next()
}

/**
 * Blood banks and hospitals that run their own panel: add the number they sign
 * in with (`loginPhone`), so staff don't mistake the listing's public contact
 * phone for the login. The login lives in the collection for the partner's own
 * role, so each is looked up there.
 */
async function withLoginPhones(rows) {
  const partnerIds = rows.map((r) => r.partner).filter(Boolean)
  if (!partnerIds.length) return rows
  const partners = await Partner.find({ _id: { $in: partnerIds } }).select('user role').lean()
  const byRole = new Map()
  for (const p of partners) byRole.set(p.role, [...(byRole.get(p.role) || []), p.user])
  const found = new Map()
  for (const [role, ids] of byRole) {
    const accounts = await accountModel(role).find({ _id: { $in: ids } }).select('phone').lean()
    for (const a of accounts) found.set(String(a._id), a.phone)
  }
  const phoneOf = new Map(partners.map((p) => [String(p._id), found.get(String(p.user)) || '']))
  return rows.map((r) => (r.partner ? { ...r, loginPhone: phoneOf.get(String(r.partner)) || '' } : r))
}

/** Medicines: how many approved pharmacies have each one in stock (0 = customers can't get it anywhere). */
async function withStockedBy(rows) {
  if (!rows.length) return rows
  const vendors = await Partner.find({ role: 'vendor', status: 'approved' }).distinct('user')
  const counts = await VendorItem.aggregate([
    { $match: { medicine: { $in: rows.map((r) => r.code) }, vendor: { $in: vendors }, inStock: true, stock: { $gt: 0 } } },
    { $group: { _id: '$medicine', n: { $sum: 1 } } },
  ])
  const byCode = new Map(counts.map((c) => [c._id, c.n]))
  return rows.map((r) => ({ ...r, stockedBy: byCode.get(r.code) || 0 }))
}

const DECORATE = { 'blood-banks': withLoginPhones, hospitals: withLoginPhones, medicines: withStockedBy }

/** Runs a CRUD handler and lets `decorate` change its `data` before replying. */
async function decorated(handler, req, res, decorate) {
  let payload
  await handler(req, { status: () => ({ json: (b) => (payload = b) }), json: (b) => (payload = b) })
  payload.data = Array.isArray(payload.data) ? await decorate(payload.data) : (await decorate([payload.data]))[0]
  res.json(payload)
}

export const list = (req, res) => (DECORATE[req.catalog.key] ? decorated(req.catalog.ctrl.list, req, res, DECORATE[req.catalog.key]) : req.catalog.ctrl.list(req, res))
export const getOne = (req, res) => (DECORATE[req.catalog.key] ? decorated(req.catalog.ctrl.getOne, req, res, DECORATE[req.catalog.key]) : req.catalog.ctrl.getOne(req, res))
export const create = (req, res) => req.catalog.ctrl.create(req, res)

export async function update(req, res) {
  const { Model, key } = req.catalog
  const current = await Model.findById(req.params.id).select('code price')
  // A price an admin types wins from now on, also over the pharmacy that added the medicine.
  if (key === 'medicines' && current && req.body.price !== current.price) req.body.adminPrice = true
  if (current && current.code !== req.body.code) {
    for (const { other, field } of referencedBy(key)) {
      if (await CATALOG[other].Model.exists({ [field]: current.code })) {
        throw ApiError.validation('Please correct the highlighted fields.', {
          code: `The code is used by ${CATALOG[other].label.toLowerCase()} entries — change those first, or keep the code.`,
        })
      }
    }
  }
  return req.catalog.ctrl.update(req, res)
}

export async function remove(req, res) {
  const { Model, key } = req.catalog
  const doc = await Model.findById(req.params.id).select('code')
  if (doc) {
    for (const { other, field } of referencedBy(key)) {
      const n = await CATALOG[other].Model.countDocuments({ [field]: doc.code })
      if (n) {
        throw new ApiError(400, `${n} ${CATALOG[other].label.toLowerCase()}${n > 1 ? ' entries use' : ' uses'} this. Move or delete ${n > 1 ? 'them' : 'it'} first, or switch this off instead.`, { code: 'IN_USE' })
      }
    }
  }
  return req.catalog.ctrl.remove(req, res)
}
