import {
  KycDocType,
  KycDocument,
  Partner,
  PrivateFile,
} from '../models/partners/index.js'
import { ApiError } from '../utils/ApiError.js'

/**
 * A delivery rider's photo: reviewed like any other document, then shown to the
 * customer whose order they carry. Its own file purpose, so the public link
 * that serves it can never open an Aadhaar or a licence.
 */
export const RIDER_PHOTO = { role: 'medicine_delivery', type: 'photo', purpose: 'rider_photo' }
export const isRiderPhoto = (role, type) => role === RIDER_PHOTO.role && type === RIDER_PHOTO.type

/** File id of the rider's approved photo, or null. */
export async function approvedRiderPhoto(partnerId) {
  const doc = await KycDocument.findOne({ partner: partnerId, type: RIDER_PHOTO.type, status: 'approved' }).select('file').lean()
  return doc?.file ?? null
}

const todayIso = () => new Date().toISOString().slice(0, 10)

/** Which partner role this request acts as: the Driver app → driver; the Partner app → the person's vendor/caretaker role. */
export function roleForRequest(req) {
  if (req.clientApp === 'driver') {
    // The Driver app has two logins: ambulance drivers and medicine delivery riders.
    if (!['driver', 'medicine_delivery'].includes(req.user.role))
      throw new ApiError(403, 'Sign in to the Driver app first', {
        code: 'NOT_A_PARTNER',
      })
    return req.user.role
  }
  if (req.clientApp === 'partner') {
    const role = ['vendor', 'caretaker'].includes(req.user.role) ? req.user.role : null
    if (!role)
      throw new ApiError(403, 'Sign in to the Partner app first', {
        code: 'NOT_A_PARTNER',
      })
    return role
  }
  if (req.clientApp === 'bloodbank') {
    if (req.user.role !== 'blood_bank')
      throw new ApiError(403, 'Sign in to the Blood Bank panel first', {
        code: 'NOT_A_PARTNER',
      })
    return 'blood_bank'
  }
  if (req.clientApp === 'hospital') {
    if (req.user.role !== 'hospital')
      throw new ApiError(403, 'Sign in to the Hospital panel first', {
        code: 'NOT_A_PARTNER',
      })
    return 'hospital'
  }
  if (req.clientApp === 'lab') {
    if (req.user.role !== 'lab')
      throw new ApiError(403, 'Sign in to the Laboratory panel first', {
        code: 'NOT_A_PARTNER',
      })
    return 'lab'
  }
  throw new ApiError(403, 'Use the Driver or Partner app', { code: 'WRONG_APP' })
}

/** The person's profile for a role, created as a draft the first time. */
export async function getOrCreatePartner(user, role) {
  return Partner.findOneAndUpdate(
    { user: user._id, role },
    {
      $setOnInsert: {
        user: user._id,
        role,
        displayName: user.name || '',
        status: 'draft',
      },
    },
    { upsert: true, returnDocument: 'after' }
  )
}

/**
 * An admin's label for the number a document carries, in the middle of a
 * sentence: "Licence number" → "licence number", but "PAN" and
 * "PM-JAY / card number" keep their capitals, because lower-casing an acronym
 * reads like a typo to the person being asked for it.
 */
export const numberLabelInSentence = (label = '') =>
  /[A-Z]/.test(label.slice(1)) ? label : label.toLowerCase()

/** A document is expired when its expiry date has passed (computed, so it never goes stale). */
export const isExpired = (doc) => Boolean(doc?.expiryDate && doc.expiryDate < todayIso())

/** Whether a document of this type can be sent without a photo: only when there is a number or expiry to verify instead. */
export const photoOptional = (type) =>
  Boolean(type.photoOptional && (type.numberLabel || type.needsExpiry))

/**
 * Every active document type for the role, each with the partner's latest upload.
 * `state` is what the apps show: missing | pending | approved | rejected | expired.
 */
export async function documentChecklist(partner) {
  const [types, docs] = await Promise.all([
    KycDocType.find({ role: partner.role, active: true })
      .sort({ sortOrder: 1, createdAt: 1 })
      .lean(),
    KycDocument.find({ partner: partner._id }).lean(),
  ])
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

/** Why a partner can't be submitted / approved yet (empty list = ready). */
export function blockers(partner, checklist, { forApproval = false } = {}) {
  const out = []
  if (!partner.profileCompleted) out.push('Complete your profile details')
  if (partner.role === 'driver' && !partner.details?.vehicle?.plate)
    out.push('Add your ambulance details')
  if (partner.role === 'medicine_delivery') {
    if (!partner.details?.vehicle?.plate) out.push('Add your vehicle details')
    if (!partner.details?.dob) out.push('Add your date of birth')
  }
  if (partner.role === 'blood_bank' && !partner.details?.location?.lat)
    out.push('Set your blood bank’s location on the map')
  if (partner.role === 'hospital') {
    if (!partner.details?.location?.lat)
      out.push('Set your hospital’s location on the map')
    if (
      partner.details?.ayushman?.empanelled !== false &&
      !partner.details?.ayushman?.hospitalCode
    )
      out.push('Add your PM-JAY empanelment code')
  }
  for (const item of checklist.filter((c) => c.required)) {
    if (item.state === 'missing') out.push(`Upload: ${item.title}`)
    else if (item.state === 'rejected') out.push(`Re-upload: ${item.title}`)
    else if (item.state === 'expired') out.push(`Expired: ${item.title}`)
    else if (forApproval && item.state !== 'approved')
      out.push(`Not yet approved: ${item.title}`)
  }
  return out
}

/**
 * For a registration still in draft: how far the person got, for the admin
 * list ("Stopped at: documents 1/3"). `null` once it has been submitted.
 */
export function registrationProgress(partner, checklist) {
  if (partner.status !== 'draft') return null
  const required = checklist.filter((c) => c.required)
  const uploaded = required.filter((c) =>
    ['pending', 'approved'].includes(c.state)
  ).length
  const started = Object.values(partner.details || {}).some(
    (v) => v !== '' && v != null && !(Array.isArray(v) && !v.length)
  )
  let stage
  let label
  if (!partner.profileCompleted) {
    stage = started ? 'profile' : 'signed_up'
    label = started ? 'Filling in profile' : 'Signed up, nothing filled yet'
  } else if (partner.role === 'driver' && !partner.details?.vehicle?.plate) {
    stage = 'vehicle'
    label = 'Ambulance details'
  } else if (
    (partner.role === 'blood_bank' || partner.role === 'hospital') &&
    !partner.details?.location?.lat
  ) {
    stage = 'location'
    label = 'Location on the map'
  } else if (uploaded < required.length) {
    stage = 'documents'
    label = `Documents (${uploaded}/${required.length} uploaded)`
  } else {
    stage = 'ready'
    label = 'Ready, not submitted'
  }
  return { stage, label, documentsUploaded: uploaded, documentsRequired: required.length }
}

/** Partner as the apps see it (no encrypted bank number). */
export function partnerOut(p) {
  const obj = typeof p.toObject === 'function' ? p.toObject() : { ...p }
  if (obj.bank) delete obj.bank.accountEnc
  return {
    id: obj._id,
    role: obj.role,
    status: obj.status,
    displayName: obj.displayName,
    city: obj.city,
    area: obj.area,
    details: obj.details,
    profileCompleted: obj.profileCompleted,
    bank: obj.bank,
    submittedAt: obj.submittedAt,
    reviewedAt: obj.reviewedAt,
    rejectionReason: obj.rejectionReason,
    approvedAt: obj.approvedAt,
  }
}

/* ------------------------------------------------------------- files */

const MAX_BYTES = 5 * 1024 * 1024

/** Real type from the first bytes: PDF, PNG, JPEG or WebP. */
function sniff(buf) {
  if (buf.length > 4 && buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf'
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG')
    return 'image/png'
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return 'image/jpeg'
  if (
    buf.length > 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'image/webp'
  return null
}

export async function storePrivateFile(file, ownerId, purpose = 'kyc', { imageOnly = false } = {}) {
  if (!file)
    throw ApiError.validation('Please correct the highlighted fields.', {
      file: 'Attach a photo or PDF of the document',
    })
  if (file.size > MAX_BYTES)
    throw ApiError.validation('Please correct the highlighted fields.', {
      file: 'The file is larger than 5 MB',
    })
  const contentType = sniff(file.buffer)
  if (!contentType)
    throw ApiError.validation('Please correct the highlighted fields.', {
      file: 'Upload a JPG, PNG, WebP or PDF',
    })
  if (imageOnly && contentType === 'application/pdf')
    throw ApiError.validation('Please correct the highlighted fields.', {
      file: 'Upload a photo (JPG, PNG or WebP), not a PDF',
    })
  return PrivateFile.create({
    owner: ownerId,
    purpose,
    filename: String(file.originalname || 'document').slice(0, 200),
    contentType,
    size: file.size,
    data: file.buffer,
  })
}

export async function sendPrivateFile(res, fileId, filter = {}) {
  const file = await PrivateFile.findOne({ _id: fileId, ...filter }).select('+data')
  if (!file) throw new ApiError(404, 'File not found')
  res.set({
    'Content-Type': file.contentType,
    'Content-Length': file.data.length,
    'Content-Disposition': `inline; filename="${file.filename.replace(/[^\w.-]/g, '_')}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  })
  res.end(file.data)
}
