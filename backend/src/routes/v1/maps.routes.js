import { Router } from 'express'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import * as maps from '../../controllers/maps.controller.js'
import { mapsEnabled } from '../../services/maps.service.js'
import { protect } from '../../middleware/authMiddleware.js'
import { validate } from '../../middleware/validate.js'
import {
  autocompleteSchema,
  geocodeSchema,
  nearbyHospitalsSchema,
  placeSchema,
  reverseGeocodeSchema,
  routeSchema,
} from '../../validation/mapsSchemas.js'

/**
 * Google Maps proxy for the apps (any signed-in user). Keeps the server key
 * private and caps spend per account.
 */
const perUser = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.MAPS_RATE_LIMIT_PER_MINUTE) || 90,
  skip: () => process.env.NODE_ENV === 'test',
  keyGenerator: (req) => (req.user ? `u:${req.user._id}` : ipKeyGenerator(req.ip)),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many map requests. Please slow down.' },
})

const router = Router()
router.use(protect, perUser)

router.get('/status', (req, res) =>
  res.json({ success: true, data: { enabled: mapsEnabled() } })
)
router.post('/autocomplete', validate(autocompleteSchema), maps.autocomplete)
router.post('/place', validate(placeSchema), maps.place)
router.post('/geocode', validate(geocodeSchema), maps.geocode)
router.post('/reverse-geocode', validate(reverseGeocodeSchema), maps.reverseGeocode)
router.post('/hospitals', validate(nearbyHospitalsSchema), maps.nearbyHospitals)
router.post('/route', validate(routeSchema), maps.route)

export default router
