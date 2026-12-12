import AdminRole from '../../models/auth/AdminRole.js'
import AdminUser from '../../models/auth/AdminUser.js'
import { PERMISSION_GROUPS, SCOPED_ROLE_KEYS } from '../../config/permissions.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex } from '../../utils/pagination.js'
import { audit } from '../../services/audit.service.js'
import { hasPermission, isSuperAdmin } from '../../middleware/authMiddleware.js'

const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40)

const isLockedRole = (role) => Boolean(role.isSystem || SCOPED_ROLE_KEYS.includes(role.key))

async function assertUniqueName(name, excludeId) {
  const query = { name: { $regex: new RegExp(`^${escapeRegex(name)}$`, 'i') } }
  if (excludeId) query._id = { $ne: excludeId }
  if (await AdminRole.exists(query)) {
    throw ApiError.validation('Please correct the highlighted fields.', { name: 'A role with this name already exists' })
  }
}

function assertCanGrant(actor, permissions) {
  if (isSuperAdmin(actor)) return
  const denied = permissions.filter((p) => !hasPermission(actor, p))
  if (denied.length) {
    throw new ApiError(403, 'You can only grant permissions that your own role has', { code: 'FORBIDDEN' })
  }
}

/** GET /api/v1/admin/roles/permissions — the catalogue the Roles screen renders as a matrix. */
export async function permissions(req, res) {
  res.json({ success: true, data: PERMISSION_GROUPS })
}

/** GET /api/v1/admin/roles — with staff counts. */
export async function list(req, res) {
  const [roles, counts] = await Promise.all([
    AdminRole.find().sort({ isSystem: -1, name: 1 }),
    AdminUser.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
  ])
  const byRole = new Map(counts.map((c) => [String(c._id), c.count]))
  res.json({
    success: true,
    data: roles.map((r) => ({
      ...r.toObject(),
      id: r._id,
      locked: isLockedRole(r),
      staffCount: byRole.get(String(r._id)) || 0,
    })),
  })
}

/** POST /api/v1/admin/roles */
export async function create(req, res) {
  let key = slug(req.body.name)
  if (!key) throw ApiError.validation('Please correct the highlighted fields.', { name: 'Use letters or numbers' })
  await assertUniqueName(req.body.name)

  const uniquePermissions = [...new Set(req.body.permissions)]
  assertCanGrant(req.admin, uniquePermissions)
  if (await AdminRole.exists({ key })) key = `${key}_${Date.now().toString(36)}`

  const role = await AdminRole.create({ ...req.body, permissions: uniquePermissions, key })
  await audit(req, { action: 'role.create', entity: 'AdminRole', entityId: role._id, after: role })
  res.status(201).json({ success: true, data: { ...role.toObject(), id: role._id, locked: isLockedRole(role) } })
}

/** PUT /api/v1/admin/roles/:id */
export async function update(req, res) {
  const role = await AdminRole.findById(req.params.id)
  if (!role) throw new ApiError(404, 'Role not found')
  if (role.isSystem) throw new ApiError(400, 'The Super Admin role cannot be changed', { code: 'SYSTEM_ROLE' })
  if (SCOPED_ROLE_KEYS.includes(role.key)) {
    throw new ApiError(400, 'Partner panel roles cannot be changed', { code: 'SYSTEM_ROLE' })
  }
  if (!isSuperAdmin(req.admin) && req.admin?.role?._id?.equals(role._id)) {
    throw new ApiError(403, 'You cannot change your own role permissions', { code: 'SELF_ROLE_EDIT' })
  }
  if (!slug(req.body.name)) {
    throw ApiError.validation('Please correct the highlighted fields.', { name: 'Use letters or numbers' })
  }
  await assertUniqueName(req.body.name, role._id)

  const uniquePermissions = [...new Set(req.body.permissions)]
  assertCanGrant(req.admin, uniquePermissions)

  const before = role.toObject()
  role.name = req.body.name
  role.description = req.body.description
  role.permissions = uniquePermissions
  await role.save()
  await audit(req, { action: 'role.update', entity: 'AdminRole', entityId: role._id, before, after: role })
  res.json({ success: true, data: { ...role.toObject(), id: role._id, locked: isLockedRole(role) } })
}

/** DELETE /api/v1/admin/roles/:id */
export async function remove(req, res) {
  const role = await AdminRole.findById(req.params.id)
  if (!role) throw new ApiError(404, 'Role not found')
  if (role.isSystem) throw new ApiError(400, 'The Super Admin role cannot be deleted', { code: 'SYSTEM_ROLE' })
  if (SCOPED_ROLE_KEYS.includes(role.key)) {
    throw new ApiError(400, 'Partner panel roles cannot be deleted', { code: 'SYSTEM_ROLE' })
  }
  const inUse = await AdminUser.countDocuments({ role: role._id })
  if (inUse) throw new ApiError(400, `Move the ${inUse} staff member(s) with this role to another role first`, { code: 'ROLE_IN_USE' })

  await role.deleteOne()
  await audit(req, { action: 'role.delete', entity: 'AdminRole', entityId: role._id, before: role })
  res.json({ success: true, message: 'Role deleted' })
}
