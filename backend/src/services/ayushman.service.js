import { CustomerDocument, KycDocType, PrivateFile } from '../models/partners/index.js'
import { CustomerAccount } from '../models/auth/accounts.js'
import { isExpired, numberLabelInSentence, photoOptional, storePrivateFile } from './partner.service.js'
import { notify } from './notify.service.js'
import { ApiError } from '../utils/ApiError.js'

/**
 * Ayushman (PM-JAY) card verification for customers.
 *
 * A customer uploads their card in the User app; an admin looks at it in
 * Admin → KYC queue → Ayushman cards and approves or rejects it. Only a
 * verified customer can ask a hospital for admission.
 *
 * Which documents are asked for is not hard-coded: they are the KycDocTypes
 * with role 'customer', managed by admins in the same Document types screen
 * the partner roles use. `AYUSHMAN_TYPE` is the one whose verdict decides the
 * card status; a type whose code starts with it (e.g. "ayushman_card") counts.
 *
 * There is no public PM-JAY verification API for private integrators, so the
 * check is an admin reading the card. If an official API is obtained later,
 * `verifyWithProvider` below is the single place to plug it in.
 */

export const AYUSHMAN_TYPE = 'ayushman_card'

/** Whether a document type decides the Ayushman card status. */
const isCardType = (code) => code === AYUSHMAN_TYPE || String(code).startsWith('ayushman')

/** Document types the admin has set up for customers. */
export const customerDocTypes = () => KycDocType.find({ role: 'customer', active: true }).sort({ sortOrder: 1, createdAt: 1 }).lean()

/**
 * Every customer document type with this customer's latest upload.
 * `state`: missing | pending | approved | rejected | expired — same words the
 * partner apps use, so the User app can reuse the KYC components.
 */
export async function customerChecklist(userId) {
  const [types, docs] = await Promise.all([customerDocTypes(), CustomerDocument.find({ user: userId }).lean()])
  const byType = new Map(docs.map((d) => [d.type, d]))
  return types.map((t) => {
    const doc = byType.get(t.code)
    return {
      type: t.code,
      title: t.title,
      description: t.description,
      numberLabel: t.numberLabel,
      needsExpiry: t.needsExpiry,
      photoOptional: photoOptional(t),
      required: t.required,
      state: !doc ? 'missing' : isExpired(doc) ? 'expired' : doc.status,
      document: doc
        ? {
            id: doc._id,
            number: doc.number,
            holderName: doc.holderName,
            expiryDate: doc.expiryDate,
            fileId: doc.file,
            status: doc.status,
            rejectionReason: doc.rejectionReason,
            uploadedAt: doc.updatedAt,
            reviewedAt: doc.reviewedAt,
          }
        : null,
    }
  })
}

/**
 * The card status for a customer, worked out from their documents. Only the
 * types the admin marked *required* decide it — an optional one (a second ID
 * proof, say) left unsent must never hold a card at "pending" for ever.
 * Verified means every required type is approved and unexpired.
 */
export function statusFromChecklist(checklist) {
  const required = checklist.filter((c) => c.required)
  const card = required.filter((c) => isCardType(c.type))
  const deciding = card.length ? card : required
  if (!deciding.length || deciding.every((c) => c.state === 'missing')) return 'none'
  if (deciding.some((c) => c.state === 'rejected' || c.state === 'expired')) return 'rejected'
  if (deciding.every((c) => c.state === 'approved')) return 'verified'
  return 'pending'
}

/** Writes the worked-out status back onto the customer's login, and returns it. */
export async function refreshStatus(userId) {
  const checklist = await customerChecklist(userId)
  const status = statusFromChecklist(checklist)
  const card = checklist.find((c) => isCardType(c.type) && c.document) || checklist.find((c) => c.document)
  const rejected = checklist.find((c) => c.state === 'rejected')
  await CustomerAccount.updateOne(
    { _id: userId },
    {
      $set: {
        'ayushman.status': status,
        'ayushman.number': card?.document?.number || '',
        'ayushman.holderName': card?.document?.holderName || '',
        'ayushman.rejectionReason': rejected?.document?.rejectionReason || '',
        ...(status === 'verified' ? { 'ayushman.verifiedAt': new Date() } : {}),
      },
    }
  )
  return { status, checklist }
}

/** What the User app shows on the Ayushman screen. */
export async function cardState(user) {
  const { status, checklist } = await refreshStatus(user._id)
  const account = await CustomerAccount.findById(user._id).select('ayushman').lean()
  return {
    status,
    number: account?.ayushman?.number || '',
    holderName: account?.ayushman?.holderName || '',
    verifiedAt: account?.ayushman?.verifiedAt || null,
    rejectionReason: account?.ayushman?.rejectionReason || '',
    documents: checklist,
  }
}

/** True when the customer may ask a hospital for admission. */
export async function isVerified(userId) {
  const account = await CustomerAccount.findById(userId).select('ayushman').lean()
  return account?.ayushman?.status === 'verified'
}

/**
 * Upload (or replace) one of the customer's documents. Re-uploading always
 * sends it back for review, exactly like a partner's KYC document.
 */
export async function uploadDocument(user, typeCode, fields, file) {
  const type = await KycDocType.findOne({ role: 'customer', code: typeCode, active: true }).lean()
  if (!type) throw new ApiError(404, 'Unknown document')
  if (type.numberLabel && !fields.number) throw ApiError.validation('Please correct the highlighted fields.', { number: `Enter the ${numberLabelInSentence(type.numberLabel)}` })
  if (type.needsExpiry && !fields.expiryDate) throw ApiError.validation('Please correct the highlighted fields.', { expiryDate: 'Enter the expiry date' })

  const previous = await CustomerDocument.findOne({ user: user._id, type: typeCode })
  let fileId = previous?.file ?? null
  if (file) {
    const stored = await storePrivateFile(file, user._id, 'ayushman')
    if (previous?.file) await PrivateFile.deleteOne({ _id: previous.file }).catch(() => {})
    fileId = stored._id
  } else if (!fileId && !photoOptional(type)) {
    throw ApiError.validation('Please correct the highlighted fields.', { file: 'Attach a photo of the card' })
  }

  await CustomerDocument.findOneAndUpdate(
    { user: user._id, type: typeCode },
    {
      $set: {
        number: fields.number || '',
        holderName: fields.holderName || '',
        expiryDate: fields.expiryDate || '',
        file: fileId,
        status: 'pending',
        rejectionReason: '',
        reviewedBy: null,
        reviewedAt: null,
        submittedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' }
  )
  const state = await cardState(user)
  notify('ayushman.submitted', user._id, {}, { dedupeKey: `ayushman.submitted:${user._id}:${Date.now()}` })
  return state
}

/** Admin decision on one uploaded document. Returns the customer's new card status. */
export async function reviewDocument(adminId, documentId, decision, reason = '') {
  const doc = await CustomerDocument.findById(documentId)
  if (!doc) throw new ApiError(404, 'Document not found')
  const before = { status: doc.status, rejectionReason: doc.rejectionReason }
  doc.status = decision === 'approve' ? 'approved' : 'rejected'
  doc.rejectionReason = decision === 'reject' ? reason : ''
  doc.reviewedBy = adminId
  doc.reviewedAt = new Date()
  await doc.save()
  const { status } = await refreshStatus(doc.user)
  if (decision === 'approve' && status === 'verified') {
    notify('ayushman.verified', doc.user, {}, { dedupeKey: `ayushman.verified:${doc._id}:${doc.reviewedAt.getTime()}` })
  }
  if (decision === 'reject') {
    notify('ayushman.rejected', doc.user, { reason: reason || 'Please upload a clearer photo of your card.' }, { dedupeKey: `ayushman.rejected:${doc._id}:${doc.reviewedAt.getTime()}` })
  }
  return { doc, before, status }
}

/**
 * Placeholder for a real PM-JAY lookup. No such API is open to private
 * integrators today, so nothing calls this yet: it marks the one seam where a
 * government check would replace (or pre-fill) the admin's review.
 */
export async function verifyWithProvider(/* number */) {
  return { supported: false }
}
