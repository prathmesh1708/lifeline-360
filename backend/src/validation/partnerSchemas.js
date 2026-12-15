import { z } from 'zod'
import { DOC_TYPE_ROLES } from '../models/partners/index.js'

const text = (max = 120) => z.string().trim().max(max).default('')
const req = (what, max = 120) =>
  z
    .string({ error: `Enter ${what}` })
    .trim()
    .min(1, `Enter ${what}`)
    .max(max)
const list = (max = 20) => z.array(z.string().trim().min(1).max(60)).max(max).default([])
const years = z.coerce
  .number({ error: 'Enter a number' })
  .int()
  .min(0, 'Cannot be negative')
  .max(60, 'That looks too high')
  .default(0)
const time = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, e.g. 09:00')

/** Indian vehicle number, e.g. KA01AB1234 / KA 01 AB 1234 / 22BH1234AA. Stored without spaces, upper-case. */
const plate = z
  .string({ error: 'Enter the vehicle number' })
  .trim()
  .transform((v) => v.toUpperCase().replace(/[\s-]/g, ''))
  .refine(
    (v) =>
      /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(v) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(v),
    'Enter a valid vehicle number, e.g. KA01AB1234'
  )

/** A date of birth that is at least `minAge` years ago. Delivery riders must be adults. */
const dobAtLeast = (minAge) =>
  z
    .string({ error: 'Enter your date of birth' })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD')
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`)
      if (Number.isNaN(d.getTime())) return false
      const cutoff = new Date()
      cutoff.setUTCFullYear(cutoff.getUTCFullYear() - minAge)
      return d <= cutoff
    }, `You must be at least ${minAge} to register`)

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

/** Role-specific profile. `displayName` is the name shown to customers and admins. */
export const PROFILE_SCHEMAS = {
  driver: z.object({
    displayName: req('your full name', 80),
    city: req('your city', 80),
    area: text(80),
    details: z.object({
      email: z
        .union([
          z.literal(''),
          z.string().trim().toLowerCase().email('Enter a valid email'),
        ])
        .default(''),
      experienceYears: years,
      languages: list(10),
      vehicle: z
        .object({
          type: req('the ambulance type', 40), // AmbulanceType.code, checked in the controller
          plate,
          model: req('the vehicle model', 80),
          year: z.coerce
            .number()
            .int()
            .min(1990, 'Too old')
            .max(new Date().getFullYear() + 1, 'Check the year')
            .optional(),
          equipment: list(30),
        })
        .optional(),
    }),
  }),
  /** Medicine delivery rider (Driver app). Its own login collection: medicine_delivery_logins. */
  medicine_delivery: z.object({
    displayName: req('your full name', 80),
    city: req('your city', 80),
    area: text(80),
    details: z.object({
      email: z
        .union([
          z.literal(''),
          z.string().trim().toLowerCase().email('Enter a valid email'),
        ])
        .default(''),
      dob: dobAtLeast(18),
      languages: list(10),
      vehicle: z
        .object({
          kind: z.enum(['bike', 'scooter', 'other'], {
            error: 'Choose bike, scooter or other',
          }),
          plate,
          model: req('the vehicle model', 80),
          year: z.coerce
            .number()
            .int()
            .min(1990, 'Too old')
            .max(new Date().getFullYear() + 1, 'Check the year')
            .optional(),
        })
        .optional(),
    }),
  }),
  vendor: z.object({
    displayName: req('the store name', 100),
    city: req('the city', 80),
    area: req('the area', 80),
    details: z.object({
      ownerName: req('the owner’s name', 80),
      pharmacistName: text(80),
      pharmacistReg: text(60),
      drugLicence: text(60),
      gstin: z
        .string()
        .trim()
        .toUpperCase()
        .refine((v) => v === '' || GSTIN.test(v), 'Enter a valid 15-character GSTIN')
        .default(''),
      address: req('the store address', 300),
      pincode: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Enter a 6-digit pincode'),
      opensAt: time.default('09:00'),
      closesAt: time.default('21:00'),
      deliveryRadiusKm: z.coerce
        .number()
        .min(1, 'At least 1 km')
        .max(50, 'At most 50 km')
        .default(5),
      /** Shop position (from the phone's GPS at the counter) — used to route nearby orders. */
      location: z
        .object({
          lat: z.coerce.number().min(-90).max(90),
          lng: z.coerce.number().min(-180).max(180),
        })
        .optional(),
    }),
  }),
  caretaker: z.object({
    displayName: req('your full name', 80),
    city: req('your city', 80),
    area: req('your area', 80),
    details: z.object({
      title: req('your qualification', 80), // e.g. Registered nurse (GNM)
      councilReg: text(60),
      experienceYears: years,
      languages: list(10),
      skills: list(30),
      bio: text(1000),
      /** Nursing service codes offered (empty = all). */
      services: list(30),
      /** Home base, from the phone's GPS — used to offer nearby bookings. */
      location: z
        .object({
          lat: z.coerce.number().min(-90).max(90),
          lng: z.coerce.number().min(-180).max(180),
        })
        .optional(),
    }),
  }),
  /** Blood bank (Blood Bank panel at /blood-bank). Becomes a catalogue listing once approved. */
  blood_bank: z.object({
    displayName: req('the blood bank’s name', 120),
    city: req('the city', 80),
    area: req('the area', 80),
    details: z.object({
      category: z.enum(
        ['Hospital-based', 'Standalone', 'Government', 'Charitable / NGO'],
        { error: 'Choose the type of blood bank' }
      ),
      parentHospital: text(120),
      inCharge: req('the medical officer in charge', 80),
      licenceNo: req('the blood bank licence number', 60),
      phone: z
        .string({ error: 'Enter the blood bank’s phone number' })
        .trim()
        .transform((v) => v.replace(/[\s-]/g, ''))
        .refine(
          (v) => /^(\+91)?\d{10,11}$/.test(v),
          'Enter a 10–11 digit phone or landline number'
        ),
      email: z
        .union([
          z.literal(''),
          z.string().trim().toLowerCase().email('Enter a valid email'),
        ])
        .default(''),
      address: req('the full address', 300),
      pincode: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Enter a 6-digit pincode'),
      open24x7: z.boolean().default(true),
      opensAt: time.default('09:00'),
      closesAt: time.default('21:00'),
      /** How far (km) the bank accepts requests from; also used to sort it for customers. */
      serviceRadiusKm: z.coerce
        .number()
        .min(1, 'At least 1 km')
        .max(200, 'At most 200 km')
        .default(25),
      serviceAreas: list(30),
      components: z
        .array(z.enum(['Whole blood', 'Red cells (PRBC)', 'Platelets', 'Plasma (FFP)']))
        .min(1, 'Choose at least one component you supply')
        .default(['Whole blood']),
      location: z
        .object({
          lat: z.coerce.number().min(-90).max(90),
          lng: z.coerce.number().min(-180).max(180),
        })
        .optional(),
    }),
  }),
  /** Diagnostic laboratory (Laboratory panel at /lab). Its tests go live to customers once approved. */
  lab: z.object({
    displayName: req('the laboratory’s name', 120),
    city: req('the city', 80),
    area: req('the area', 80),
    details: z.object({
      ownerName: req('the owner / director’s name', 80),
      pathologist: req('the pathologist in charge', 80),
      registrationNo: req('the clinical establishment registration number', 60),
      accreditation: text(80), // e.g. NABL MC-1234
      gstin: z
        .string()
        .trim()
        .toUpperCase()
        .refine((v) => v === '' || GSTIN.test(v), 'Enter a valid 15-character GSTIN')
        .default(''),
      phone: z
        .string({ error: 'Enter the lab’s phone number' })
        .trim()
        .transform((v) => v.replace(/[\s-]/g, ''))
        .refine(
          (v) => /^(\+91)?\d{10,11}$/.test(v),
          'Enter a 10–11 digit phone or landline number'
        ),
      email: z
        .union([
          z.literal(''),
          z.string().trim().toLowerCase().email('Enter a valid email'),
        ])
        .default(''),
      address: req('the full address', 300),
      pincode: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Enter a 6-digit pincode'),
      opensAt: time.default('07:00'),
      closesAt: time.default('20:00'),
      about: text(1000),
      /** Home sample collection: on/off, how far, and bookings per collection slot. */
      homeCollection: z.boolean().default(true),
      collectionRadiusKm: z.coerce
        .number()
        .min(1, 'At least 1 km')
        .max(100, 'At most 100 km')
        .default(10),
      slotCapacity: z.coerce
        .number()
        .int()
        .min(1, 'At least 1 booking per slot')
        .max(200)
        .default(10),
      location: z
        .object({
          lat: z.coerce.number().min(-90).max(90),
          lng: z.coerce.number().min(-180).max(180),
        })
        .optional(),
    }),
  }),
  /** Hospital (Hospital panel at /hospital). Becomes a catalogue listing once approved. */
  hospital: z.object({
    displayName: req('the hospital’s name', 120),
    city: req('the city', 80),
    area: req('the area', 80),
    details: z.object({
      category: z.enum(
        ['Government', 'Private', 'Trust / Charitable', 'Medical college'],
        { error: 'Choose the type of hospital' }
      ),
      registrationNo: req('the clinical establishment registration number', 60),
      inCharge: req('the medical superintendent / director', 80),
      accreditation: text(80), // e.g. NABH, JCI
      phone: z
        .string({ error: 'Enter the hospital’s phone number' })
        .trim()
        .transform((v) => v.replace(/[\s-]/g, ''))
        .refine(
          (v) => /^(\+91)?\d{10,11}$/.test(v),
          'Enter a 10–11 digit phone or landline number'
        ),
      emergencyPhone: z
        .string()
        .trim()
        .transform((v) => v.replace(/[\s-]/g, ''))
        .refine(
          (v) => v === '' || /^(\+91)?\d{10,11}$/.test(v),
          'Enter a 10–11 digit phone or landline number'
        )
        .default(''),
      email: z
        .union([
          z.literal(''),
          z.string().trim().toLowerCase().email('Enter a valid email'),
        ])
        .default(''),
      state: req('the state', 80),
      address: req('the full address', 300),
      pincode: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Enter a 6-digit pincode'),
      about: text(1000),
      specialities: list(40),
      bedCount: z.coerce
        .number()
        .int()
        .min(0, 'Cannot be negative')
        .max(10000, 'That looks too high')
        .default(0),
      emergency24x7: z.boolean().default(true),
      bloodBank: z.boolean().default(false),
      /** PM-JAY (Ayushman Bharat) empanelment. `hospitalCode` is the government's own code. */
      ayushman: z
        .object({
          empanelled: z.boolean().default(true),
          hospitalCode: text(40),
        })
        .default({ empanelled: true, hospitalCode: '' }),
      location: z
        .object({
          lat: z.coerce.number().min(-90).max(90),
          lng: z.coerce.number().min(-180).max(180),
        })
        .optional(),
    }),
  }),
}

export const bankSchema = z.object({
  holder: req('the account holder’s name', 100),
  bankName: req('the bank name', 100),
  ifsc: z
    .string({ error: 'Enter the IFSC' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid 11-character IFSC, e.g. HDFC0001234'),
  accountNumber: z
    .string({ error: 'Enter the account number' })
    .trim()
    .regex(/^\d{9,18}$/, 'Account numbers are 9 to 18 digits'),
})

/** Text fields sent with a document upload (multipart). */
export const documentFieldsSchema = z.object({
  number: z.string().trim().max(60).default(''),
  expiryDate: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Use the format YYYY-MM-DD')
    .default(''),
})

/** Text fields sent with a customer's Ayushman card upload (multipart). */
export const ayushmanFieldsSchema = z.object({
  number: z.string().trim().max(60).default(''),
  holderName: z.string().trim().max(120).default(''),
  expiryDate: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Use the format YYYY-MM-DD')
    .default(''),
})

export const reviewDocSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    reason: z.string().trim().max(500).default(''),
  })
  .refine((v) => v.decision === 'approve' || v.reason, {
    path: ['reason'],
    message: 'Tell the partner what to fix',
  })

export const reviewPartnerSchema = z
  .object({
    decision: z.enum(['approve', 'reject', 'suspend', 'reinstate']),
    reason: z.string().trim().max(500).default(''),
  })
  .refine((v) => !['reject', 'suspend'].includes(v.decision) || v.reason, {
    path: ['reason'],
    message: 'Give a reason — the partner sees it',
  })

export const docTypeSchema = z.object({
  role: z.enum(DOC_TYPE_ROLES),
  code: z
    .string({ error: 'Enter a code' })
    .trim()
    .min(1, 'Enter a code')
    .max(40)
    .regex(/^[a-z0-9_-]+$/i, 'Letters, numbers, - and _ only'),
  title: req('a title', 120),
  description: text(300),
  numberLabel: text(60),
  needsExpiry: z.boolean().default(false),
  photoOptional: z.boolean().default(false),
  required: z.boolean().default(true),
  active: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
})

/* ------------------------------------------------------------ draft saves */

/** Detail keys a draft save may never set (managed elsewhere or checked only by the full save). */
const DRAFT_EXCLUDED = new Set(['vehicle', 'collectors', 'bankCode', 'ayushman'])
const draftString = z.string().trim().max(1000)
const draftValue = z.union([
  draftString,
  z.number().finite(),
  z.boolean(),
  z.array(z.string().trim().max(60)).max(30),
  z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
  }),
])

/**
 * Lenient "save my progress" version of a role's profile: every field optional,
 * only basic types checked, so a half-filled registration form can be kept on
 * the server. Unknown detail keys are dropped. The full PROFILE_SCHEMAS check
 * still runs on the real save, which is what marks the profile complete.
 */
export function draftProfileSchema(role) {
  const detailKeys = Object.keys(PROFILE_SCHEMAS[role].shape.details.shape).filter(
    (k) => !DRAFT_EXCLUDED.has(k)
  )
  return z.object({
    displayName: draftString.max(120).optional(),
    city: draftString.max(80).optional(),
    area: draftString.max(80).optional(),
    details: z
      .object(Object.fromEntries(detailKeys.map((k) => [k, draftValue.optional()])))
      .strip()
      .default({}),
  })
}
