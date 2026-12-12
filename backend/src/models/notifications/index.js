import mongoose from 'mongoose'

const { Schema, model } = mongoose

/** One message in a person's in-app inbox (Phase 10). */
const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, required: true }, // person id (see models/auth/accounts.js); `app` says which login's inbox
    /** Which app shows it; broadcasts to partners use 'partner'. Empty = every app the person uses. */
    app: { type: String, enum: ['user', 'driver', 'partner', 'bloodbank', 'lab', 'hospital', ''], default: '' },
    key: { type: String, default: '' }, // template key or 'broadcast'
    service: { type: String, default: '' },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    /** What to open when tapped, e.g. { type: 'medicine', id }. */
    ref: { type: { type: String }, id: String },
    readAt: Date,
    campaign: { type: Schema.Types.ObjectId, ref: 'Campaign' },
    /** Stops the same event notifying twice (e.g. one notice per booking status). */
    dedupeKey: { type: String },
  },
  { timestamps: true }
)
notificationSchema.index({ user: 1, createdAt: -1 })
notificationSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } })
// Inbox items older than 90 days are removed automatically.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 })
export const Notification = model('Notification', notificationSchema)

/** Admin's edits to a built-in template (title, text, on/off, push). */
export const NotificationTemplate = model(
  'NotificationTemplate',
  new Schema(
    {
      key: { type: String, required: true, unique: true },
      title: String,
      body: String,
      active: { type: Boolean, default: true },
      push: { type: Boolean, default: true },
      updatedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    },
    { timestamps: true }
  )
)

/** A broadcast sent from the admin panel. */
export const Campaign = model(
  'Campaign',
  new Schema(
    {
      title: { type: String, required: true },
      body: { type: String, required: true },
      audience: { type: String, enum: ['customers', 'drivers', 'vendors', 'caretakers', 'partners', 'everyone'], required: true },
      city: { type: String, default: '' },
      push: { type: Boolean, default: true },
      recipients: { type: Number, default: 0 },
      pushed: { type: Number, default: 0 },
      sentBy: { type: Schema.Types.ObjectId, ref: 'AdminUser' },
    },
    { timestamps: true }
  )
)
