import { z } from 'zod'
import { HOSPITAL_URGENCY } from '../models/bookings/HospitalRequest.js'

/** Admission requests to Ayushman hospitals (User app) and the hospital's answer (Hospital panel). */

const text = (max = 200) => z.string().trim().max(max).default('')
const req = (what, max = 120) => z.string({ error: `Enter ${what}` }).trim().min(1, `Enter ${what}`).max(max)
const objectId = z.string().trim().regex(/^[a-f\d]{24}$/i, 'Unknown file')
const isoDate = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Use the format YYYY-MM-DD')
  .default('')

/**
 * A hospital reads these words to decide whether it can take the patient, so a
 * one-letter "reason" is worse than useless — it wastes a bed-finding call at
 * both ends. The User app asks for the same minimum; this is the server saying
 * so too, for anything that doesn't come through the app.
 */
export const hospitalRequestSchema = z.object({
  patient: z.object({
    name: req('the patient’s name', 80).min(2, 'Enter the patient’s full name'),
    age: z.coerce.number().int().min(0, 'Cannot be negative').max(120, 'Check the age').optional(),
    gender: z.enum(['', 'Male', 'Female', 'Other']).default(''),
    relation: text(40),
  }),
  speciality: text(80),
  reason: req('what the patient needs', 1000).min(5, 'Tell the hospital what the patient needs — a few words at least'),
  preferredDate: isoDate,
  urgency: z.enum(HOSPITAL_URGENCY).default('Planned'),
  contactPhone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ''))
    .refine((v) => v === '' || /^(\+91)?\d{10}$/.test(v), 'Enter a 10-digit phone number')
    .default(''),
  attachments: z.array(objectId).max(5, 'At most 5 attachments').default([]),
})

export const hospitalRespondSchema = z
  .object({
    decision: z.enum(['accept', 'decline']),
    message: text(500),
    admitDate: isoDate,
    department: text(80),
    contactPerson: text(80),
    contactPhone: z
      .string()
      .trim()
      .transform((v) => v.replace(/[\s-]/g, ''))
      .refine((v) => v === '' || /^(\+91)?\d{10,11}$/.test(v), 'Enter a 10–11 digit phone or landline number')
      .default(''),
    reason: text(500),
  })
  .refine((v) => v.decision !== 'accept' || v.admitDate, { path: ['admitDate'], message: 'Tell the patient which day to come' })
  .refine((v) => v.decision !== 'decline' || v.reason, { path: ['reason'], message: 'Tell the patient why — they see this' })

const bedCount = z.coerce.number({ error: 'Enter a number' }).int('Enter a whole number').min(0, 'Cannot be negative').max(10000, 'That looks too high').default(0)

/**
 * Beds a hospital declares. The two checks are what keep the number a patient
 * sees honest: you cannot have more beds free than you have, and the free ICU
 * beds are counted among the free ones.
 */
export const bedsSchema = z
  .object({ total: bedCount, available: bedCount, icu: bedCount })
  .refine((v) => v.available <= v.total, { path: ['available'], message: 'More beds free than the hospital has in total' })
  .refine((v) => v.icu <= v.available, { path: ['icu'], message: 'Free ICU beds are counted among the free beds, so this cannot be higher' })

export const reviewCardSchema = z
  .object({ decision: z.enum(['approve', 'reject']), reason: z.string().trim().max(500).default('') })
  .refine((v) => v.decision === 'approve' || v.reason, { path: ['reason'], message: 'Tell the customer what to fix' })
