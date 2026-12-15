import { z } from 'zod'

/** What a rider sends when closing a delivery: the customer's 4-digit code. */
export const riderDeliveredSchema = z.object({
  otp: z
    .string({ error: 'Enter the 4-digit code' })
    .trim()
    .regex(/^\d{4}$/, 'Enter the 4-digit code'),
  /** COD only: untick if the customer didn't pay cash. Ignored on a prepaid order. */
  cashCollected: z.boolean().optional(),
})
