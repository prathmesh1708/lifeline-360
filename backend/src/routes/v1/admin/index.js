import { Router } from 'express'
import { moderateSchema } from '../../../validation/nursingSchemas.js'
import { assignAgentSchema, bloodRespondSchema, closeAppointmentSchema } from '../../../validation/labSchemas.js'
import { uploadDocument } from '../../../middleware/upload.js'
import * as notifications from '../../../controllers/admin/notifications.controller.js'
import * as support from '../../../controllers/admin/support.controller.js'
import * as reports from '../../../controllers/admin/reports.controller.js'
import * as panel from '../../../controllers/admin/panel.controller.js'
import { bloodStockSchema, sendToLabSchema } from '../../../validation/supportSchemas.js'
import { campaignSchema, staffReplySchema, templateSchema, ticketUpdateSchema } from '../../../validation/supportSchemas.js'
import authRoutes from './auth.routes.js'
import * as staff from '../../../controllers/admin/staff.controller.js'
import * as roles from '../../../controllers/admin/roles.controller.js'
import * as users from '../../../controllers/admin/users.controller.js'
import * as auditLogs from '../../../controllers/admin/audit.controller.js'
import * as dashboard from '../../../controllers/admin/dashboard.controller.js'
import * as settings from '../../../controllers/admin/settings.controller.js'
import * as enquiries from '../../../controllers/admin/enquiries.controller.js'
import * as media from '../../../controllers/admin/media.controller.js'
import { banners, faqs, legalPages, zones } from '../../../controllers/admin/content.controller.js'
import { hasPermission, protectAdmin, requirePermission as can } from '../../../middleware/authMiddleware.js'
import { validate } from '../../../middleware/validate.js'
import { createStaffSchema, roleSchema, updateStaffSchema } from '../../../validation/authSchemas.js'
import { bannerSchema, enquiryUpdateSchema, faqSchema, legalPageSchema, zoneSchema } from '../../../validation/contentSchemas.js'
import { uploadImage } from '../../../middleware/upload.js'
import * as catalog from '../../../controllers/admin/catalog.controller.js'
import * as partners from '../../../controllers/admin/partners.controller.js'
import * as calls from '../../../controllers/calls.controller.js'
import * as operations from '../../../controllers/admin/operations.controller.js'
import * as finance from '../../../controllers/admin/finance.controller.js'
import { adjustmentSchema, commissionRuleSchema, couponSchema, payoutCreateSchema, payoutPaidSchema, refundSchema } from '../../../validation/financeSchemas.js'
import { adminAssignSchema, requiredReasonSchema } from '../../../validation/bookingSchemas.js'
import { docTypeSchema, reviewDocSchema, reviewPartnerSchema } from '../../../validation/partnerSchemas.js'
import { bedsSchema, hospitalRespondSchema, reviewCardSchema } from '../../../validation/hospitalSchemas.js'

/**
 * Master Admin API. Mounted at /api/v1/admin. Everything except /auth needs a
 * signed-in admin; each route then checks its own permission key
 * (config/permissions.js). Later phases add their routers here.
 */
const router = Router()

router.use('/auth', authRoutes)
router.use(protectAdmin)

router.get('/dashboard', can('dashboard.view'), dashboard.summary)

router.get('/staff', can('staff.view'), staff.list)
router.get('/staff/:id', can('staff.view'), staff.getOne)
router.post('/staff', can('staff.write'), validate(createStaffSchema), staff.create)
router.patch('/staff/:id', can('staff.write'), validate(updateStaffSchema), staff.update)
router.delete('/staff/:id', can('staff.write'), staff.remove)

const canReadRoles = (req, res, next) =>
  hasPermission(req.admin, 'staff.view') || hasPermission(req.admin, 'roles.write')
    ? next()
    : can('roles.write')(req, res, next)
router.get('/roles/permissions', canReadRoles, roles.permissions)
router.get('/roles', canReadRoles, roles.list)
router.post('/roles', can('roles.write'), validate(roleSchema), roles.create)
router.put('/roles/:id', can('roles.write'), validate(roleSchema), roles.update)
router.delete('/roles/:id', can('roles.write'), roles.remove)

router.get('/users', can('users.view'), users.list)
router.get('/users/:id', can('users.view'), users.getOne)
router.patch('/users/:id/status', can('users.block'), users.setStatus)

router.get('/audit-logs', can('audit.view'), auditLogs.list)

// --- Phase 2: settings, content, enquiries ---
router.get('/settings', can('settings.view'), settings.get)
router.patch('/settings', can('settings.write'), settings.update)
router.get('/content', can('content.view'), settings.getContent)
router.patch('/content', can('content.write'), settings.updateContent)

/** Standard CRUD routes for one content resource. */
function resource(path, ctrl, schema, view, write) {
  router.get(path, can(view), ctrl.list)
  router.get(`${path}/:id`, can(view), ctrl.getOne)
  router.post(path, can(write), validate(schema), ctrl.create)
  router.put(`${path}/:id`, can(write), validate(schema), ctrl.update)
  router.delete(`${path}/:id`, can(write), ctrl.remove)
}
resource('/zones', zones, zoneSchema, 'settings.view', 'settings.write')
resource('/banners', banners, bannerSchema, 'content.view', 'content.write')
resource('/faqs', faqs, faqSchema, 'content.view', 'content.write')
resource('/legal-pages', legalPages, legalPageSchema, 'content.view', 'content.write')

router.get('/banner-options', can('content.view'), media.bannerOptions)
router.get('/media', can('content.view'), media.list)
router.post('/media', can('content.write'), uploadImage, media.upload)
router.delete('/media/:id', can('content.write'), media.remove)

// --- Phase 3: catalogue (doctors, medicines, lab tests, hospitals, …) — see config/catalogRegistry.js ---
/** Membership lists use membership.* permissions; every other list uses catalog.*. */
const catalogCan = (action) => (req, res, next) =>
  can(`${req.params.resource.startsWith('membership-') ? 'membership' : 'catalog'}.${action}`)(req, res, next)
router.get('/catalog/:resource', catalogCan('view'), catalog.resolve, catalog.list)
router.get('/catalog/:resource/:id', catalogCan('view'), catalog.resolve, catalog.getOne)
router.post('/catalog/:resource', catalogCan('write'), catalog.resolve, catalog.validateBody, catalog.create)
router.put('/catalog/:resource/:id', catalogCan('write'), catalog.resolve, catalog.validateBody, catalog.update)
router.delete('/catalog/:resource/:id', catalogCan('write'), catalog.resolve, catalog.remove)
router.post('/catalog-media', (req, res, next) => (hasPermission(req.admin, 'catalog.write') || hasPermission(req.admin, 'membership.write') ? next() : can('catalog.write')(req, res, next)), uploadImage, media.upload)

// --- Phase 4: partners (drivers, vendors, caretakers) & KYC ---
// Visibility per role (kyc.view or drivers/vendors/caretakers.view) is checked inside the controller.
router.get('/partners', partners.list)
router.get('/partners/:id', partners.getOne)
router.post('/partners/:id/review', validate(reviewPartnerSchema), partners.review)
router.post('/partners/:id/documents/:type/review', can('kyc.approve'), validate(reviewDocSchema), partners.reviewDocument)
router.get('/files/:id', partners.file)
// Ayushman (PM-JAY) cards customers uploaded — same reviewers as the KYC queue.
router.get('/ayushman', can('kyc.view'), partners.listCards)
router.get('/ayushman/:id', can('kyc.view'), partners.getCard)
router.post('/ayushman/:id/review', can('kyc.approve'), validate(reviewCardSchema), partners.reviewCard)
router.get('/kyc-doc-types', can('kyc.view'), partners.docTypes.list)
router.post('/kyc-doc-types', can('kyc.approve'), validate(docTypeSchema), partners.docTypes.create)
router.put('/kyc-doc-types/:id', can('kyc.approve'), validate(docTypeSchema), partners.docTypes.update)
router.delete('/kyc-doc-types/:id', can('kyc.approve'), partners.docTypes.remove)

// --- Phase 5: ambulance dispatch ---
router.get('/operations/live', can('operations.view'), operations.live)
router.get('/operations/emergency', can('operations.view'), operations.emergency)
router.get('/bookings/ambulance', can('bookings.view'), operations.list)
router.get('/bookings/ambulance/:id', can('bookings.view'), operations.getOne)
router.post('/bookings/ambulance/:id/assign', can('operations.dispatch'), validate(adminAssignSchema), operations.assign)
router.post('/bookings/ambulance/:id/cancel', can('operations.dispatch'), validate(requiredReasonSchema), operations.cancel)
router.get('/calls', can('bookings.view'), calls.listForBooking)
router.get('/bookings/lab', can('bookings.view'), operations.listLab)
router.get('/bookings/lab/:id', can('bookings.view'), operations.getLab)
router.post('/bookings/lab/:id/assign', can('bookings.write'), validate(assignAgentSchema), operations.assignLabAgent)
router.post('/bookings/lab/:id/collected', can('bookings.write'), operations.labCollected)
router.post('/bookings/lab/:id/processing', can('bookings.write'), operations.labProcessing)
router.post('/bookings/lab/:id/report', can('bookings.write'), uploadDocument, operations.uploadLabReport)
router.post('/bookings/lab/:id/cash', can('bookings.write'), operations.labCash)
router.post('/bookings/lab/:id/cancel', can('bookings.write'), validate(requiredReasonSchema), operations.cancelLabBooking)
router.get('/bookings/doctor', can('bookings.view'), operations.listDoctor)
router.get('/bookings/doctor/:id', can('bookings.view'), operations.getDoctor)
router.post('/bookings/doctor/:id/close', can('bookings.write'), validate(closeAppointmentSchema), operations.closeDoctor)
router.post('/bookings/doctor/:id/cash', can('bookings.write'), operations.doctorCash)
router.post('/bookings/doctor/:id/cancel', can('bookings.write'), validate(requiredReasonSchema), operations.cancelDoctor)
router.get('/bookings/blood', can('bookings.view'), operations.listBlood)
router.get('/bookings/blood/:id', can('bookings.view'), operations.getBlood)
router.post('/bookings/blood/:id/respond', can('bookings.write'), validate(bloodRespondSchema), operations.respondBlood)
router.post('/bookings/blood/:id/collected', can('bookings.write'), operations.collectedBloodAdmin)
router.post('/bookings/blood/:id/cancel', can('bookings.write'), validate(requiredReasonSchema), operations.cancelBloodAdmin)
router.get('/bookings/hospital', can('bookings.view'), operations.listHospital)
router.get('/bookings/hospital/:id', can('bookings.view'), operations.getHospital)
router.post('/bookings/hospital/:id/cancel', can('bookings.write'), validate(requiredReasonSchema), operations.cancelHospitalAdmin)
// --- Phase 10: notifications, support, reports ---
router.get('/notification-templates', can('notifications.view'), notifications.templates)
router.put('/notification-templates/:key', can('notifications.send'), validate(templateSchema), notifications.updateTemplate)
router.delete('/notification-templates/:key', can('notifications.send'), notifications.resetTemplate)
router.get('/campaigns', can('notifications.view'), notifications.campaigns)
router.post('/campaigns/preview', can('notifications.send'), notifications.preview)
router.post('/campaigns', can('notifications.send'), validate(campaignSchema), notifications.send)
router.get('/support/tickets', can('support.view'), support.list)
router.get('/support/tickets/:id', can('support.view'), support.getOne)
router.post('/support/tickets/:id/reply', can('support.write'), validate(staffReplySchema), support.reply)
router.patch('/support/tickets/:id', can('support.write'), validate(ticketUpdateSchema), support.update)
router.get('/reports/summary', can('reports.view'), reports.summary)
router.get('/reports/datasets', can('reports.view'), reports.datasets)
router.get('/reports/export/:dataset', can('reports.export'), reports.exportCsv)
router.post('/bookings/lab/:id/send-to-lab', can('bookings.write'), validate(sendToLabSchema), operations.sendToLab)

// --- Phase 10: partner panels (lab / blood bank staff, limited to their own place) ---
const bloodPanel = [can('bloodBanks.write'), panel.requireScope('blood_bank')]
router.get('/panel/blood/requests', ...bloodPanel, panel.bloodRequests)
router.get('/panel/blood/requests/:id', ...bloodPanel, panel.bloodRequest)
router.post('/panel/blood/requests/:id/respond', ...bloodPanel, validate(bloodRespondSchema), panel.bloodRespond)
router.post('/panel/blood/requests/:id/collected', ...bloodPanel, panel.bloodCollected)
router.get('/panel/blood/stock', ...bloodPanel, panel.stock)
router.put('/panel/blood/stock', ...bloodPanel, validate(bloodStockSchema), panel.updateStock)
const hospitalPanel = [can('hospitals.write'), panel.requireScope('hospital')]
router.get('/panel/hospital/requests', ...hospitalPanel, panel.hospitalRequests)
router.get('/panel/hospital/requests/:id', ...hospitalPanel, panel.hospitalRequest)
router.post('/panel/hospital/requests/:id/respond', ...hospitalPanel, validate(hospitalRespondSchema), panel.hospitalRespond)
router.post('/panel/hospital/requests/:id/admitted', ...hospitalPanel, panel.hospitalAdmitted)
router.post('/panel/hospital/requests/:id/complete', ...hospitalPanel, panel.hospitalCompleted)
router.get('/panel/hospital/beds', ...hospitalPanel, panel.beds)
router.put('/panel/hospital/beds', ...hospitalPanel, validate(bedsSchema), panel.updateBeds)
const labPanel = [can('labs.write'), panel.requireScope('lab')]
router.get('/panel/lab/bookings', ...labPanel, panel.labBookings)
router.get('/panel/lab/bookings/:id', ...labPanel, panel.labBooking)
router.post('/panel/lab/bookings/:id/processing', ...labPanel, panel.labProcessing)
router.post('/panel/lab/bookings/:id/report', ...labPanel, uploadDocument, panel.labReport)
router.get('/panel/lab/bookings/:id/report', ...labPanel, panel.labReportFile)
router.get('/memberships', can('users.view'), operations.listMemberships)
router.post('/memberships/:id/cancel', can('users.write'), validate(requiredReasonSchema), operations.cancelMembership)
router.get('/bookings/nursing', can('bookings.view'), operations.listNursing)
router.get('/bookings/nursing/:id', can('bookings.view'), operations.getNursing)
router.post('/bookings/nursing/:id/cancel', can('bookings.write'), validate(requiredReasonSchema), operations.cancelNursingBooking)
router.post('/bookings/nursing/:id/retry', can('bookings.write'), operations.retryNursingBooking)
router.post('/bookings/nursing/:id/review', can('bookings.write'), validate(moderateSchema), operations.moderateNursingReview)
router.get('/bookings/medicine', can('bookings.view'), operations.listMedicine)
router.get('/bookings/medicine/:id', can('bookings.view'), operations.getMedicine)
router.post('/bookings/medicine/:id/cancel', can('bookings.write'), validate(requiredReasonSchema), operations.cancelMedicineOrder)
router.post('/bookings/medicine/:id/retry', can('bookings.write'), operations.retryMedicineOrder)

// --- Phase 6: payments, commission, payouts, coupons ---
router.get('/commission-rules', can('pricing.view'), finance.listCommissionRules)
router.post('/commission-rules', can('pricing.write'), validate(commissionRuleSchema), finance.commissionRules.create)
router.put('/commission-rules/:id', can('pricing.write'), validate(commissionRuleSchema), finance.commissionRules.update)
router.delete('/commission-rules/:id', can('pricing.write'), finance.commissionRules.remove)
router.get('/payments', can('payments.view'), finance.listPayments)
router.post('/payments/:id/refund', can('payments.payout'), validate(refundSchema), finance.refund)
router.get('/balances', can('payments.view'), finance.balances)
router.get('/balances/:userId', can('payments.view'), finance.ledger)
router.post('/balances/:userId/adjust', can('payments.payout'), validate(adjustmentSchema), finance.adjust)
router.get('/payouts', can('payments.view'), finance.listPayouts)
router.post('/payouts', can('payments.payout'), validate(payoutCreateSchema), finance.createPayout)
router.post('/payouts/:id/paid', can('payments.payout'), validate(payoutPaidSchema), finance.markPayoutPaid)
router.post('/payouts/:id/cancel', can('payments.payout'), finance.cancelPayout)
router.get('/coupons', can('offers.view'), finance.coupons.list)
router.post('/coupons', can('offers.write'), validate(couponSchema), finance.coupons.create)
router.put('/coupons/:id', can('offers.write'), validate(couponSchema), finance.coupons.update)
router.delete('/coupons/:id', can('offers.write'), finance.coupons.remove)
router.get('/coupons/:id/redemptions', can('offers.view'), finance.redemptions)

router.get('/enquiries', can('enquiries.view'), enquiries.list)
router.patch('/enquiries/:id', can('enquiries.write'), validate(enquiryUpdateSchema), enquiries.update)

export default router
