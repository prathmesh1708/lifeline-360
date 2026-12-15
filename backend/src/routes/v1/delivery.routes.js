import { Router } from 'express'
import * as delivery from '../../controllers/driver/delivery.controller.js'
import { protect, requireRole } from '../../middleware/authMiddleware.js'
import { validate } from '../../middleware/validate.js'
import {
  driverLocationSchema,
  driverStatusSchema,
  reasonSchema,
} from '../../validation/bookingSchemas.js'
import { riderDeliveredSchema } from '../../validation/deliverySchemas.js'

/**
 * Driver app, medicine delivery rider: availability, location, offers, jobs.
 * Mounted at /api/v1/delivery. Ambulance drivers sign in to the same app but
 * a different login collection, so requireRole keeps the two apart.
 */
const router = Router()
router.use(protect, requireRole('medicine_delivery'))

router.get('/state', delivery.state)
router.post('/status', validate(driverStatusSchema), delivery.status)
router.post('/location', validate(driverLocationSchema), delivery.location)
router.post('/offers/:id/accept', delivery.accept)
router.post('/offers/:id/decline', validate(reasonSchema), delivery.decline)
router.post('/jobs/:id/pickup', delivery.pickup)
router.post('/jobs/:id/delivered', validate(riderDeliveredSchema), delivery.delivered)
router.get('/jobs', delivery.jobs)

export default router
