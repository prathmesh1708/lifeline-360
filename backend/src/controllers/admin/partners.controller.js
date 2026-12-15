import {
  KycDocType,
  KycDocument,
  PARTNER_ROLES,
  PARTNER_STATUSES,
  Partner,
} from '../../models/partners/index.js'
import { findAccountIds, ROLE_APP } from '../../models/auth/accounts.js'
import {
  blockers,
  documentChecklist,
  partnerOut,
  registrationProgress,
  sendPrivateFile,
} from '../../services/partner.service.js'
import { audit } from '../../services/audit.service.js'
import { hasPermission } from '../../middleware/authMiddleware.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex, listMeta, parseListQuery } from '../../utils/pagination.js'
import { crudController } from './crud.factory.js'
import { notify } from '../../services/notify.service.js'
import { ensureListing, syncListing } from '../../services/bloodbank.service.js'
import {
  ensureListing as ensureHospitalListing,
  syncListing as syncHospitalListing,
} from '../../services/hospital.service.js'
import { CustomerDocument } from '../../models/partners/index.js'
import { CustomerAccount } from '../../models/auth/accounts.js'
import {
  customerChecklist,
  reviewDocument as reviewCustomerDoc,
  statusFromChecklist,
} from '../../services/ayushman.service.js'

// Medicine delivery riders are drivers for access purposes: whoever manages the fleet manages them.
const VIEW_PERMISSION = {
  driver: 'drivers.view',
  medicine_delivery: 'drivers.view',
  vendor: 'vendors.view',
  caretaker: 'caretakers.view',
  blood_bank: 'bloodBanks.view',
  lab: 'labs.view',
  hospital: 'hospitals.view',
}
const WRITE_PERMISSION = {
  driver: 'drivers.write',
  medicine_delivery: 'drivers.write',
  vendor: 'vendors.write',
  caretaker: 'caretakers.write',
  blood_bank: 'bloodBanks.write',
  lab: 'labs.write',
  hospital: 'hospitals.write',
}

/** Staff may see a partner via the KYC queue (kyc.view) or that role's section (e.g. drivers.view). */
// Partner-panel staff (admin logins scoped to one lab / blood bank) never see other partners.
const canSeeRole = (admin, role) =>
  !admin?.scope?.kind &&
  (hasPermission(admin, 'kyc.view') || hasPermission(admin, VIEW_PERMISSION[role]))

async function loadPartner(req) {
  const partner = await Partner.findById(req.params.id).populate(
    'user',
    'phone name status'
  )
  if (!partner) throw new ApiError(404, 'Partner not found')
  if (!canSeeRole(req.admin, partner.role))
    throw new ApiError(403, 'You do not have permission to do this', {
      code: 'FORBIDDEN',
    })
  return partner
}

/** GET /api/v1/admin/partners?role&status&search — the KYC queue is `status=pending`, oldest first. */
export async function list(req, res) {
  const pendingQueue = req.query.status === 'pending'
  const q = parseListQuery(req.query, {
    allowedSort: ['createdAt', 'submittedAt', 'displayName'],
    defaultSort: pendingQueue ? 'submittedAt' : '-createdAt',
  })
  const roles = PARTNER_ROLES.filter((r) => canSeeRole(req.admin, r))
  const filter = { role: { $in: roles } }
  if (PARTNER_ROLES.includes(req.query.role)) {
    if (!roles.includes(req.query.role))
      throw new ApiError(403, 'You do not have permission to do this', {
        code: 'FORBIDDEN',
      })
    filter.role = req.query.role
  }
  if (PARTNER_STATUSES.includes(req.query.status)) filter.status = req.query.status
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    const roleList = typeof filter.role === 'string' ? [filter.role] : roles
    const userIds = await findAccountIds(roleList, { phone: rx })
    filter.$or = [
      { displayName: rx },
      { city: rx },
      { area: rx },
      { 'details.vehicle.plate': rx },
      { user: { $in: userIds } },
    ]
  }
  const [items, total, counts] = await Promise.all([
    Partner.find(filter)
      .sort(q.sort)
      .skip(q.skip)
      .limit(q.limit)
      .populate('user', 'phone name status')
      .lean(),
    Partner.countDocuments(filter),
    Partner.aggregate([
      { $match: { role: filter.role } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ])
  // Unfinished registrations: say how far each got, so the team can follow up.
  const progress = await Promise.all(
    items.map(async (p) =>
      p.status === 'draft' ? registrationProgress(p, await documentChecklist(p)) : null
    )
  )
  res.json({
    success: true,
    data: items.map((p, i) => ({
      ...partnerOut(p),
      user: p.user,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      progress: progress[i],
    })),
    meta: {
      ...listMeta(q, total),
      byStatus: Object.fromEntries(counts.map((c) => [c._id, c.count])),
    },
  })
}

/** GET /api/v1/admin/partners/:id — profile, documents, and what blocks approval. */
export async function getOne(req, res) {
  const partner = await loadPartner(req)
  const documents = await documentChecklist(partner)
  res.json({
    success: true,
    data: {
      ...partnerOut(partner),
      user: partner.user,
      createdAt: partner.createdAt,
      documents,
      blockers: blockers(partner, documents, { forApproval: true }),
      progress: registrationProgress(partner, documents),
      updatedAt: partner.updatedAt,
    },
  })
}

/** POST /api/v1/admin/partners/:id/documents/:type/review  { decision: approve|reject, reason } */
export async function reviewDocument(req, res) {
  const partner = await loadPartner(req)
  const doc = await KycDocument.findOne({ partner: partner._id, type: req.params.type })
  if (!doc) throw new ApiError(404, 'Document not uploaded')
  const before = { status: doc.status, rejectionReason: doc.rejectionReason }
  doc.status = req.body.decision === 'approve' ? 'approved' : 'rejected'
  doc.rejectionReason = req.body.decision === 'reject' ? req.body.reason : ''
  doc.reviewedBy = req.admin._id
  doc.reviewedAt = new Date()
  await doc.save()

  // A rejected document sends the whole application back to the partner.
  if (doc.status === 'rejected' && partner.status === 'pending') {
    partner.status = 'rejected'
    partner.rejectionReason = `${(await KycDocType.findOne({ role: partner.role, code: doc.type }).lean())?.title || doc.type}: ${req.body.reason}`
    partner.reviewedAt = new Date()
    partner.reviewedBy = req.admin._id
    await partner.save()
  }
  await audit(req, {
    action: `kyc.document_${doc.status}`,
    entity: 'KycDocument',
    entityId: doc._id,
    before,
    after: { status: doc.status, rejectionReason: doc.rejectionReason },
    meta: { partner: partner._id, type: doc.type },
  })
  return getOne(req, res)
}

/** POST /api/v1/admin/partners/:id/review  { decision: approve|reject|suspend|reinstate, reason } */
export async function review(req, res) {
  const partner = await loadPartner(req)
  const { decision, reason } = req.body
  const needs =
    decision === 'approve' || decision === 'reject'
      ? 'kyc.approve'
      : WRITE_PERMISSION[partner.role]
  if (!hasPermission(req.admin, needs))
    throw new ApiError(403, 'You do not have permission to do this', {
      code: 'FORBIDDEN',
    })

  const before = { status: partner.status }
  if (decision === 'approve') {
    if (partner.status !== 'pending')
      throw new ApiError(400, 'Only applications waiting for review can be approved', {
        code: 'NOT_PENDING',
      })
    const missing = blockers(partner, await documentChecklist(partner), {
      forApproval: true,
    })
    if (missing.length)
      throw new ApiError(422, `Can’t approve yet — ${missing[0]}`, {
        code: 'NOT_READY',
        fieldErrors: { _form: missing.join('\n') },
      })
    partner.status = 'approved'
    partner.approvedAt ??= new Date()
    partner.rejectionReason = ''
  } else if (decision === 'reject') {
    if (partner.status !== 'pending')
      throw new ApiError(400, 'Only applications waiting for review can be rejected', {
        code: 'NOT_PENDING',
      })
    partner.status = 'rejected'
    partner.rejectionReason = reason
  } else if (decision === 'suspend') {
    if (partner.status === 'suspended') throw new ApiError(400, 'Already suspended')
    partner.status = 'suspended'
    partner.rejectionReason = reason
  } else {
    if (partner.status !== 'suspended')
      throw new ApiError(400, 'Only suspended partners can be reinstated')
    partner.status = partner.approvedAt ? 'approved' : 'draft'
    partner.rejectionReason = ''
  }
  partner.reviewedAt = new Date()
  partner.reviewedBy = req.admin._id
  await partner.save()
  // Blood banks: approval publishes the bank to customers; suspension hides it again.
  if (partner.role === 'blood_bank') {
    if (decision === 'approve') await ensureListing(partner)
    else await syncListing(partner)
  }
  // Hospitals: approval publishes the hospital to customers; suspension hides it again.
  if (partner.role === 'hospital') {
    if (decision === 'approve') await ensureHospitalListing(partner)
    else await syncHospitalListing(partner)
  }
  // The app this login uses (driver and medicine_delivery → the Driver app, vendor → the Partner app, …).
  const app = ROLE_APP[partner.role]
  if (decision === 'approve')
    notify(
      'partner.approved',
      partner.user?._id ?? partner.user,
      {},
      { app, dedupeKey: `partner.approved:${partner._id}` }
    )
  if (decision === 'reject')
    notify(
      'partner.rejected',
      partner.user?._id ?? partner.user,
      { reason: reason || 'Please check your documents and submit again.' },
      { app, dedupeKey: `partner.rejected:${partner._id}:${Date.now()}` }
    )
  await audit(req, {
    action: `partner.${decision}`,
    entity: 'Partner',
    entityId: partner._id,
    before,
    after: { status: partner.status },
    meta: { role: partner.role, reason },
  })
  return getOne(req, res)
}

/** GET /api/v1/admin/files/:id — a KYC upload, for reviewers. */
export async function file(req, res) {
  const doc = await KycDocument.findOne({ file: req.params.id })
    .populate('partner', 'role')
    .lean()
  if (!doc) {
    // A customer's Ayushman card: the same reviewers who work the KYC queue.
    if (await CustomerDocument.exists({ file: req.params.id })) {
      if (!hasPermission(req.admin, 'kyc.view'))
        throw new ApiError(403, 'You do not have permission to do this', {
          code: 'FORBIDDEN',
        })
      return sendPrivateFile(res, req.params.id)
    }
    // Prescriptions on medicine orders: staff who can see bookings.
    const { default: MedicineOrder } =
      await import('../../models/bookings/MedicineOrder.js')
    if (!(await MedicineOrder.exists({ 'prescription.file': req.params.id })))
      throw new ApiError(404, 'File not found')
    if (!hasPermission(req.admin, 'bookings.view'))
      throw new ApiError(403, 'You do not have permission to do this', {
        code: 'FORBIDDEN',
      })
    return sendPrivateFile(res, req.params.id)
  }
  if (!canSeeRole(req.admin, doc.partner.role))
    throw new ApiError(403, 'You do not have permission to do this', {
      code: 'FORBIDDEN',
    })
  await sendPrivateFile(res, req.params.id)
}

/* ------------------------------------------------- Ayushman cards (customers) */

/** GET /api/v1/admin/ayushman?status&search — the review queue, oldest first. */
export async function listCards(req, res) {
  const q = parseListQuery(req.query, {
    allowedSort: ['submittedAt', 'createdAt', 'updatedAt'],
    defaultSort: 'submittedAt',
  })
  const filter = {}
  if (['pending', 'approved', 'rejected'].includes(req.query.status))
    filter.status = req.query.status
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i')
    const users = await CustomerAccount.find({ $or: [{ phone: rx }, { name: rx }] })
      .select('_id')
      .limit(50)
      .lean()
    filter.$or = [
      { number: rx },
      { holderName: rx },
      { user: { $in: users.map((u) => u._id) } },
    ]
  }
  const [items, total, counts] = await Promise.all([
    CustomerDocument.find(filter).sort(q.sort).skip(q.skip).limit(q.limit).lean(),
    CustomerDocument.countDocuments(filter),
    CustomerDocument.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ])
  const accounts = await CustomerAccount.find({ _id: { $in: items.map((d) => d.user) } })
    .select('name phone ayushman status')
    .lean()
  const byId = new Map(accounts.map((a) => [String(a._id), a]))
  res.json({
    success: true,
    data: items.map((d) => ({ ...d, id: d._id, user: byId.get(String(d.user)) || null })),
    meta: {
      ...listMeta(q, total),
      byStatus: Object.fromEntries(counts.map((c) => [c._id, c.count])),
    },
  })
}

/** GET /api/v1/admin/ayushman/:id — one card, with the customer and their whole checklist. */
export async function getCard(req, res) {
  const doc = await CustomerDocument.findById(req.params.id).lean()
  if (!doc) throw new ApiError(404, 'Document not found')
  const [user, checklist] = await Promise.all([
    CustomerAccount.findById(doc.user)
      .select('name phone status ayushman createdAt')
      .lean(),
    customerChecklist(doc.user),
  ])
  res.json({
    success: true,
    data: {
      ...doc,
      id: doc._id,
      user,
      documents: checklist,
      cardStatus: statusFromChecklist(checklist),
    },
  })
}

/** POST /api/v1/admin/ayushman/:id/review  { decision: approve|reject, reason } */
export async function reviewCard(req, res) {
  const { doc, before, status } = await reviewCustomerDoc(
    req.admin._id,
    req.params.id,
    req.body.decision,
    req.body.reason
  )
  await audit(req, {
    action: `ayushman.document_${doc.status}`,
    entity: 'CustomerDocument',
    entityId: doc._id,
    before,
    after: { status: doc.status, rejectionReason: doc.rejectionReason },
    meta: { user: doc.user, type: doc.type, cardStatus: status },
  })
  req.params.id = String(doc._id)
  return getCard(req, res)
}

/** Document types per role (Admin → KYC queue → Document types). */
export const docTypes = crudController({
  Model: KycDocType,
  entity: 'Document type',
  action: 'kyc.doc_type',
  searchFields: ['title', 'code'],
  filterFields: ['role', 'active'],
  sortFields: ['sortOrder', 'role', 'createdAt'],
  defaultSort: 'sortOrder',
})
