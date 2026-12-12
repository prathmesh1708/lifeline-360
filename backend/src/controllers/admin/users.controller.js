import mongoose from 'mongoose'
import { ACCOUNT_COLLECTIONS, APP_ROLES, accountModel } from '../../models/auth/accounts.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex, listMeta, parseListQuery } from '../../utils/pagination.js'
import { audit } from '../../services/audit.service.js'
import { revokeAllFor } from '../../services/token.service.js'

/**
 * App accounts live in one collection per login (models/auth/accounts.js).
 * The admin list shows one row per person: their logins share an id, so rows
 * are grouped by it and `roles` lists every login they have.
 */
const PERSON_FIELDS = ['phone', 'name', 'email', 'gender', 'dob', 'bloodGroup', 'avatarUrl', 'language', 'profileCompleted', 'ayushman']

/** The given login collections, filtered, as one stream of accounts: aggregate on `model` with `stages`. */
function unionOf(roles, match) {
  const [first, ...rest] = roles
  return {
    model: accountModel(first),
    stages: [{ $match: match }, ...rest.map((role) => ({ $unionWith: { coll: ACCOUNT_COLLECTIONS[role], pipeline: [{ $match: match }] } }))],
  }
}

function personOut(row) {
  return {
    id: row._id,
    ...Object.fromEntries(PERSON_FIELDS.map((f) => [f, row[f]])),
    roles: row.roles,
    // Customers only: the state of their Ayushman card (Admin → KYC queue → Ayushman cards).
    ayushman: row.ayushman ? { status: row.ayushman.status || 'none', number: row.ayushman.number || '', verifiedAt: row.ayushman.verifiedAt } : null,
    accounts: row.accounts, // per login: { role, status, lastLoginAt, createdAt }
    status: row.status,
    blockedReason: row.blockedReason || '',
    createdAt: row.createdAt,
    lastLoginAt: row.lastLoginAt,
  }
}

/** Groups accounts by person id. A person is blocked only when every login of theirs is blocked. */
const groupStages = [
  { $sort: { lastLoginAt: -1, createdAt: -1 } },
  {
    $group: {
      _id: '$_id',
      ...Object.fromEntries(PERSON_FIELDS.map((f) => [f, { $first: `$${f}` }])),
      roles: { $push: '$role' },
      accounts: { $push: { role: '$role', status: '$status', lastLoginAt: '$lastLoginAt', createdAt: '$createdAt' } },
      activeCount: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
      blockedReason: { $max: '$blockedReason' },
      createdAt: { $min: '$createdAt' },
      lastLoginAt: { $max: '$lastLoginAt' },
    },
  },
  { $addFields: { status: { $cond: [{ $gt: ['$activeCount', 0] }, 'active', 'blocked'] } } },
]

/** GET /api/v1/admin/users?search&role&status — every app login, grouped per person. */
export async function list(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt', 'name', 'lastLoginAt'] })
  const roles = APP_ROLES.includes(req.query.role) ? [req.query.role] : APP_ROLES
  const match = { status: { $ne: 'deleted' } }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    match.$or = [{ name: rx }, { phone: rx }, { email: rx }]
  }

  const { model, stages } = unionOf(roles, match)
  const afterGroup = ['active', 'blocked'].includes(req.query.status) ? [{ $match: { status: req.query.status } }] : []
  const [result] = await model.aggregate([
    ...stages,
    ...groupStages,
    ...afterGroup,
    { $facet: { items: [{ $sort: q.sort }, { $skip: q.skip }, { $limit: q.limit }], total: [{ $count: 'n' }] } },
  ])
  res.json({ success: true, data: result.items.map(personOut), meta: listMeta(q, result.total[0]?.n || 0) })
}

async function loadPerson(id) {
  if (!mongoose.isValidObjectId(id)) return null
  const _id = new mongoose.Types.ObjectId(String(id))
  const { model, stages } = unionOf(APP_ROLES, { _id })
  const [row] = await model.aggregate([...stages, ...groupStages])
  return row || null
}

/** GET /api/v1/admin/users/:id */
export async function getOne(req, res) {
  const row = await loadPerson(req.params.id)
  if (!row) throw new ApiError(404, 'User not found')
  res.json({ success: true, data: personOut(row) })
}

/**
 * PATCH /api/v1/admin/users/:id/status  { status: 'active'|'blocked', reason, role? }
 * With `role`, only that login changes; without it, every login of the person.
 */
export async function setStatus(req, res) {
  const { status, reason = '', role } = req.body
  if (!['active', 'blocked'].includes(status)) throw ApiError.validation('Invalid status', { status: 'Choose active or blocked' })
  if (role !== undefined && !APP_ROLES.includes(role)) throw ApiError.validation('Invalid login', { role: 'Unknown login type' })

  const roles = role ? [role] : APP_ROLES
  const accounts = (await Promise.all(roles.map((r) => accountModel(r).findById(req.params.id)))).filter((a) => a && a.status !== 'deleted')
  if (!accounts.length) throw new ApiError(404, 'User not found')

  const before = accounts.map((a) => a.toPublic())
  for (const account of accounts) {
    account.status = status
    account.blockedReason = status === 'blocked' ? String(reason).slice(0, 300) : ''
    await account.save()
    if (status === 'blocked') await revokeAllFor('user', account._id, account.role)
  }

  const after = accounts.map((a) => a.toPublic())
  await audit(req, { action: status === 'blocked' ? 'user.block' : 'user.unblock', entity: 'User', entityId: accounts[0]._id, before, after, meta: { reason, roles: accounts.map((a) => a.role) } })
  res.json({ success: true, data: personOut(await loadPerson(req.params.id)) })
}
