import Media from '../../models/content/Media.js'
import { BANNER_STYLES, LOGINS, PLACEMENTS, SCREENS } from '../../config/bannerOptions.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex, listMeta, parseListQuery } from '../../utils/pagination.js'
import { audit } from '../../services/audit.service.js'
import { mediaUrl, mediaUsage } from '../../services/media.service.js'

/** Detect the real image type from its first bytes (never trust the browser's label). */
function sniff(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png'
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.length > 6 && ['GIF87a', 'GIF89a'].includes(buf.toString('ascii', 0, 6))) return 'image/gif'
  return null
}

const out = (m) => ({ id: m._id, url: mediaUrl(m._id), filename: m.filename, contentType: m.contentType, size: m.size, createdAt: m.createdAt })

/** GET /api/v1/admin/media — earlier uploads, newest first, to pick from again. */
export async function list(req, res) {
  const q = parseListQuery(req.query, { maxLimit: 60 })
  const filter = q.search ? { filename: new RegExp(escapeRegex(q.search), 'i') } : {}
  const [items, total] = await Promise.all([Media.find(filter).sort({ createdAt: -1 }).skip(q.skip).limit(q.limit).lean(), Media.countDocuments(filter)])
  res.json({ success: true, data: items.map(out), meta: listMeta(q, total) })
}

/** POST /api/v1/admin/media (multipart, field "file") → { id, url } */
export async function upload(req, res) {
  if (!req.file) throw ApiError.validation('Please correct the highlighted fields.', { file: 'Choose an image' })
  const contentType = sniff(req.file.buffer)
  if (!contentType) throw ApiError.validation('Please correct the highlighted fields.', { file: 'That file is not a PNG, JPG, WebP or GIF picture.' })

  const media = await Media.create({
    filename: req.file.originalname.slice(0, 200),
    contentType,
    size: req.file.size,
    data: req.file.buffer,
    uploadedBy: req.admin._id,
  })
  await audit(req, { action: 'media.upload', entity: 'Media', entityId: media._id, meta: { filename: media.filename, size: media.size } })
  res.status(201).json({ success: true, data: out(media) })
}

/** DELETE /api/v1/admin/media/:id — refused while a banner, setting or catalogue item still shows it. */
export async function remove(req, res) {
  const media = await Media.findById(req.params.id)
  if (!media) throw new ApiError(404, 'Picture not found')
  const usedIn = await mediaUsage(media._id)
  if (usedIn.length) throw new ApiError(409, `This picture is in use: ${usedIn.slice(0, 3).join(', ')}${usedIn.length > 3 ? ` and ${usedIn.length - 3} more` : ''}. Change it there first.`)
  await media.deleteOne()
  await audit(req, { action: 'media.delete', entity: 'Media', entityId: media._id, meta: { filename: media.filename } })
  res.json({ success: true, message: 'Picture deleted' })
}

/** GET /api/v1/admin/banner-options — the choices in the banner form. */
export function bannerOptions(req, res) {
  res.json({ success: true, data: { logins: LOGINS, placements: PLACEMENTS, screens: SCREENS, styles: BANNER_STYLES } })
}
