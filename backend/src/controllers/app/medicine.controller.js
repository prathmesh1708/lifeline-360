import MedicineOrder from '../../models/bookings/MedicineOrder.js'
import { processPrescription } from '../../services/rxRead.service.js'
import {
  availabilityNear,
  cancelOrder,
  createOrder,
  noVendorMessage,
  orderOut,
  priceCart,
  respondToQuote,
  retryOrder,
} from '../../services/medicine.service.js'
import { trackNow } from '../../services/deliveryTrack.service.js'
import { sendPrivateFile, storePrivateFile } from '../../services/partner.service.js'
import { ApiError } from '../../utils/ApiError.js'
import { PrivateFile } from '../../models/partners/index.js'
import { Medicine } from '../../models/catalog/index.js'

/** POST /api/v1/app/medicine/prescriptions (multipart `file`) → { fileId }. Private: only you, the pharmacy on your order and admins can open it. */
export async function uploadPrescription(req, res) {
  const file = await storePrivateFile(req.file, req.user._id, 'prescription')
  // Read the medicines off it in the background; the order picks the result up when it's ready.
  processPrescription(file._id)
  res.status(201).json({ success: true, data: { fileId: file._id } })
}

/**
 * GET /api/v1/app/medicine/prescriptions/:id — what was read off your uploaded
 * prescription, with today's catalogue price for an estimate (the pharmacy sets
 * the final price in its quote). `status` is pending until reading finishes.
 */
export async function prescriptionRead(req, res) {
  if (!/^[a-f\d]{24}$/i.test(req.params.id))
    throw new ApiError(404, 'Prescription not found')
  const file = await PrivateFile.findOne({
    _id: req.params.id,
    owner: req.user._id,
    purpose: 'prescription',
  })
    .select('extraction')
    .lean()
  if (!file) throw new ApiError(404, 'Prescription not found')
  const x = file.extraction || {}
  const lines = x.lines || []
  const meds = await Medicine.find({
    code: { $in: lines.map((l) => l.medicine).filter(Boolean) },
    active: true,
  })
    .select('code name pack price mrp rx')
    .lean()
  const out = lines.map((l) => {
    const m = meds.find((d) => d.code === l.medicine)
    return {
      text: l.text,
      dosage: l.dosage,
      days: l.days,
      qty: l.qty,
      status: m ? l.status : 'unmatched',
      medicine: m?.code,
      name: m?.name,
      pack: m?.pack,
      price: m?.price,
      mrp: m?.mrp,
      rx: m?.rx,
    }
  })
  const estimate = out.reduce(
    (n, l) => n + (l.status === 'matched' && l.price ? l.price * l.qty : 0),
    0
  )
  res.json({
    success: true,
    data: {
      status: x.status || 'pending',
      isPrescription: x.isPrescription !== false,
      doctor: x.doctor || '',
      lines: out,
      estimate,
    },
  })
}

/** POST /api/v1/app/medicine/cart — prices + delivery fee for a cart before ordering. */
export async function priceCartPreview(req, res) {
  const { items, totals, needsPrescription } = await priceCart(req.body.items)
  res.json({ success: true, data: { items, totals, needsPrescription } })
}

/**
 * POST /api/v1/app/medicine/availability  { address: { location?, city, pincode }, items? }
 * Which medicines a partner pharmacy can deliver to this address right now
 * (codes only, never stock counts), so the app can mark the rest unavailable.
 */
export async function availability(req, res) {
  const { address, items } = req.body
  const r = await availabilityNear(address, items)
  res.json({
    success: true,
    data: {
      stores: r.stores,
      available: r.available,
      reason: r.reason,
      message: r.reason ? noVendorMessage(r.reason) : '',
    },
  })
}

/** POST /api/v1/app/medicine/orders */
export async function create(req, res) {
  const o = await createOrder(req.user._id, req.body)
  res.status(201).json({ success: true, data: orderOut(o, 'customer') })
}

/** Just enough of the rider's delivery for the customer's view (no pharmacy phone, no offers). */
const DELIVERY_FIELDS = 'status riderSnapshot times'

export async function list(req, res) {
  const items = await MedicineOrder.find({ customer: req.user._id })
    .populate('delivery', DELIVERY_FIELDS)
    .sort({ createdAt: -1 })
    .limit(50)
  res.json({ success: true, data: items.map((o) => orderOut(o, 'customer')) })
}

export async function getOne(req, res) {
  const o = await MedicineOrder.findOne({
    _id: req.params.id,
    customer: req.user._id,
  }).populate('delivery', DELIVERY_FIELDS)
  if (!o) throw new ApiError(404, 'Order not found')
  res.json({ success: true, data: orderOut(o, 'customer') })
}

/** GET /api/v1/app/medicine/orders/:id/tracking — the rider's last position and route; null while no rider has the order. */
export async function tracking(req, res) {
  const o = await MedicineOrder.findOne({ _id: req.params.id, customer: req.user._id })
    .select('delivery')
    .lean()
  if (!o) throw new ApiError(404, 'Order not found')
  res.json({ success: true, data: o.delivery ? await trackNow(o.delivery) : null })
}

/** POST /api/v1/app/medicine/orders/:id/quote  { accept } — approve or decline the pharmacy's changes. */
export async function quote(req, res) {
  const o = await respondToQuote(req.user._id, req.params.id, req.body.accept)
  res.json({ success: true, data: orderOut(o, 'customer') })
}

export async function cancel(req, res) {
  const o = await cancelOrder(req.params.id, {
    by: 'customer',
    reason: req.body.reason,
    customerId: req.user._id,
  })
  res.json({ success: true, data: orderOut(o, 'customer') })
}

export async function retry(req, res) {
  const o = await retryOrder(req.params.id, { customer: req.user._id })
  res.json({ success: true, data: orderOut(o, 'customer') })
}

/** GET /api/v1/app/medicine/orders/:id/prescription */
export async function prescription(req, res) {
  const o = await MedicineOrder.findOne({ _id: req.params.id, customer: req.user._id })
    .select('prescription')
    .lean()
  if (!o?.prescription?.file) throw new ApiError(404, 'No prescription on this order')
  await sendPrivateFile(res, o.prescription.file)
}
