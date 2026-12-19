import { Router } from 'express'
import authRoutes from './auth.routes.js'
import adminRoutes from './admin/index.js'
import publicRoutes from './public.routes.js'
import partnerRoutes from './partner.routes.js'
import appRoutes from './app.routes.js'
import driverRoutes from './driver.routes.js'
import deliveryRoutes from './delivery.routes.js'
import meRoutes from './me.routes.js'
import bloodbankRoutes from './bloodbank.routes.js'
import labRoutes from './lab.routes.js'
import hospitalRoutes from './hospital.routes.js'
import mapsRoutes from './maps.routes.js'
import callsRoutes from './calls.routes.js'

/**
 * API v1, grouped by audience (see docs/BACKEND-MASTER-PLAN.md):
 *   /auth     mobile-app sign-in      /admin    Master Admin panel
 *   /public   website + app content (bootstrap, FAQs, legal, banners, enquiries)
 *   /partner  Driver + Partner apps: profile, bank, KYC documents
 *   /app      User app (customers): ambulance bookings
 *   /driver   Driver app: online status, location, offers, trips
 *   /bloodbank  Blood Bank panel: availability, stock, requests
 *   /lab      Laboratory panel: tests & packages, collections, reports, payments
 *   /hospital   Hospital panel: beds, availability, Ayushman admission requests
 *   /calls    In-app calling between the two people on a booking
 *   /maps     Google Maps proxy for the apps: places, geocoding, routes
 */
const router = Router()

router.use('/auth', authRoutes)
router.use('/public', publicRoutes)
router.use('/partner', partnerRoutes)
router.use('/app', appRoutes)
router.use('/driver', driverRoutes)
router.use('/delivery', deliveryRoutes)
router.use('/me', meRoutes)
router.use('/bloodbank', bloodbankRoutes)
router.use('/lab', labRoutes)
router.use('/hospital', hospitalRoutes)
router.use('/maps', mapsRoutes)
router.use('/calls', callsRoutes)
router.use('/admin', adminRoutes)

export default router
