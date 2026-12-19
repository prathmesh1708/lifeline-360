import { Router } from 'express'
import { signedFile } from '../../controllers/public/files.controller.js'
import * as pub from '../../controllers/public/public.controller.js'
import { submitEnquiry } from '../../controllers/public/enquiry.controller.js'
import * as catalog from '../../controllers/public/catalog.controller.js'
import * as webhooks from '../../controllers/public/webhook.controller.js'
import { formLimiter } from '../../middleware/rateLimiter.js'
import { honeypot } from '../../middleware/honeypot.js'
import { verifyCaptcha } from '../../services/captcha.service.js'

/** No sign-in needed: the website and apps read content here. Mounted at /api/v1/public. */
const router = Router()

router.get('/bootstrap', pub.bootstrap)
router.get('/faqs', pub.faqs)
router.get('/legal/:slug', pub.legal)
router.get('/banners', pub.banners)
router.get('/serviceability', pub.serviceability)
router.get('/media/:id', pub.media)

router.get('/catalog', catalog.snapshot)
router.get('/catalog/:resource', catalog.list)
router.get('/hospital-cities', catalog.hospitalCities)

router.post('/webhooks/razorpay', webhooks.razorpay)
router.post('/webhooks/twilio-voice', webhooks.twilioVoice)
router.post('/enquiries/:kind', formLimiter, honeypot, verifyCaptcha, submitEnquiry)


// Short-lived signed links to private files (lab reports opened in the phone's viewer).
router.get('/files/:token', signedFile)
export default router
