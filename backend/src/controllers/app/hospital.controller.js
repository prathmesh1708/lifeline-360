import HospitalRequest from '../../models/bookings/HospitalRequest.js'
import { Hospital } from '../../models/catalog/index.js'
import { PrivateFile } from '../../models/partners/index.js'
import { cardState, uploadDocument as uploadCard } from '../../services/ayushman.service.js'
import { cancelRequest, createRequest, requestOut } from '../../services/hospitalRequest.service.js'
import { sendPrivateFile, storePrivateFile } from '../../services/partner.service.js'
import { ayushmanFieldsSchema } from '../../validation/partnerSchemas.js'
import { distanceKm, isPoint } from '../../services/geo.js'
import { escapeRegex } from '../../utils/pagination.js'
import { ApiError } from '../../utils/ApiError.js'

/**
 * User app: the Ayushman (PM-JAY) card and the hospitals that accept it.
 * The card must be verified by an admin before a hospital can be asked for
 * admission — see services/ayushman.service.js.
 */

/* ----------------------------------------------------------- the card */

/** GET /api/v1/app/ayushman — card status and the documents the admin asks for. */
export async function card(req, res) {
  res.json({ success: true, data: await cardState(req.user) })
}

/** POST /api/v1/app/ayushman/documents/:type — upload or replace the card photo (multipart). */
export async function uploadCardDocument(req, res) {
  const parsed = ayushmanFieldsSchema.safeParse(req.body || {})
  if (!parsed.success) {
    const fieldErrors = {}
    for (const issue of parsed.error.issues) fieldErrors[issue.path.join('.') || '_form'] ??= issue.message
    throw ApiError.validation('Please correct the highlighted fields.', fieldErrors)
  }
  res.json({ success: true, data: await uploadCard(req.user, req.params.type, parsed.data, req.file) })
}

/** GET /api/v1/app/ayushman/files/:id — the customer's own upload, nobody else's. */
export async function cardFile(req, res) {
  await sendPrivateFile(res, req.params.id, { owner: req.user._id })
}

/* ------------------------------------------------------- the hospitals */

const listingOut = (h, from) => ({
  id: h._id,
  code: h.code,
  name: h.name,
  state: h.state,
  city: h.city,
  area: h.area,
  address: h.address,
  pincode: h.pincode,
  phone: h.phone,
  emergencyPhone: h.emergencyPhone,
  category: h.category,
  accreditation: h.accreditation,
  about: h.about,
  specialities: h.specialities || [],
  beds: { total: h.beds?.total ?? 0, available: h.beds?.available ?? 0, icu: h.beds?.icu ?? 0, updatedAt: h.beds?.updatedAt ?? null },
  emergency24x7: Boolean(h.emergency24x7),
  bloodBank: Boolean(h.bloodBank),
  ayushman: Boolean(h.ayushman),
  location: h.location?.lat != null ? { lat: h.location.lat, lng: h.location.lng } : null,
  /** Registered hospitals take admission requests in-app; the rest are directory rows to call. */
  registered: Boolean(h.partner),
  accepting: Boolean(h.partner) && h.accepting !== false,
  distanceKm: from && h.location?.lat != null ? Math.round(distanceKm(from, h.location) * 10) / 10 : null,
})

/**
 * GET /api/v1/app/hospitals?city&state&speciality&search&lat&lng&registered=1
 * Ayushman-empanelled hospitals, nearest first when a position is sent.
 */
export async function list(req, res) {
  const filter = { active: true, ayushman: true }
  if (req.query.city) filter.city = new RegExp(`^${escapeRegex(String(req.query.city))}$`, 'i')
  if (req.query.state) filter.state = new RegExp(`^${escapeRegex(String(req.query.state))}$`, 'i')
  if (req.query.speciality) filter.specialities = new RegExp(escapeRegex(String(req.query.speciality)), 'i')
  if (req.query.registered === '1') filter.partner = { $ne: null }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search)), 'i')
    filter.$or = [{ name: rx }, { area: rx }, { city: rx }]
  }
  const from = isPoint({ lat: Number(req.query.lat), lng: Number(req.query.lng) }) ? { lat: Number(req.query.lat), lng: Number(req.query.lng) } : null
  const rows = await Hospital.find(filter).limit(200).lean()
  const items = rows.map((h) => listingOut(h, from))
  items.sort((a, b) => {
    if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm
    // Hospitals that answer in-app come before directory-only rows.
    if (a.registered !== b.registered) return a.registered ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  res.json({ success: true, data: items })
}

export async function getOne(req, res) {
  const h = await Hospital.findOne({ _id: req.params.id, active: true }).lean()
  if (!h) throw new ApiError(404, 'Hospital not found')
  const from = isPoint({ lat: Number(req.query.lat), lng: Number(req.query.lng) }) ? { lat: Number(req.query.lat), lng: Number(req.query.lng) } : null
  res.json({ success: true, data: listingOut(h, from) })
}

/* -------------------------------------------------- admission requests */

/** POST /api/v1/app/hospitals/:id/requests */
export async function createRequestCtl(req, res) {
  const r = await createRequest(req.user._id, req.params.id, req.body)
  res.status(201).json({ success: true, data: requestOut(r) })
}

/** POST /api/v1/app/hospital-requests/attachments — a report or referral letter to attach (multipart). */
export async function uploadAttachment(req, res) {
  const stored = await storePrivateFile(req.file, req.user._id, 'hospital')
  res.status(201).json({ success: true, data: { id: stored._id, filename: stored.filename, contentType: stored.contentType } })
}

export async function listRequests(req, res) {
  const items = await HospitalRequest.find({ customer: req.user._id }).sort({ createdAt: -1 }).limit(50)
  res.json({ success: true, data: items.map((r) => requestOut(r)) })
}

export async function getRequest(req, res) {
  const r = await HospitalRequest.findOne({ _id: req.params.id, customer: req.user._id })
  if (!r) throw new ApiError(404, 'Request not found')
  res.json({ success: true, data: requestOut(r) })
}

export async function cancel(req, res) {
  const r = await cancelRequest(req.params.id, { by: 'customer', reason: req.body?.reason || '', customerId: req.user._id })
  res.json({ success: true, data: requestOut(r) })
}

/** GET /api/v1/app/hospital-requests/:id/files/:fileId — an attachment the customer sent. */
export async function requestFile(req, res) {
  const r = await HospitalRequest.findOne({ _id: req.params.id, customer: req.user._id }).select('attachments').lean()
  if (!r?.attachments?.some((a) => String(a) === req.params.fileId)) throw new ApiError(404, 'File not found')
  await sendPrivateFile(res, req.params.fileId, { owner: req.user._id })
}

/** Attachments the customer uploaded but never attached are cleaned up with the request. */
export async function dropAttachment(req, res) {
  await PrivateFile.deleteOne({ _id: req.params.fileId, owner: req.user._id, purpose: 'hospital' })
  res.json({ success: true, message: 'Attachment removed' })
}
