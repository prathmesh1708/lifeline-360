import { Router } from 'express'
import * as calls from '../../controllers/calls.controller.js'
import { protect } from '../../middleware/authMiddleware.js'
import { validate } from '../../middleware/validate.js'
import { startCallSchema } from '../../validation/callSchemas.js'

/**
 * In-app calling, for the User, Driver and Partner apps alike. Mounted at
 * /api/v1/calls. No requireRole: the service only connects the two people on
 * the booking, matched on both person and login role.
 */
const router = Router()
router.use(protect)

router.post('/', validate(startCallSchema), calls.start)
router.get('/:id', calls.get)
router.post('/:id/end', calls.end)

export default router
