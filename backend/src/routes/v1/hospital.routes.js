import { Router } from 'express'
import { z } from 'zod'
import * as hospital from '../../controllers/hospital/hospital.controller.js'
import { protect, requireRole } from '../../middleware/authMiddleware.js'
import { validate } from '../../middleware/validate.js'
import { bedsSchema, hospitalRespondSchema } from '../../validation/hospitalSchemas.js'
import { reasonSchema } from '../../validation/bookingSchemas.js'

/**
 * Hospital panel (web, /hospital). Mounted at /api/v1/hospital.
 * Sign-in: /auth/otp/* with app "hospital". Registration + KYC: /partner/*.
 */
const router = Router()

router.use(protect, requireRole('hospital'), hospital.loadHospital)
router.get('/overview', hospital.overview)
router.put('/availability', validate(z.object({ accepting: z.boolean() })), hospital.setAvailability)
router.get('/beds', hospital.getBeds)
router.put('/beds', validate(bedsSchema), hospital.updateBeds)
router.get('/requests', hospital.listRequests)
router.get('/requests/:id', hospital.getRequest)
router.get('/requests/:id/files/:fileId', hospital.requestFile)
router.post('/requests/:id/respond', validate(hospitalRespondSchema), hospital.respondRequest)
router.post('/requests/:id/admitted', hospital.admitted)
router.post('/requests/:id/complete', hospital.complete)
router.post('/requests/:id/cancel', validate(reasonSchema), hospital.cancel)

export default router
