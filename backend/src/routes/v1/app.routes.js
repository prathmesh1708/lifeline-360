import { Router } from 'express'
import * as ambulance from '../../controllers/app/ambulance.controller.js'
import * as payments from '../../controllers/app/payments.controller.js'
import * as medicine from '../../controllers/app/medicine.controller.js'
import * as nursing from '../../controllers/app/nursing.controller.js'
import * as lab from '../../controllers/app/lab.controller.js'
import * as membership from '../../controllers/app/membership.controller.js'
import * as doctor from '../../controllers/app/doctor.controller.js'
import * as hospital from '../../controllers/app/hospital.controller.js'
import { bloodRequestSchema, bookDoctorSchema, createLabSchema, startMembershipSchema } from '../../validation/labSchemas.js'
import { createNursingSchema, rateSchema } from '../../validation/nursingSchemas.js'
import { uploadDocument } from '../../middleware/upload.js'
import { availabilitySchema, cartSchema, createMedicineOrderSchema, quoteResponseSchema } from '../../validation/medicineSchemas.js'
import { paymentConfirmSchema, paymentQuoteSchema } from '../../validation/financeSchemas.js'
import { hospitalRequestSchema } from '../../validation/hospitalSchemas.js'
import { protect, requireRole } from '../../middleware/authMiddleware.js'
import { validate } from '../../middleware/validate.js'
import { ambulanceEstimateSchema, ambulancePaymentMethodSchema, createAmbulanceSchema, reasonSchema, sosSchema } from '../../validation/bookingSchemas.js'

/** User app (customers). Mounted at /api/v1/app. */
const router = Router()
router.use(protect, requireRole('customer'))

router.post('/ambulance/estimate', validate(ambulanceEstimateSchema), ambulance.estimate)
router.post('/ambulance/bookings', validate(createAmbulanceSchema), ambulance.create)
router.post('/ambulance/sos', validate(sosSchema), ambulance.sos)
router.get('/ambulance/bookings', ambulance.list)
router.get('/ambulance/bookings/:id', ambulance.getOne)
router.patch('/ambulance/bookings/:id/payment-method', validate(ambulancePaymentMethodSchema), ambulance.paymentMethod)
router.post('/ambulance/bookings/:id/cancel', validate(reasonSchema), ambulance.cancel)
router.post('/ambulance/bookings/:id/retry', ambulance.retry)

router.post('/medicine/prescriptions', uploadDocument, medicine.uploadPrescription)
router.get('/medicine/prescriptions/:id', medicine.prescriptionRead)
router.post('/medicine/cart', validate(cartSchema), medicine.priceCartPreview)
router.post('/medicine/availability', validate(availabilitySchema), medicine.availability)
router.post('/medicine/orders', validate(createMedicineOrderSchema), medicine.create)
router.get('/medicine/orders', medicine.list)
router.get('/medicine/orders/:id', medicine.getOne)
router.get('/medicine/orders/:id/tracking', medicine.tracking)
router.post('/medicine/orders/:id/quote', validate(quoteResponseSchema), medicine.quote)
router.post('/medicine/orders/:id/cancel', validate(reasonSchema), medicine.cancel)
router.post('/medicine/orders/:id/retry', medicine.retry)
router.get('/medicine/orders/:id/prescription', medicine.prescription)

router.get('/nursing/caretakers', nursing.caretakers)
router.post('/nursing/bookings', validate(createNursingSchema), nursing.create)
router.get('/nursing/bookings', nursing.list)
router.get('/nursing/bookings/:id', nursing.getOne)
router.post('/nursing/bookings/:id/cancel', validate(reasonSchema), nursing.cancel)
router.post('/nursing/bookings/:id/retry', nursing.retry)
router.post('/nursing/bookings/:id/rate', validate(rateSchema), nursing.rate)

router.get('/lab/slots', lab.slots)
router.post('/lab/price', lab.price)
router.post('/lab/bookings', validate(createLabSchema), lab.create)
router.get('/lab/bookings', lab.list)
router.get('/lab/bookings/:id', lab.getOne)
router.post('/lab/bookings/:id/cancel', validate(reasonSchema), lab.cancel)
router.get('/lab/bookings/:id/report-link', lab.reportLink)

router.get('/doctors/:code/slots', doctor.slots)
router.post('/doctor/appointments', validate(bookDoctorSchema), doctor.book)
router.get('/doctor/appointments', doctor.list)
router.get('/doctor/appointments/:id', doctor.getOne)
router.post('/doctor/appointments/:id/cancel', validate(reasonSchema), doctor.cancel)

router.post('/blood/requests', validate(bloodRequestSchema), doctor.createBlood)
router.get('/blood/requests', doctor.listBlood)
router.get('/blood/requests/:id', doctor.getBlood)
router.post('/blood/requests/:id/collected', doctor.collectedBlood)
router.post('/blood/requests/:id/cancel', validate(reasonSchema), doctor.cancelBlood)

// Ayushman (PM-JAY) card: upload it, then an admin verifies it.
router.get('/ayushman', hospital.card)
router.post('/ayushman/documents/:type', uploadDocument, hospital.uploadCardDocument)
router.get('/ayushman/files/:id', hospital.cardFile)

// Ayushman hospitals and admission requests.
router.get('/hospitals', hospital.list)
router.get('/hospitals/:id', hospital.getOne)
router.post('/hospitals/:id/requests', validate(hospitalRequestSchema), hospital.createRequestCtl)
router.post('/hospital-requests/attachments', uploadDocument, hospital.uploadAttachment)
router.delete('/hospital-requests/attachments/:fileId', hospital.dropAttachment)
router.get('/hospital-requests', hospital.listRequests)
router.get('/hospital-requests/:id', hospital.getRequest)
router.get('/hospital-requests/:id/files/:fileId', hospital.requestFile)
router.post('/hospital-requests/:id/cancel', validate(reasonSchema), hospital.cancel)

router.get('/membership', membership.mine)
router.post('/membership', validate(startMembershipSchema), membership.start)
router.patch('/membership/auto-renew', membership.autoRenew)

router.post('/payments/quote', validate(paymentQuoteSchema), payments.getQuote)
router.post('/payments/start', validate(paymentQuoteSchema), payments.start)
router.post('/payments/:id/confirm', validate(paymentConfirmSchema), payments.confirm)
router.get('/payments', payments.list)

export default router
