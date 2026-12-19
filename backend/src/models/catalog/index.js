import mongoose from 'mongoose'

/**
 * Catalogue & directory (Phase 3). Every item has a short, stable `code`
 * (e.g. 'cardio', 'd1', 'bls') that the apps use as its id and that other
 * items reference (doctor.specialty → specialty.code). `active` hides an item
 * from the apps and website without deleting it; `sortOrder` sets display order.
 */

const { Schema } = mongoose
const base = {
  code: { type: String, required: true, unique: true, trim: true },
  active: { type: Boolean, default: true },
  sortOrder: { type: Number, default: 0 },
}
const opts = { timestamps: true }
const point = {
  lat: { type: Number },
  lng: { type: Number },
}
const model = (name, fields, configure) => {
  const schema = new Schema({ ...base, ...fields }, opts)
  schema.index({ active: 1, sortOrder: 1 })
  configure?.(schema)
  return mongoose.model(name, schema)
}

export const Specialty = model('Specialty', {
  label: { type: String, required: true },
  role: { type: String, default: '' }, // e.g. "Cardiologist"
})

export const Doctor = model('Doctor', {
  name: { type: String, required: true },
  photoUrl: { type: String, default: '' },
  specialty: { type: String, required: true }, // Specialty.code
  role: { type: String, default: '' },
  degree: { type: String, default: '' },
  experienceYears: { type: Number, default: 0 },
  rating: { type: Number, default: 0 },
  reviews: { type: Number, default: 0 },
  feeClinic: { type: Number, default: 0 },
  feeVideo: { type: Number, default: 0 },
  clinic: { type: String, default: '' },
  area: { type: String, default: '' },
  city: { type: String, default: '' },
  languages: { type: [String], default: [] },
  about: { type: String, default: '' },
  availability: { type: String, default: '' }, // optional note shown on the card
  consultDays: { type: [String], default: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] },
  consultHours: { type: String, default: '10:00-13:00, 17:00-20:00' },
  slotMinutes: { type: Number, default: 15 },
  offersVideo: { type: Boolean, default: true },
})

export const MedicineCategory = model('MedicineCategory', {
  label: { type: String, required: true },
  tintBg: { type: String, default: '#F2F4F3' },
  tintFg: { type: String, default: '#4A5170' },
})

export const Medicine = model(
  'Medicine',
  {
    name: { type: String, required: true },
    category: { type: String, required: true }, // MedicineCategory.code
    maker: { type: String, default: '' },
    pack: { type: String, default: '' },
    mrp: { type: Number, required: true },
    price: { type: Number, required: true },
    rx: { type: Boolean, default: false },
    about: { type: String, default: '' },
    imageUrl: { type: String, default: '' },
    // Set when a pharmacy added it from the Partner app. It is saved hidden (active: false)
    // and customers see it once an admin switches it on in Catalogue → Medicines.
    addedBy: { type: Schema.Types.ObjectId, ref: 'VendorAccount', default: null },
    addedByName: { type: String, default: '' }, // the pharmacy's name, for the admin list
    // The pharmacy that added it sets its price until an admin changes that price; from then on the admin's applies.
    adminPrice: { type: Boolean, default: false },
  },
  (s) => s.index({ name: 'text', maker: 'text' })
)

export const LabTest = model('LabTest', {
  name: { type: String, required: true },
  kind: { type: String, enum: ['package', 'test'], default: 'test' },
  testsCount: { type: Number, default: 1 },
  price: { type: Number, required: true },
  mrp: { type: Number, required: true },
  turnaround: { type: String, default: '' }, // "Reports in 24 hours"
  sample: { type: String, default: '' },
  preparation: { type: String, default: '' },
  includes: { type: [String], default: [] },
  homeCollection: { type: Boolean, default: true },
  /** LabTestCategory.code, e.g. 'diabetes' (empty = uncategorised). */
  category: { type: String, default: '' },
  /** The registered lab (Laboratory panel) that offers and prices this test; null = Lifeline's own catalogue. */
  lab: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', default: null, index: true },
  labName: { type: String, default: '' },
})

/** Groups for lab tests (Diabetes, Thyroid, Heart…). Managed in Admin → Catalogue; labs pick from them. */
export const LabTestCategory = model('LabTestCategory', {
  name: { type: String, required: true },
  description: { type: String, default: '' },
})

export const LabSlot = model('LabSlot', {
  label: { type: String, required: true }, // "7:00 – 8:00 AM"
})

export const NursingService = model('NursingService', {
  name: { type: String, required: true },
  short: { type: String, default: '' },
  about: { type: String, default: '' },
  imageUrl: { type: String, default: '' },
  packages: [
    new Schema(
      {
        code: { type: String, required: true },
        label: { type: String, required: true },
        price: { type: Number, required: true },
        note: { type: String, default: '' },
      },
      { _id: false }
    ),
  ],
})

export const AmbulanceType = model('AmbulanceType', {
  name: { type: String, required: true },
  short: { type: String, default: '' },
  note: { type: String, default: '' },
  equipment: { type: [String], default: [] },
  /** Shown as a fare range until live pricing (Phase 5/6) uses baseFare + perKm. */
  fareMin: { type: Number, default: 0 },
  fareMax: { type: Number, default: 0 },
  baseFare: { type: Number, default: 0 },
  perKm: { type: Number, default: 0 },
})

/**
 * A hospital's beds, as the hospital itself declares them (nobody reconciles
 * them, like a blood bank's stock). `available` is what a patient sees when
 * choosing where to go, so a stale number sends people to a bed that isn't
 * there — the panel nudges hospitals to keep it current.
 */
const bedCountSchema = new Schema(
  {
    total: { type: Number, default: 0, min: 0 }, // sanctioned beds
    available: { type: Number, default: 0, min: 0 }, // free right now
    icu: { type: Number, default: 0, min: 0 }, // of the free beds, how many are ICU
    updatedAt: Date,
  },
  { _id: false }
)

export const Hospital = model(
  'Hospital',
  {
    name: { type: String, required: true },
    state: { type: String, default: '' },
    city: { type: String, default: '' },
    area: { type: String, default: '' },
    address: { type: String, default: '' },
    location: point,
    phone: { type: String, default: '' },
    beds: { type: bedCountSchema, default: () => ({}) },
    specialities: { type: [String], default: [] },
    emergency24x7: { type: Boolean, default: false },
    bloodBank: { type: Boolean, default: false },
    ayushman: { type: Boolean, default: false }, // PM-JAY empanelled
    /** The hospital's own PM-JAY empanelment code, when it has one. */
    ayushmanCode: { type: String, default: '' },
    category: { type: String, default: '' }, // Government / Private / Trust / Medical college
    pincode: { type: String, default: '' },
    emergencyPhone: { type: String, default: '' },
    accreditation: { type: String, default: '' }, // e.g. NABH
    about: { type: String, default: '' },
    /** Taking new admission requests right now (the panel's switch). Off = listed, but requests are refused. */
    accepting: { type: Boolean, default: true },
    /**
     * The registered partner that runs this hospital from the Hospital panel
     * (/hospital). Empty = a directory row Lifeline staff entered: customers
     * see it and can call it, but cannot send it an admission request.
     */
    partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', default: null },
  },
  (s) => {
    // "Last updated" is the schema's to keep, so no caller can save a bed
    // count without saying when it was declared.
    s.pre('save', function stampBeds() {
      // Not on the first save: a new listing carries the sanctioned total from
      // the registration, which is not the hospital declaring its free beds.
      if (!this.isNew && this.isModified('beds')) this.beds.updatedAt = new Date()
    })
    s.index({ state: 1, city: 1 })
    // The Ayushman finder (website and User app) always filters on these two.
    s.index({ ayushman: 1, active: 1, city: 1 })
    // Which listing a registered hospital runs (hospital.service.js, every panel request).
    s.index({ partner: 1 }, { sparse: true })
  }
)

export const BloodBank = model('BloodBank', {
  name: { type: String, required: true },
  city: { type: String, default: '' },
  area: { type: String, default: '' },
  address: { type: String, default: '' },
  location: point,
  phone: { type: String, default: '' },
  hours: { type: String, default: 'Open 24 hours' },
  /** Units per blood group, e.g. { 'A+': 12 }. Blood banks update this themselves from their panel (/blood-bank). */
  stock: { type: Map, of: Number, default: {} },
  /** Taking new requests right now (the panel's availability switch). Off = shown, but requests are refused. */
  accepting: { type: Boolean, default: true },
  components: { type: [String], default: [] },
  pincode: { type: String, default: '' },
  serviceRadiusKm: { type: Number, default: 0 },
  stockUpdatedAt: Date,
  /** The registered partner that runs this bank from the Blood Bank panel (empty = managed by Lifeline staff). */
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', default: null },
})

/** Partner laboratories that process home-collected samples (Phase 10). */
export const Lab = model('Lab', {
  name: { type: String, required: true },
  city: { type: String, default: '' },
  area: { type: String, default: '' },
  address: { type: String, default: '' },
  phone: { type: String, default: '' },
  accreditation: { type: String, default: '' }, // e.g. NABL MC-1234
})

export const MembershipPlan = model('MembershipPlan', {
  name: { type: String, required: true },
  price: { type: Number, default: null }, // null = "announced at launch"
  cadence: { type: String, default: '' }, // "per month"
  durationDays: { type: Number, default: 30 },
  description: { type: String, default: '' },
  points: { type: [String], default: [] },
  familyMembers: { type: Number, default: 1 },
  featured: { type: Boolean, default: false },
})

export const MembershipBenefit = model('MembershipBenefit', {
  title: { type: String, required: true },
  text: { type: String, default: '' },
  icon: { type: String, default: '' },
})
