import { RIDER_PHOTO, sendPrivateFile } from '../../services/partner.service.js'
import { readFileToken } from '../../utils/signedLink.js'
import { ApiError } from '../../utils/ApiError.js'

/** GET /api/v1/public/files/:token — a private file through a short-lived signed link (lab reports, a rider's photo). */
export async function signedFile(req, res) {
  const fileId = readFileToken(req.params.token)
  if (!fileId) throw new ApiError(410, 'This link has expired. Open it again from the app.', { code: 'LINK_EXPIRED' })
  // The website shows rider photos from the API's own address, which helmet blocks by default.
  res.set('Cross-Origin-Resource-Policy', 'cross-origin')
  await sendPrivateFile(res, fileId, { purpose: { $in: ['lab_report', RIDER_PHOTO.purpose] } })
}
