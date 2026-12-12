import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'

/** Admin-panel staff. Separate from app users: email + password (+ optional TOTP). */
const adminUserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, default: '' },
    password: { type: String, required: true, select: false },
    role: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminRole', required: true },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    /** Partner staff (Phase 10): limited to one lab or blood bank (catalogue code). Empty = Lifeline 360 staff. */
    scope: { kind: { type: String, enum: ['', 'lab', 'blood_bank', 'hospital'], default: '' }, code: { type: String, default: '' }, name: { type: String, default: '' } },

    twoFactorEnabled: { type: Boolean, default: false },
    /** AES-encrypted base32 secret (see utils/crypto.js). */
    twoFactorSecret: { type: String, select: false },

    failedLogins: { type: Number, default: 0 },
    lockedUntil: Date,
    passwordChangedAt: Date,
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
    lastLoginAt: Date,
    lastLoginIp: String,
  },
  { timestamps: true }
)

adminUserSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return
  this.password = await bcrypt.hash(this.password, 12)
  if (!this.isNew) this.passwordChangedAt = new Date()
})

adminUserSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password)
}

adminUserSchema.methods.isLocked = function isLocked() {
  return Boolean(this.lockedUntil && this.lockedUntil > new Date())
}

adminUserSchema.methods.toPublic = function toPublic() {
  const role = this.role && this.role.key ? this.role : null
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    phone: this.phone,
    status: this.status,
    twoFactorEnabled: this.twoFactorEnabled,
    scope: this.scope?.kind ? { kind: this.scope.kind, code: this.scope.code, name: this.scope.name } : null,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
    role: role
      ? { id: role._id, key: role.key, name: role.name, permissions: role.permissions }
      : this.role,
  }
}

export default mongoose.model('AdminUser', adminUserSchema)
