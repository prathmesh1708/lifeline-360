import { z } from 'zod'

const code = z.string().trim().min(1).max(40)
const point = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
})

const placeId = z.string().trim().regex(/^[\w-]{10,300}$/, 'Choose the hospital again')

export const ambulanceEstimateSchema = z.object({
  hospital: code.optional(),
  hospitalPlaceId: placeId.optional(), // a hospital found through the map search
  pickupLocation: point.optional(),
})

export const createAmbulanceSchema = z
  .object({
    ambulanceType: code,
    hospital: code.optional(), // Hospital.code from the catalogue
    hospitalPlaceId: placeId.optional(), // a hospital found through the map search (Google place id)
    hospitalName: z.string().trim().max(200).optional(), // free text when the hospital isn't listed
    pickup: z.object({
      address: z.string({ error: 'Enter the pickup address' }).trim().min(5, 'Enter the pickup address').max(300),
      landmark: z.string().trim().max(120).optional(),
      location: point.optional(),
    }),
    patient: z
      .object({
        name: z.string().trim().max(80).default(''),
        age: z.coerce.number().int().min(0).max(120).optional(),
        gender: z.enum(['', 'Male', 'Female', 'Other']).default(''),
        condition: z.string().trim().max(300).default(''),
        phone: z.string().trim().max(20).default(''),
      })
      .default({}),
    paymentMethod: z.enum(['online', 'cash'], { error: 'Choose how you will pay' }).default('cash'),
  })
  .refine((v) => v.hospital || v.hospitalPlaceId || v.hospitalName, { path: ['hospital'], message: 'Choose where the patient should go' })

/** The emergency button: everything is optional, because an SOS must never fail validation. */
export const sosSchema = z.object({
  location: point.optional(),
  address: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(20).optional(),
})

/** The driver (or an admin) setting where an SOS is actually heading. */
export const tripHospitalSchema = z
  .object({
    hospital: code.optional(),
    hospitalPlaceId: placeId.optional(),
  })
  .refine((v) => v.hospital || v.hospitalPlaceId, { path: ['hospital'], message: 'Choose a hospital' })

export const ambulancePaymentMethodSchema = z.object({ paymentMethod: z.enum(['online', 'cash'], { error: 'Choose how you will pay' }) })

export const reasonSchema = z.object({ reason: z.string().trim().max(300).default('') })
export const requiredReasonSchema = z.object({ reason: z.string({ error: 'Give a reason' }).trim().min(3, 'Give a reason').max(300) })

export const driverStatusSchema = z.object({ online: z.boolean({ error: 'online must be true or false' }) })
export const driverLocationSchema = point.extend({
  heading: z.coerce.number().min(0).max(360).optional(),
  accuracy: z.coerce.number().min(0).max(100000).optional(),
})
export const advanceTripSchema = z.object({ paymentCollected: z.boolean().optional() })

export const adminAssignSchema = z.object({ driverId: z.string().regex(/^[a-f\d]{24}$/i, 'Choose a driver') })
