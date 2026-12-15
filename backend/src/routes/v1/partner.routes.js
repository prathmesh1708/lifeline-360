import { Router } from 'express'
import * as partner from '../../controllers/partner/partner.controller.js'
import { protect, requireRole } from '../../middleware/authMiddleware.js'
import { uploadDocument } from '../../middleware/upload.js'
import { earnings, payments } from '../../controllers/driver/earnings.controller.js'
import * as vendorCtl from '../../controllers/partner/vendor.controller.js'
import * as ct from '../../controllers/partner/caretaker.controller.js'
import {
  availabilitySchema,
  availableSchema,
  checkInSchema,
  completeSchema,
  declineSchema,
  shiftSchema,
} from '../../validation/nursingSchemas.js'
import { validate } from '../../middleware/validate.js'
import {
  deliveredSchema,
  storeStatusSchema,
  vendorAcceptSchema,
  vendorItemSchema,
  vendorMedicineSchema,
  vendorRejectSchema,
} from '../../validation/medicineSchemas.js'

/**
 * Driver app (ambulance driver / medicine delivery rider), Partner app
 * (vendor / caretaker) and the Blood Bank, Laboratory and Hospital panels:
 * profile, bank, KYC documents.
 * Mounted at /api/v1/partner. The role comes from the app the person signed in to.
 */
const router = Router()

router.use(
  protect,
  requireRole(
    'driver',
    'medicine_delivery',
    'vendor',
    'caretaker',
    'blood_bank',
    'lab',
    'hospital'
  )
)
router.get('/me', partner.me)
router.put('/profile', partner.updateProfile)
router.put('/profile/draft', partner.saveDraft)
router.put('/location', partner.setLocation)
router.put('/bank', partner.updateBank)
router.post('/documents/:type', uploadDocument, partner.uploadDocument)
router.post('/submit', partner.submit)
router.get('/files/:id', partner.file)
router.get('/earnings', earnings)
router.get('/payments', payments)

// Pharmacies (Phase 7)
router.get('/vendor/store', vendorCtl.getStore)
router.post('/vendor/store', validate(storeStatusSchema), vendorCtl.setStore)
router.get('/vendor/catalogue', vendorCtl.catalogue)
router.post('/vendor/catalogue', validate(vendorMedicineSchema), vendorCtl.addMedicine)
router.put('/vendor/catalogue/:code', validate(vendorItemSchema), vendorCtl.updateItem)
router.get('/vendor/orders', vendorCtl.orders)
router.post('/vendor/orders/:id/accept', validate(vendorAcceptSchema), vendorCtl.accept)
router.post('/vendor/orders/:id/quote', validate(vendorAcceptSchema), vendorCtl.requote)
router.post('/vendor/orders/:id/reject', validate(vendorRejectSchema), vendorCtl.reject)
router.post('/vendor/orders/:id/ready', vendorCtl.ready)
router.post(
  '/vendor/orders/:id/delivered',
  validate(deliveredSchema),
  vendorCtl.delivered
)
router.get('/vendor/orders/:id/prescription', vendorCtl.prescription)

// Caretakers (Phase 8)
router.get('/caretaker/state', ct.state)
router.post('/caretaker/available', validate(availableSchema), ct.setAvailableCtl)
router.put('/caretaker/availability', validate(availabilitySchema), ct.setAvailability)
router.get('/caretaker/bookings', ct.bookings)
router.post('/caretaker/bookings/:id/accept', ct.accept)
router.post('/caretaker/bookings/:id/decline', validate(declineSchema), ct.decline)
router.post('/caretaker/bookings/:id/travel', ct.travel)
router.post('/caretaker/bookings/:id/check-in', validate(checkInSchema), ct.checkInCtl)
router.post('/caretaker/bookings/:id/shift', validate(shiftSchema), ct.shift)
router.post('/caretaker/bookings/:id/complete', validate(completeSchema), ct.complete)

export default router
