import mongoose from 'mongoose'

/** A signed-in phone (or browser, for web push), for push notifications over FCM. */
const deviceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, required: true }, // person id of the login signed in on `app`
    app: { type: String, enum: ['user', 'driver', 'partner'], required: true },
    platform: { type: String, enum: ['android', 'ios', 'web'], required: true },
    fcmToken: { type: String, required: true, unique: true },
    appVersion: { type: String, default: '' },
    deviceModel: { type: String, default: '' },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
)

deviceSchema.index({ user: 1, app: 1 })

export default mongoose.model('Device', deviceSchema)
