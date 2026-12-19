import { randomBytes } from 'node:crypto'
import MedicineOrder from '../../models/bookings/MedicineOrder.js'
import VendorItem from '../../models/partners/VendorItem.js'
import { Partner } from '../../models/partners/index.js'
import { Medicine, MedicineCategory } from '../../models/catalog/index.js'
import {
  acceptOrder,
  requoteOrder,
  endOffer,
  markDelivered,
  markReady,
  offerWaitingOrders,
  orderOut,
  rejectOrder,
} from '../../services/medicine.service.js'
import { sendPrivateFile } from '../../services/partner.service.js'
import { ApiError } from '../../utils/ApiError.js'
import { escapeRegex } from '../../utils/pagination.js'

/** Vendor endpoints need an approved pharmacy. */
async function vendor(req, { approved = true } = {}) {
  if (req.user.role !== 'vendor')
    throw new ApiError(403, 'Pharmacies only', { code: 'NOT_VENDOR' })
  const p = await Partner.findOne({ user: req.user._id, role: 'vendor' })
  if (!p) throw new ApiError(403, 'Finish signing up first', { code: 'NOT_VENDOR' })
  if (approved && p.status !== 'approved')
    throw new ApiError(403, 'Your pharmacy must be verified first', {
      code: 'NOT_APPROVED',
    })
  return p
}

const view = async (o) =>
  orderOut(
    await o.populate([
      { path: 'customer', select: 'name' },
      { path: 'delivery', select: 'status riderSnapshot' },
    ]),
    'vendor'
  )

/** GET /api/v1/partner/vendor/store */
export async function getStore(req, res) {
  const p = await vendor(req, { approved: false })
  res.json({ success: true, data: { open: p.storeOpen, status: p.status } })
}

/** POST /api/v1/partner/vendor/store  { open } — closing passes on any order waiting for you. */
export async function setStore(req, res) {
  const p = await vendor(req)
  p.storeOpen = req.body.open
  await p.save()
  if (!p.storeOpen) {
    const waiting = await MedicineOrder.find({
      status: 'new',
      'offer.vendor': req.user._id,
    })
      .select('_id')
      .lean()
    for (const o of waiting)
      await endOffer(o._id, req.user._id, 'rejected', 'store closed')
  } else {
    setImmediate(() => offerWaitingOrders().catch(console.error))
  }
  res.json({ success: true, data: { open: p.storeOpen } })
}

/** Live catalogue medicines, plus the ones this pharmacy added that are still waiting for approval. */
const visibleTo = (userId) => ({ $or: [{ active: true }, { addedBy: userId }] })

/**
 * Whether this pharmacy sets what customers pay for a medicine: it added it and
 * no admin has changed the price since. Everything else sells at the admin's
 * price. (If its saved price no longer matches the catalogue, an admin changed
 * it before `adminPrice` was recorded.)
 */
const setsPrice = (m, v, userId) =>
  String(m.addedBy || '') === String(userId) &&
  !m.adminPrice &&
  (!v || v.price === m.price)

/** One catalogue row with this pharmacy's price and stock. `pending` = hidden from customers until an admin approves it. */
const itemOut = (m, v, userId) => ({
  id: m.code,
  name: m.name,
  maker: m.maker,
  category: m.category,
  pack: m.pack,
  mrp: m.mrp,
  rx: m.rx,
  price: m.price,
  /** The price is the admin's; the pharmacy can only change its stock. */
  priceLocked: !setsPrice(m, v, userId),
  stock: v?.stock ?? 0,
  lowStockAt: v?.lowStockAt ?? 5,
  inStock: Boolean(v?.inStock && v.stock > 0),
  stocked: Boolean(v),
  pending: !m.active,
})

const MEDICINE_DETAILS = ['name', 'maker', 'pack', 'category', 'mrp', 'rx']
const invalid = (fieldErrors) =>
  ApiError.validation('Please correct the highlighted fields.', fieldErrors)

async function assertCategory(code) {
  if (!(await MedicineCategory.exists({ code, active: true })))
    throw invalid({ category: 'Pick one of the Lifeline 360 categories' })
}

/** GET /api/v1/partner/vendor/catalogue — the master catalogue with this pharmacy's price and stock. */
export async function catalogue(req, res) {
  await vendor(req, { approved: false })
  const [meds, cats, mine] = await Promise.all([
    Medicine.find(visibleTo(req.user._id)).sort({ sortOrder: 1 }).lean(),
    MedicineCategory.find({ active: true }).sort({ sortOrder: 1 }).lean(),
    VendorItem.find({ vendor: req.user._id }).lean(),
  ])
  const byCode = new Map(mine.map((v) => [v.medicine, v]))
  res.json({
    success: true,
    data: {
      categories: cats.map((c) => ({ id: c.code, label: c.label })),
      items: meds.map((m) => itemOut(m, byCode.get(m.code), req.user._id)),
    },
  })
}

/**
 * POST /api/v1/partner/vendor/catalogue — add a medicine that isn't in the catalogue yet.
 * It is saved hidden with this pharmacy's price and stock; customers see it once an admin approves it.
 */
export async function addMedicine(req, res) {
  const p = await vendor(req, { approved: false })
  const { price, stock, lowStockAt, inStock, ...details } = req.body
  if (price > details.mrp)
    throw invalid({ price: `Can’t be more than the MRP (₹${details.mrp})` })
  await assertCategory(details.category)
  const same = await Medicine.findOne({
    name: new RegExp(`^${escapeRegex(details.name)}$`, 'i'),
    pack: new RegExp(`^${escapeRegex(details.pack)}$`, 'i'),
    ...visibleTo(req.user._id),
  }).lean()
  if (same) {
    throw new ApiError(
      409,
      same.active
        ? `${same.name} is already in the catalogue. Search for it and set your price and stock.`
        : `You’ve already added ${same.name}. It’s waiting for approval.`,
      { code: 'ALREADY_IN_CATALOGUE' }
    )
  }
  const slug =
    details.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'medicine'
  const last = await Medicine.findOne().sort({ sortOrder: -1 }).select('sortOrder').lean()
  const med = await Medicine.create({
    ...details,
    code: `${slug}-${randomBytes(3).toString('hex')}`,
    price,
    active: false,
    sortOrder: (last?.sortOrder ?? 0) + 1,
    addedBy: req.user._id,
    addedByName: p.displayName,
  })
  const item = await VendorItem.create({
    vendor: req.user._id,
    medicine: med.code,
    price,
    stock,
    lowStockAt,
    inStock,
  })
  res.status(201).json({ success: true, data: itemOut(med, item, req.user._id) })
}

/** PUT /api/v1/partner/vendor/catalogue/:code  { price, stock, lowStockAt, inStock, ...details while waiting for approval } */
export async function updateItem(req, res) {
  await vendor(req, { approved: false })
  const med = await Medicine.findOne({
    code: req.params.code,
    ...visibleTo(req.user._id),
  })
  if (!med)
    throw new ApiError(404, 'This medicine is no longer in the Lifeline 360 catalogue.', {
      code: 'NOT_IN_CATALOGUE',
    })
  const { price, stock, lowStockAt, inStock, ...details } = req.body
  // A pharmacy can correct its own medicine until an admin approves it; live ones are edited by admins only.
  if (!med.active) {
    if (details.category !== undefined && details.category !== med.category)
      await assertCategory(details.category)
    for (const key of MEDICINE_DETAILS)
      if (details[key] !== undefined) med[key] = details[key]
  }
  if (price > med.mrp)
    throw invalid({ price: `Can’t be more than the MRP (₹${med.mrp})` })
  const current = await VendorItem.findOne({ vendor: req.user._id, medicine: med.code }).lean()
  if (setsPrice(med, current, req.user._id)) med.price = price
  else if (String(med.addedBy || '') === String(req.user._id)) med.adminPrice = true
  if (med.isModified()) await med.save()
  const item = await VendorItem.findOneAndUpdate(
    { vendor: req.user._id, medicine: med.code },
    { price: med.price, stock, lowStockAt, inStock, vendor: req.user._id, medicine: med.code },
    { upsert: true, returnDocument: 'after' }
  )
  res.json({ success: true, data: itemOut(med, item, req.user._id) })
}

/** GET /api/v1/partner/vendor/orders — waiting offers, active orders and the last 50 closed ones. */
export async function orders(req, res) {
  await vendor(req)
  const me = req.user._id
  const list = await MedicineOrder.find({
    $or: [{ status: 'new', 'offer.vendor': me }, { vendor: me }],
  })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate('customer', 'name')
    .populate('delivery', 'status riderSnapshot')
  res.json({ success: true, data: list.map((o) => orderOut(o, 'vendor')) })
}

export async function accept(req, res) {
  await vendor(req)
  res.json({
    success: true,
    data: await view(await acceptOrder(req.user._id, req.params.id, req.body)),
  })
}
/** POST /vendor/orders/:id/quote — changes found while packing go back to the customer. */
export async function requote(req, res) {
  await vendor(req)
  res.json({
    success: true,
    data: await view(await requoteOrder(req.user._id, req.params.id, req.body)),
  })
}
export async function reject(req, res) {
  await vendor(req)
  await rejectOrder(req.user._id, req.params.id, req.body.reason)
  res.json({ success: true })
}
export async function ready(req, res) {
  await vendor(req)
  res.json({
    success: true,
    data: await view(await markReady(req.user._id, req.params.id)),
  })
}
export async function delivered(req, res) {
  await vendor(req)
  res.json({
    success: true,
    data: await view(await markDelivered(req.user._id, req.params.id, req.body)),
  })
}

/** GET /api/v1/partner/vendor/orders/:id/prescription — only while the order is offered to or with this pharmacy. */
export async function prescription(req, res) {
  await vendor(req)
  const o = await MedicineOrder.findOne({
    _id: req.params.id,
    $or: [{ 'offer.vendor': req.user._id }, { vendor: req.user._id }],
  })
    .select('prescription')
    .lean()
  if (!o?.prescription?.file) throw new ApiError(404, 'No prescription on this order')
  await sendPrivateFile(res, o.prescription.file)
}
