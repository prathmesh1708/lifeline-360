import { z } from 'zod'
import { ALL_PERMISSIONS } from '../config/permissions.js'

/** Indian mobile numbers. Accepts 10 digits, 0-prefixed or +91; normalises to E.164. */
export const phoneSchema = z
  .string({ error: 'Mobile number is required' })
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .refine(
    (value) => /^(\+91|91|0)?[6-9]\d{9}$/.test(value),
    'Enter a valid 10-digit mobile number'
  )
  .transform((value) => `+91${value.slice(-10)}`)

const clientApp = z.enum(['user', 'driver', 'partner', 'bloodbank', 'lab', 'hospital'], {
  error: 'Unknown app',
})

const strongPassword = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128)
  .regex(/[a-z]/, 'Add a lowercase letter')
  .regex(/[A-Z]/, 'Add an uppercase letter')
  .regex(/\d/, 'Add a number')

/* --------------------------------------------------------------- app users */

export const sendOtpSchema = z.object({ phone: phoneSchema, app: clientApp })

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  app: clientApp,
  code: z
    .string()
    .trim()
    .regex(/^\d{4,8}$/, 'Enter the code we sent'),
  /** Apps with more than one login role (Driver, Partner): which one the person is signing up as. */
  role: z.enum(['driver', 'medicine_delivery', 'vendor', 'caretaker']).optional(),
})

export const refreshSchema = z.object({ refreshToken: z.string().min(20) })

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name').max(80),
    email: z.union([
      z.literal(''),
      z.string().trim().toLowerCase().email('Enter a valid email'),
    ]),
    gender: z.enum(['', 'Male', 'Female', 'Other']),
    dob: z.union([
      z.literal(''),
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
    ]),
    bloodGroup: z.enum(['', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']),
    language: z.string().trim().min(2).max(5),
  })
  .partial()

export const registerDeviceSchema = z.object({
  fcmToken: z.string().trim().min(10).max(4096),
  platform: z.enum(['android', 'ios', 'web']),
  appVersion: z.string().trim().max(20).optional(),
  deviceModel: z.string().trim().max(80).optional(),
})

/* ------------------------------------------------------------------ admin */

export const adminLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})

export const adminTwoFactorSchema = z.object({
  ticket: z.string().min(10),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
})

export const totpCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
})

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
})

export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  password: strongPassword,
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: strongPassword,
})

export const updateAdminProfileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(20).optional().default(''),
})

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Choose a role')

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  phone: z.string().trim().max(20).optional().default(''),
  role: objectId,
  password: strongPassword,
  scope: z
    .object({
      kind: z.enum(['lab', 'blood_bank', 'hospital']),
      code: z.string().trim().min(1).max(40),
    })
    .nullable()
    .optional(),
})

export const updateStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    phone: z.string().trim().max(20),
    role: objectId,
    status: z.enum(['active', 'disabled']),
    password: strongPassword,
    scope: z
      .object({
        kind: z.enum(['lab', 'blood_bank', 'hospital']),
        code: z.string().trim().min(1).max(40),
      })
      .nullable(),
  })
  .partial()

export const roleSchema = z.object({
  name: z.string().trim().min(2, 'Enter a role name').max(60),
  description: z.string().trim().max(200).optional().default(''),
  permissions: z.array(z.enum(ALL_PERMISSIONS)).default([]),
})
