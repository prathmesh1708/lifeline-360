import mongoose from 'mongoose'
import { refByRoleField } from '../auth/accounts.js'

const { Schema } = mongoose

export const PARTNER_ROLES = [
  'driver',
  'medicine_delivery',
  'vendor',
  'caretaker',
  'blood_bank',
  'lab',
  'hospital',
]

/**
 * Roles that have an admin-managed document checklist. Partners upload theirs
 * during registration; `customer` is the Ayushman (PM-JAY) card a customer
 * uploads in the User app before asking a hospital for admission.
 */
export const DOC_TYPE_ROLES = [...PARTNER_ROLES, 'customer']
/**
 * draft     – signing up, documents not sent yet
 * pending   – sent for review (in the admin KYC queue)
 * approved  – can work (receive trips / orders / bookings)
 * rejected  – needs changes; the partner fixes and resubmits
 * suspended – stopped by an admin after approval
 */
export const PARTNER_STATUSES = ['draft', 'pending', 'approved', 'rejected', 'suspended']
export const DOC_STATUSES = ['pending', 'approved', 'rejected']

/**
 * A person's work profile for one partner role. Driver / vendor / caretaker
 * specifics live in `details` (validated per role in validation/partnerSchemas.js).
 */
const partnerSchema = new Schema(
  {
    // The partner's login account, in the collection for `role` (driver_logins, medicine_partner_logins, …).
    user: { type: Schema.Types.ObjectId, ref: refByRoleField('role'), required: true },
    role: { type: String, enum: PARTNER_ROLES, required: true },
    status: { type: String, enum: PARTNER_STATUSES, default: 'draft' },
    displayName: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    area: { type: String, trim: true, default: '' },
    details: { type: Schema.Types.Mixed, default: {} },
    profileCompleted: { type: Boolean, default: false },
    bank: {
      holder: { type: String, default: '' },
      bankName: { type: String, default: '' },
      ifsc: { type: String, default: '' },
      last4: { type: String, default: '' },
      /** Full account number, AES-encrypted (utils/crypto.js). Never sent to apps. */
      accountEnc: { type: String, default: '', select: false },
    },
    submittedAt: Date,
    reviewedAt: Date,
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    rejectionReason: { type: String, default: '' },
    approvedAt: Date,
    /** Vendors: accepting orders right now (the app's Open/Closed switch). */
    storeOpen: { type: Boolean, default: false },
    /** Caretakers: taking new requests right now (the app's Available switch). */
    available: { type: Boolean, default: false },
    /**
     * Hospitals keep nothing operational here: their beds and the "taking
     * requests" switch live on their Hospital listing (models/catalog), the
     * one copy customers read — same as a blood bank's stock.
     */
    /** Caretakers: weekly slots ({ mon: ['morning', ...] }) and leave days (YYYY-MM-DD). */
    availability: {
      schedule: { type: Schema.Types.Mixed, default: {} },
      leaveDates: { type: [String], default: [] },
    },
  },
  { timestamps: true }
)
partnerSchema.index({ user: 1, role: 1 }, { unique: true })
partnerSchema.index({ role: 1, status: 1, submittedAt: 1 })

export const Partner = mongoose.model('Partner', partnerSchema)

/** Which documents each role must upload. Managed in Admin → KYC queue → Document types. */
const kycDocTypeSchema = new Schema(
  {
    role: { type: String, enum: DOC_TYPE_ROLES, required: true },
    code: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    numberLabel: { type: String, default: '' }, // empty = no number asked
    needsExpiry: { type: Boolean, default: false },
    // The number / expiry alone is accepted without a photo. Ignored when the type asks for neither.
    photoOptional: { type: Boolean, default: false },
    required: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
)
kycDocTypeSchema.index({ role: 1, code: 1 }, { unique: true })

export const KycDocType = mongoose.model('KycDocType', kycDocTypeSchema)

/** The latest upload of one document type by one partner (re-uploading replaces it). */
const kycDocumentSchema = new Schema(
  {
    partner: { type: Schema.Types.ObjectId, ref: 'Partner', required: true },
    type: { type: String, required: true }, // KycDocType.code
    number: { type: String, default: '' },
    expiryDate: { type: String, default: '' }, // YYYY-MM-DD
    file: { type: Schema.Types.ObjectId, ref: 'PrivateFile', default: null }, // null = sent without a photo (KycDocType.photoOptional)
    status: { type: String, enum: DOC_STATUSES, default: 'pending' },
    rejectionReason: { type: String, default: '' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    reviewedAt: Date,
  },
  { timestamps: true }
)
kycDocumentSchema.index({ partner: 1, type: 1 }, { unique: true })

export const KycDocument = mongoose.model('KycDocument', kycDocumentSchema)

/**
 * A customer's own verification document — today the Ayushman (PM-JAY) card.
 * Separate from KycDocument because that one belongs to a Partner profile:
 * keeping them apart leaves partner KYC untouched and makes "is this customer
 * verified?" one lookup. Its types are the KycDocTypes with role 'customer'.
 */
const customerDocumentSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'CustomerAccount', required: true },
    type: { type: String, required: true }, // KycDocType.code (role 'customer')
    number: { type: String, default: '' }, // card / PM-JAY number
    holderName: { type: String, default: '' },
    expiryDate: { type: String, default: '' }, // YYYY-MM-DD
    file: { type: Schema.Types.ObjectId, ref: 'PrivateFile', default: null },
    status: { type: String, enum: DOC_STATUSES, default: 'pending' },
    rejectionReason: { type: String, default: '' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    reviewedAt: Date,
    submittedAt: Date,
  },
  { timestamps: true }
)
customerDocumentSchema.index({ user: 1, type: 1 }, { unique: true })
customerDocumentSchema.index({ status: 1, submittedAt: 1 })

export const CustomerDocument = mongoose.model('CustomerDocument', customerDocumentSchema)

/**
 * A private upload (KYC documents) stored in MongoDB. Never public: only its
 * owner (GET /api/v1/partner/files/:id) and admins with kyc.view
 * (GET /api/v1/admin/files/:id) can download it.
 */
const privateFileSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, required: true }, // the uploader's person id (see models/auth/accounts.js)
    purpose: { type: String, default: 'kyc' },
    filename: String,
    contentType: { type: String, required: true },
    size: Number,
    data: { type: Buffer, required: true, select: false },
    /** Prescriptions only: what was read off the photo (services/rxRead.service.js). */
    extraction: {
      status: { type: String, enum: ['pending', 'done', 'failed', 'off'] },
      isPrescription: Boolean,
      doctor: String,
      date: String,
      lines: { type: Array, default: undefined },
      at: Date,
    },
  },
  { timestamps: true }
)

export const PrivateFile = mongoose.model('PrivateFile', privateFileSchema)
