import { z } from 'zod'
import { COMMISSION_SERVICES, PAYMENT_SERVICES, SERVICES } from '../models/finance/index.js'

const objectId = z.string().regex(/^[a-f\d]{24}$/i)
const rupees = z.coerce.number({ error: 'Enter an amount' }).int('Whole rupees only').min(0).max(10_000_000)
const optionalDate = z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.date({ error: 'Enter a valid date' }).optional())
const couponCode = z.string().trim().max(30).optional().transform((v) => (v ? v.toUpperCase() : undefined))

export const paymentQuoteSchema = z.object({ service: z.enum(PAYMENT_SERVICES), bookingId: objectId, couponCode })
export const paymentConfirmSchema = z.object({
  providerPaymentId: z.string().trim().min(3).max(100),
  signature: z.string().trim().min(3).max(200),
})

export const commissionRuleSchema = z.object({
  service: z.enum(COMMISSION_SERVICES),
  partner: z.union([objectId, z.literal(''), z.null()]).transform((v) => v || null).default(null),
  percent: z.coerce.number({ error: 'Enter a percentage' }).min(0, '0 to 100').max(100, '0 to 100'),
  note: z.string().trim().max(200).default(''),
  active: z.boolean().default(true),
})

export const couponSchema = z
  .object({
    code: z.string({ error: 'Enter a code' }).trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, '3–30 letters, numbers, - or _'),
    description: z.string().trim().max(200).default(''),
    type: z.enum(['percent', 'flat']),
    value: z.coerce.number({ error: 'Enter a value' }).min(1, 'At least 1'),
    maxDiscount: rupees.default(0),
    minAmount: rupees.default(0),
    services: z.array(z.enum(SERVICES)).default([]),
    validFrom: optionalDate,
    validTo: optionalDate,
    usageLimit: z.coerce.number().int().min(0).default(0),
    perUserLimit: z.coerce.number().int().min(0).default(1),
    active: z.boolean().default(true),
  })
  .superRefine((c, ctx) => {
    if (c.type === 'percent' && c.value > 100) ctx.addIssue({ code: 'custom', path: ['value'], message: 'A percentage can’t exceed 100' })
    if (c.validFrom && c.validTo && c.validTo <= c.validFrom) ctx.addIssue({ code: 'custom', path: ['validTo'], message: 'Must be after the start' })
  })

export const refundSchema = z.object({
  amount: z.coerce.number().int().min(1).optional(),
  reason: z.string({ error: 'Give a reason' }).trim().min(3, 'Give a reason').max(300),
})

export const payoutCreateSchema = z.object({
  user: objectId,
  amount: z.coerce.number({ error: 'Enter an amount' }).int('Whole rupees only').min(1, 'At least ₹1'),
  note: z.string().trim().max(300).default(''),
})
export const payoutPaidSchema = z.object({ reference: z.string({ error: 'Enter the bank reference (UTR)' }).trim().min(4, 'Enter the bank reference (UTR)').max(60) })

export const adjustmentSchema = z.object({
  amount: z.coerce.number({ error: 'Enter an amount' }).int('Whole rupees only').refine((v) => v !== 0, 'Can’t be zero'),
  note: z.string({ error: 'Explain the adjustment' }).trim().min(5, 'Explain the adjustment').max(300),
})
