import mongoose from 'mongoose'

/** A question and answer, for the website or one of the apps. */
const faqSchema = new mongoose.Schema(
  {
    audience: { type: String, enum: ['web', 'user', 'driver', 'partner'], default: 'web' },
    category: { type: String, required: true, trim: true }, // e.g. 'ambulance'
    categoryLabel: { type: String, required: true, trim: true }, // e.g. 'Ambulance'
    question: { type: String, required: true, trim: true },
    answer: { type: String, required: true, trim: true },
    featured: { type: Boolean, default: false },
    /** Logins of the Driver or Partner app that see it; empty = all of them. */
    logins: { type: [String], default: [] },
    /** Service pages this question also appears on, e.g. ['ambulance']. */
    services: { type: [String], default: [] },
    sortOrder: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
)

faqSchema.index({ audience: 1, active: 1, sortOrder: 1 })

export default mongoose.model('Faq', faqSchema)
