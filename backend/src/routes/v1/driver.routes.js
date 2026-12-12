import { Router } from 'express'
import * as driver from '../../controllers/driver/driver.controller.js'
import { earnings, payments } from '../../controllers/driver/earnings.controller.js'
import { protect, requireRole } from '../../middleware/authMiddleware.js'
import { validate } from '../../middleware/validate.js'
import { advanceTripSchema, driverLocationSchema, driverStatusSchema, reasonSchema, tripHospitalSchema } from '../../validation/bookingSchemas.js'

/** Driver app: availability, location, offers, trips. Mounted at /api/v1/driver. */
const router = Router()
router.use(protect, requireRole('driver'))

router.get('/state', driver.state)
router.post('/status', validate(driverStatusSchema), driver.status)
router.post('/location', validate(driverLocationSchema), driver.location)
router.post('/offers/:id/accept', driver.accept)
router.post('/offers/:id/decline', validate(reasonSchema), driver.decline)
router.post('/trips/:id/advance', validate(advanceTripSchema), driver.advance)
router.post('/trips/:id/hospital', validate(tripHospitalSchema), driver.hospital)
router.get('/trips', driver.trips)
router.get('/earnings', earnings)
router.get('/payments', payments)

export default router
