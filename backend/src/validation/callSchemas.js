import { z } from 'zod'
import { CALL_SERVICES } from '../models/system/CallSession.js'

export const startCallSchema = z.object({
  service: z.enum(CALL_SERVICES),
  bookingId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid booking'),
})
