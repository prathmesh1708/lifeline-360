import AdminUser from '../../models/auth/AdminUser.js'
import AdminRole from '../../models/auth/AdminRole.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex, listMeta, parseListQuery } from '../../utils/pagination.js'
import { audit } from '../../services/audit.service.js'
import { revokeAllFor } from '../../services/token.service.js'
import { isSuperAdmin } from '../../middleware/authMiddleware.js'

async function loadRole(id, actor) {
  const role = await AdminRole.findById(id)
  if (!role) throw ApiError.validation('Please correct the highlighted fields.', { role: 'Role not found' })
  if (role.key === 'super_admin' && !isSuperAdmin(actor)) {
    throw new ApiError(403, 'Only a Super Admin can assign the Super Admin role', { code: 'FORBIDDEN' })
  }
  return role
}

/** Partner staff: check the lab / blood bank / hospital exists and keep its name for the panel header. */
async function resolveScope(scope) {
  if (!scope) return { kind: '', code: '', name: '' }
  const { Lab, BloodBank, Hospital } = await import('../../models/catalog/index.js')
  const MODEL = { lab: Lab, blood_bank: BloodBank, hospital: Hospital }
  const LABEL = { lab: 'Choose a laboratory', blood_bank: 'Choose a blood bank', hospital: 'Choose a hospital' }
  const place = await MODEL[scope.kind].findOne({ code: scope.code }).lean()
  if (!place) throw ApiError.validation('Please correct the highlighted fields.', { scope: LABEL[scope.kind] })
  return { kind: scope.kind, code: place.code, name: place.name }
}

/** GET /api/v1/admin/staff?search&role&status&page&limit&sort */
export async function list(req, res) {
  const q = parseListQuery(req.query, { allowedSort: ['createdAt', 'name', 'email', 'lastLoginAt'] })
  const filter = {}
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }]
  }
  if (req.query.role) filter.role = req.query.role
  if (['active', 'disabled'].includes(req.query.status)) filter.status = req.query.status

  const [items, total] = await Promise.all([
    AdminUser.find(filter).populate('role').sort(q.sort).skip(q.skip).limit(q.limit),
    AdminUser.countDocuments(filter),
  ])
  res.json({ success: true, data: items.map((a) => a.toPublic()), meta: listMeta(q, total) })
}

/** GET /api/v1/admin/staff/:id */
export async function getOne(req, res) {
  const admin = await AdminUser.findById(req.params.id).populate('role')
  if (!admin) throw new ApiError(404, 'Staff member not found')
  res.json({ success: true, data: admin.toPublic() })
}

/** POST /api/v1/admin/staff */
export async function create(req, res) {
  const { name, email, phone, role, password } = req.body
  const scope = await resolveScope(req.body.scope)
  if (await AdminUser.exists({ email })) {
    throw ApiError.validation('Please correct the highlighted fields.', { email: 'This email is already in use' })
  }
  await loadRole(role, req.admin)
  const admin = await AdminUser.create({ name, email, phone, role, password, scope })
  await admin.populate('role')
  await audit(req, { action: 'staff.create', entity: 'AdminUser', entityId: admin._id, after: admin.toPublic() })
  res.status(201).json({ success: true, data: admin.toPublic() })
}

/** PATCH /api/v1/admin/staff/:id */
export async function update(req, res) {
  const admin = await AdminUser.findById(req.params.id).populate('role')
  if (!admin) throw new ApiError(404, 'Staff member not found')

  const isSelf = admin._id.equals(req.admin._id)
  if (isSuperAdmin(admin) && !isSuperAdmin(req.admin)) {
    throw new ApiError(403, 'Only a Super Admin can edit another Super Admin', { code: 'FORBIDDEN' })
  }
  if (isSelf && (req.body.status === 'disabled' || req.body.role)) {
    throw new ApiError(400, 'You cannot change your own role or disable yourself', { code: 'SELF_CHANGE' })
  }

  const before = admin.toPublic()
  if (req.body.role) await loadRole(req.body.role, req.admin)

  if (req.body.scope !== undefined) admin.scope = await resolveScope(req.body.scope)
  for (const field of ['name', 'phone', 'role', 'status']) {
    if (req.body[field] !== undefined) admin[field] = req.body[field]
  }
  if (req.body.password) admin.password = req.body.password
  await admin.save()
  await admin.populate('role')

  if (req.body.status === 'disabled' || req.body.password || req.body.role || req.body.scope !== undefined) await revokeAllFor('admin', admin._id)

  await audit(req, {
    action: 'staff.update',
    entity: 'AdminUser',
    entityId: admin._id,
    before,
    after: admin.toPublic(),
    meta: req.body.password ? { passwordReset: true } : undefined,
  })
  res.json({ success: true, data: admin.toPublic() })
}

/** DELETE /api/v1/admin/staff/:id */
export async function remove(req, res) {
  const admin = await AdminUser.findById(req.params.id).populate('role')
  if (!admin) throw new ApiError(404, 'Staff member not found')
  if (admin._id.equals(req.admin._id)) throw new ApiError(400, 'You cannot delete yourself', { code: 'SELF_CHANGE' })
  if (isSuperAdmin(admin)) {
    const superRole = await AdminRole.findOne({ key: 'super_admin' })
    const remaining = await AdminUser.countDocuments({ role: superRole._id, status: 'active', _id: { $ne: admin._id } })
    if (!isSuperAdmin(req.admin) || remaining === 0) {
      throw new ApiError(400, 'At least one active Super Admin must remain', { code: 'LAST_SUPER_ADMIN' })
    }
  }
  const before = admin.toPublic()
  await revokeAllFor('admin', admin._id)
  await admin.deleteOne()
  await audit(req, { action: 'staff.delete', entity: 'AdminUser', entityId: admin._id, before })
  res.json({ success: true, message: 'Staff member removed' })
}
