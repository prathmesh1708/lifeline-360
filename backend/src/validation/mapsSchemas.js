import { z } from 'zod'

const point = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
})
const session = z.string().trim().max(100).optional()

export const autocompleteSchema = z.object({
  input: z.string().trim().min(1).max(200),
  sessionToken: session,
  near: point.optional(),
  /** Only places of this kind (e.g. hospitals for the ambulance destination). */
  kind: z.enum(['hospital']).optional(),
})
export const placeSchema = z.object({
  placeId: z.string().trim().min(10).max(300),
  sessionToken: session,
})
export const geocodeSchema = z.object({ address: z.string().trim().min(3).max(300) })
export const reverseGeocodeSchema = z.object({ location: point })
export const nearbyHospitalsSchema = z.object({ location: point })
export const routeSchema = z.object({ from: point, to: point })
