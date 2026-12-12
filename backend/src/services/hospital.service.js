import { Hospital } from '../models/catalog/index.js'
import { Partner } from '../models/partners/index.js'

/**
 * Registered hospitals (Hospital panel at /hospital).
 *
 * A hospital signs up as a Partner (role hospital) and goes through KYC. When
 * an admin approves it, it gets a Hospital catalogue listing — the same
 * directory the website's Ayushman finder and the User app read — linked both
 * ways (Partner.details.hospitalCode ↔ Hospital.partner). From then on the
 * hospital's profile edits, bed counts and availability switch update that
 * listing.
 *
 * Directory rows an admin typed in by hand have no `partner`: customers see
 * them and can call them, but cannot send them an admission request.
 */

/** What the customer-facing listing shows, from the registration profile. */
function listingFields(partner) {
  const d = partner.details || {}
  return {
    name: partner.displayName,
    state: d.state || '',
    city: partner.city,
    area: partner.area,
    address: d.address || '',
    pincode: d.pincode || '',
    phone: d.phone || '',
    emergencyPhone: d.emergencyPhone || '',
    category: d.category || '',
    accreditation: d.accreditation || '',
    about: d.about || '',
    specialities: d.specialities || [],
    emergency24x7: d.emergency24x7 !== false,
    bloodBank: Boolean(d.bloodBank),
    ayushman: d.ayushman?.empanelled !== false,
    ayushmanCode: d.ayushman?.hospitalCode || '',
    ...(d.location?.lat != null ? { location: { lat: d.location.lat, lng: d.location.lng } } : {}),
    // Hidden from customers while the hospital is under re-review or suspended.
    active: partner.status === 'approved',
  }
}

/** Sanctioned beds come from the registration profile; free / ICU counts are the panel's to keep. */
const totalBeds = (partner) => Number(partner.details?.bedCount) || 0

async function newCode() {
  for (let i = 0; i < 10; i++) {
    const code = `hs${Math.floor(10000 + Math.random() * 90000)}`
    if (!(await Hospital.exists({ code }))) return code
  }
  throw new Error('Could not create a hospital code')
}

/** On approval: create (or re-link) the hospital's catalogue listing. Returns the listing. */
export async function ensureListing(partner) {
  let hospital = partner.details?.hospitalCode ? await Hospital.findOne({ code: partner.details.hospitalCode }) : null
  hospital ??= await Hospital.findOne({ partner: partner._id })
  if (!hospital) {
    // A newly approved hospital starts open, with no free beds declared yet.
    hospital = await Hospital.create({
      code: await newCode(),
      partner: partner._id,
      accepting: true,
      beds: { total: totalBeds(partner), available: 0, icu: 0 },
      ...listingFields(partner),
    })
  } else {
    hospital.set({ ...listingFields(partner), partner: partner._id })
    hospital.beds.total = totalBeds(partner)
    await hospital.save()
  }
  if (partner.details?.hospitalCode !== hospital.code) {
    partner.details = { ...(partner.details || {}), hospitalCode: hospital.code }
    partner.markModified('details')
    await partner.save()
  }
  return hospital
}

/**
 * After a profile edit or a status change: keep the listing in step. Only the
 * fields the registration owns are written, so a profile edit never wipes the
 * free / ICU counts the panel keeps. No-op before the first approval.
 */
export async function syncListing(partner) {
  if (!partner.details?.hospitalCode) return null
  return Hospital.findOneAndUpdate(
    { code: partner.details.hospitalCode },
    { $set: { ...listingFields(partner), 'beds.total': totalBeds(partner) } },
    { returnDocument: 'after' }
  )
}

/**
 * The panel declaring its free beds. The model stamps `beds.updatedAt`, so the
 * app can always tell the patient how fresh the number is.
 */
export async function setBeds(hospital, { total, available, icu }) {
  hospital.beds = { total, available, icu }
  await hospital.save()
  return hospital
}

/** The approved partner behind a listing, or null for a directory row staff manage. */
export async function partnerForHospital(hospitalId) {
  const hospital = await Hospital.findById(hospitalId).select('partner').lean()
  if (!hospital?.partner) return null
  const p = await Partner.findById(hospital.partner)
  return p?.status === 'approved' ? p : null
}

/** The app user who runs a hospital (for notifications), or null. */
export async function ownerOf(hospitalId) {
  const p = await partnerForHospital(hospitalId)
  return p?.user ?? null
}
