import mongoose from 'mongoose'

/** Promotional / informational banner shown in an app or on the website. */
const bannerSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, trim: true, default: '' },
    /** Coloured words after the title, e.g. “whole family”. */
    accent: { type: String, trim: true, default: '' },
    /** builtin:<app>/<file> (a photo shipped with the app), /api/v1/public/media/<id>, or https://… */
    imageUrl: { type: String, default: '' },
    /** 'photo' = photo with text, 'poster' = the picture alone. Unset on banners made before this existed. */
    style: { type: String, enum: ['photo', 'poster'] },
    /** Button text; empty = no button. Unset on older banners, which show “Learn more”. */
    ctaLabel: { type: String, trim: true },
    background: { type: String, default: '' }, // #RRGGBB, empty = the app's own tint
    /** Which logins of the Driver / Partner app see it; empty = all. */
    logins: { type: [String], default: [] },
    apps: { type: [String], default: ['user'] }, // web | user | driver | partner
    placement: { type: String, default: 'home' },
    linkType: { type: String, enum: ['none', 'service', 'screen', 'url'], default: 'none' },
    linkValue: { type: String, default: '' },
    sortOrder: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    startsAt: Date,
    endsAt: Date,
  },
  { timestamps: true }
)

export default mongoose.model('Banner', bannerSchema)
