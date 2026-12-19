import mongoose from 'mongoose'

/**
 * An uploaded image stored inside MongoDB (all data lives in the one database).
 * Served at GET /api/v1/public/media/:id. Kept small (≤ 4 MB) — fine for
 * banners and icons; large files move to cloud storage in a later phase.
 */
const mediaSchema = new mongoose.Schema(
  {
    filename: String,
    contentType: { type: String, required: true },
    size: Number,
    data: { type: Buffer, required: true, select: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser' },
  },
  { timestamps: true }
)

export default mongoose.model('Media', mediaSchema)
