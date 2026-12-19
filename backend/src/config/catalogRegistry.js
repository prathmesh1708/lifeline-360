import { z } from 'zod'
import * as M from '../models/catalog/index.js'

/**
 * The catalogue resources, in one place. Each entry drives:
 *   - admin CRUD at  /api/v1/admin/catalog/:key   (validation = `schema`)
 *   - public reads at /api/v1/public/catalog/:key (active items, `publicSort`)
 *   - the full snapshot at /api/v1/public/catalog  (everything the User app needs)
 * `refs` lists fields that must match the `code` of an item in another resource.
 */

const code = z
  .string({ error: 'Enter a code' })
  .trim()
  .min(1, 'Enter a code')
  .max(40)
  .regex(/^[a-z0-9][a-z0-9_-]*$/i, 'Letters, numbers, - and _ only')
const text = (max = 200) => z.string().trim().max(max).default('')
const required = (label, max = 200) => z.string({ error: `Enter ${label}` }).trim().min(1, `Enter ${label}`).max(max)
/** Prices are whole rupees everywhere (bills, commission, payouts); only a per-km rate may have paise. */
const money = z.coerce.number({ error: 'Enter an amount' }).int('Whole rupees only').min(0, 'Cannot be negative').max(10_000_000)
const rate = z.coerce.number({ error: 'Enter an amount' }).min(0, 'Cannot be negative').max(100_000)
const count = z.coerce.number().int().min(0).max(1_000_000).default(0)
const strings = (max = 50) => z.array(z.string().trim().min(1).max(300)).max(max).default([])
const url = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || v.startsWith('/api/v1/public/media/') || /^https:\/\/\S+$/.test(v), 'Upload an image or use an https:// link')
  .default('')
const location = z
  .object({
    lat: z.coerce.number().min(-90, 'Latitude is −90 to 90').max(90, 'Latitude is −90 to 90'),
    lng: z.coerce.number().min(-180, 'Longitude is −180 to 180').max(180, 'Longitude is −180 to 180'),
  })
  .partial()
  .optional()
const common = { code, active: z.boolean().default(true), sortOrder: z.coerce.number().int().min(0).max(99999).default(0) }
/**
 * A hospital's beds. A bare number is read as the total, so directory rows
 * loaded from a spreadsheet (or seeded before free counts existed) still work;
 * registered hospitals keep `available` and `icu` current from their panel.
 */
const beds = z.preprocess(
  (v) => (v == null || v === '' ? { total: 0 } : typeof v === 'object' ? v : { total: v }),
  z.object({
    total: count,
    available: count,
    icu: count,
  })
)
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']

const priceNotAboveMrp = (v, ctx) => {
  if (v.price > v.mrp) ctx.addIssue({ code: 'custom', path: ['price'], message: 'Price cannot be more than MRP' })
}

export const CATALOG = {
  specialties: {
    label: 'Specialty',
    Model: M.Specialty,
    schema: z.object({ ...common, label: required('a name', 80), role: text(80) }),
    searchFields: ['code', 'label', 'role'],
  },
  doctors: {
    label: 'Doctor',
    Model: M.Doctor,
    schema: z.object({
      ...common,
      name: required('the name', 100),
      photoUrl: url,
      specialty: code,
      role: text(80),
      degree: text(160),
      experienceYears: z.coerce.number().int().min(0).max(70).default(0),
      rating: z.coerce.number().min(0).max(5).default(0),
      reviews: count,
      feeClinic: money.default(0),
      feeVideo: money.default(0),
      clinic: text(160),
      area: text(100),
      city: text(80),
      languages: strings(15),
      about: text(2000),
      availability: text(120),
      consultDays: z.preprocess((v) => (Array.isArray(v) ? v.map((d) => String(d).trim().toLowerCase().slice(0, 3)) : v), z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], { error: 'Use mon, tue, wed, thu, fri, sat or sun' })).max(7).default(['mon', 'tue', 'wed', 'thu', 'fri', 'sat'])),
      consultHours: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z
        .string()
        .trim()
        .regex(/^(\s*([01]\d|2[0-3]):[0-5]\d\s*-\s*([01]\d|2[0-3]):[0-5]\d\s*)(,\s*([01]\d|2[0-3]):[0-5]\d\s*-\s*([01]\d|2[0-3]):[0-5]\d\s*)*$/, 'Use 24-hour ranges like 10:00-13:00, 17:00-20:00')
        .default('10:00-13:00, 17:00-20:00')),
      slotMinutes: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(5).max(120).default(15)),
      offersVideo: z.boolean().default(true),
    }),
    searchFields: ['code', 'name', 'clinic', 'area', 'city'],
    filterFields: ['specialty'],
    refs: { specialty: 'specialties' },
  },
  'medicine-categories': {
    label: 'Medicine category',
    Model: M.MedicineCategory,
    schema: z.object({
      ...common,
      label: required('a name', 80),
      tintBg: z.string().trim().regex(/^#[0-9a-f]{6}$/i, 'Use a colour like #FDECEC').default('#F2F4F3'),
      tintFg: z.string().trim().regex(/^#[0-9a-f]{6}$/i, 'Use a colour like #D13238').default('#4A5170'),
    }),
    searchFields: ['code', 'label'],
  },
  medicines: {
    label: 'Medicine',
    Model: M.Medicine,
    schema: z
      .object({
        ...common,
        name: required('the name', 160),
        category: code,
        maker: text(100),
        pack: text(100),
        mrp: money,
        price: money,
        rx: z.boolean().default(false),
        about: text(1000),
        imageUrl: url,
      })
      .superRefine(priceNotAboveMrp),
    searchFields: ['code', 'name', 'maker'],
    filterFields: ['category', 'rx'],
    refs: { category: 'medicine-categories' },
  },
  'lab-tests': {
    label: 'Lab test',
    Model: M.LabTest,
    schema: z
      .object({
        ...common,
        name: required('the name', 160),
        kind: z.enum(['package', 'test']).default('test'),
        testsCount: z.coerce.number().int().min(1).max(500).default(1),
        price: money,
        mrp: money,
        turnaround: text(80),
        sample: text(80),
        preparation: text(120),
        includes: strings(100),
        homeCollection: z.boolean().default(true),
        category: text(40),
      })
      .superRefine(priceNotAboveMrp),
    searchFields: ['code', 'name', 'labName'],
    filterFields: ['kind', 'category'],
  },
  'lab-categories': {
    label: 'Lab test category',
    Model: M.LabTestCategory,
    schema: z.object({ ...common, name: required('the name', 80), description: text(200) }),
    searchFields: ['code', 'name'],
  },
  'lab-slots': {
    label: 'Collection slot',
    Model: M.LabSlot,
    schema: z.object({ ...common, label: required('the time window', 40) }),
    searchFields: ['label'],
  },
  'nursing-services': {
    label: 'Nursing service',
    Model: M.NursingService,
    schema: z.object({
      ...common,
      name: required('the name', 100),
      short: text(160),
      about: text(1000),
      imageUrl: url,
      packages: z
        .array(z.object({ code, label: required('a package name', 80), price: money, note: text(120) }))
        .min(1, 'Add at least one package')
        .max(20)
        .refine((list) => new Set(list.map((p) => p.code)).size === list.length, 'Package codes must be unique'),
    }),
    searchFields: ['code', 'name'],
  },
  'ambulance-types': {
    label: 'Ambulance type',
    Model: M.AmbulanceType,
    schema: z
      .object({
        ...common,
        name: required('the name', 80),
        short: text(20),
        note: text(300),
        equipment: strings(30),
        fareMin: money.default(0),
        fareMax: money.default(0),
        baseFare: money.default(0),
        perKm: rate.default(0),
      })
      .superRefine((v, ctx) => {
        if (v.fareMax && v.fareMax < v.fareMin) ctx.addIssue({ code: 'custom', path: ['fareMax'], message: 'Must be at least the minimum fare' })
        if (v.fareMax && v.baseFare > v.fareMax) ctx.addIssue({ code: 'custom', path: ['fareMax'], message: 'Must be at least the base fare, or 0 for no maximum' })
      }),
    searchFields: ['code', 'name'],
  },
  hospitals: {
    label: 'Hospital',
    Model: M.Hospital,
    schema: z.object({
      ...common,
      name: required('the name', 160),
      state: text(80),
      city: required('the city', 80),
      area: text(120),
      address: text(300),
      location,
      phone: text(40),
      beds: beds,
      specialities: strings(40),
      emergency24x7: z.boolean().default(false),
      bloodBank: z.boolean().default(false),
      ayushman: z.boolean().default(false),
      ayushmanCode: text(40),
      category: text(40),
      pincode: text(10),
      emergencyPhone: text(40),
      accreditation: text(80),
      about: text(1000),
      accepting: z.boolean().optional(),
    }),
    searchFields: ['code', 'name', 'city', 'area', 'state'],
    filterFields: ['city', 'state', 'ayushman'],
    publicSort: { state: 1, city: 1, sortOrder: 1, name: 1 },
  },
  labs: {
    label: 'Laboratory',
    Model: M.Lab,
    schema: z.object({ ...common, name: required('the name', 160), city: text(80), area: text(120), address: text(300), phone: text(40), accreditation: text(80) }),
    searchFields: ['code', 'name', 'city', 'area'],
    filterFields: ['city'],
  },
  'blood-banks': {
    label: 'Blood bank',
    Model: M.BloodBank,
    schema: z.object({
      ...common,
      name: required('the name', 160),
      city: text(80),
      area: text(120),
      address: text(300),
      location,
      phone: text(40),
      hours: text(80),
      stock: z.record(z.enum(BLOOD_GROUPS), z.coerce.number().int().min(0).max(100000)).default({}),
      accepting: z.boolean().optional(),
    }),
    searchFields: ['code', 'name', 'city', 'area'],
    filterFields: ['city'],
  },
  'membership-plans': {
    label: 'Membership plan',
    Model: M.MembershipPlan,
    schema: z.object({
      ...common,
      name: required('the name', 60),
      price: z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.number().int('Whole rupees only').min(1, 'At least ₹1, or leave empty').max(1_000_000).nullable()),
      cadence: text(40),
      durationDays: z.coerce.number().int().min(1).max(3660).default(30),
      description: text(300),
      points: strings(20),
      familyMembers: z.coerce.number().int().min(1).max(20).default(1),
      featured: z.boolean().default(false),
    }),
    searchFields: ['code', 'name'],
  },
  'membership-benefits': {
    label: 'Membership benefit',
    Model: M.MembershipBenefit,
    schema: z.object({ ...common, title: required('a title', 80), text: text(300), icon: text(40) }),
    searchFields: ['code', 'title'],
  },
}

export const CATALOG_KEYS = Object.keys(CATALOG)
