import crypto from 'node:crypto'
import MedicineOrder, { MEDICINE_ACTIVE } from '../models/bookings/MedicineOrder.js'
import VendorItem from '../models/partners/VendorItem.js'
import { Partner } from '../models/partners/index.js'
import { Medicine } from '../models/catalog/index.js'
import { VendorAccount } from '../models/auth/accounts.js'
import { getSetting } from './settings.service.js'
import { distanceKm, isPoint, sameCity } from './geo.js'
import { addressLocation } from './maps.service.js'
import { commissionPercent, recordJobEarning, split } from './ledger.service.js'
import { recordCashPayment } from './payments.service.js'
import { emitToOps, emitToUser } from '../sockets/index.js'
import { makeImageToken } from '../utils/signedLink.js'
import { ApiError } from '../utils/ApiError.js'
import { bookingEvent, notify as push } from './notify.service.js'

/**
 * Medicine orders (Phase 7). Same shape as ambulance dispatch: an order is
 * offered to ONE pharmacy at a time for `ops.orderAcceptMinutes`; reject or
 * timeout passes it on. Pharmacies are ranked by how many of the items they
 * have in stock, then distance. The pharmacy delivers (its own rider) and
 * marks the order delivered, which records its earning.
 */

const timers = new Map()
const clearTimer = (id) => {
  clearTimeout(timers.get(String(id)))
  timers.delete(String(id))
}

/* -------------------------------------------------------------- shapes */

const firstName = (n = '') => n.trim().split(/\s+/)[0] || 'Customer'

/** What each side sees. Phone numbers aren't exchanged (masked calling comes later); admins see everything. */
export function orderOut(o, viewer = 'customer') {
  const base = {
    id: o._id,
    code: o.code,
    status: o.status,
    items: o.items,
    needsPrescription: o.needsPrescription,
    hasPrescription: Boolean(o.prescription?.file),
    /** Medicines read off the prescription photo (suggestions for the pharmacist; null when not read). */
    prescriptionRead:
      o.prescription?.file && o.prescription.extractionStatus
        ? {
            status: o.prescription.extractionStatus,
            doctor: o.prescription.doctor || '',
            lines: o.prescription.extracted || [],
          }
        : null,
    paymentMethod: o.paymentMethod,
    totals:
      viewer === 'customer'
        ? {
            items: o.totals?.items,
            deliveryFee: o.totals?.deliveryFee,
            total: o.totals?.total,
          }
        : o.totals,
    payment: o.payment?.status
      ? {
          status: o.payment.status,
          method: o.payment.method,
          amount: o.payment.amount,
          discount: o.payment.discount,
        }
      : null,
    timeline: o.timeline,
    createdAt: o.createdAt,
    quoteSentAt: o.quoteSentAt,
    readyAt: o.readyAt,
    deliveredAt: o.deliveredAt,
    cancelReason: o.cancelReason,
    noVendorReason: o.noVendorReason || '',
    noVendorMessage:
      o.status === 'no_vendor'
        ? noVendorMessage(
            o.noVendorReason,
            (o.items || []).map((i) => i.name)
          )
        : '',
  }
  if (viewer === 'customer') {
    return {
      ...base,
      address: o.address,
      vendor: o.vendor
        ? { name: o.vendorSnapshot?.name, area: o.vendorSnapshot?.area }
        : null,
      /**
       * The Lifeline rider carrying this order, once one has taken it. Name,
       * photo, vehicle and plate — numbers aren't exchanged. Null while the
       * pharmacy is delivering it itself.
       */
      rider: o.delivery?.riderSnapshot?.name
        ? {
            name: o.delivery.riderSnapshot.name,
            vehicle: o.delivery.riderSnapshot.vehicle,
            plate: o.delivery.riderSnapshot.plate,
            /** Only while they are on the way: to recognise them at the door. */
            photoUrl:
              o.delivery.riderSnapshot.photo && ['ready', 'picked_up'].includes(o.status)
                ? `/api/v1/public/files/${makeImageToken(o.delivery.riderSnapshot.photo)}`
                : null,
          }
        : null,
      /** The delivery to follow on the map (socket room `delivery:<id>`). */
      deliveryId: o.delivery?._id ? String(o.delivery._id) : null,
      deliveryOtp: ['packing', 'ready', 'picked_up'].includes(o.status)
        ? o.deliveryOtp
        : undefined,
    }
  }
  if (viewer === 'vendor') {
    const customer = o.customer?.name !== undefined ? o.customer : null
    return {
      ...base,
      customerName: firstName(customer?.name),
      address: {
        line: o.address?.line,
        area: o.address?.area,
        city: o.address?.city,
        pincode: o.address?.pincode,
        location: o.address?.location,
      },
      acceptBy: o.offer?.expiresAt ?? null,
      distanceKm: o.offers?.at?.(-1)?.distanceKm ?? null,
      cashCollected: o.cashCollected,
      /**
       * The Lifeline rider collecting this order, once one has taken it — hand
       * the medicines to them. Null while riders are still being asked, or
       * when the pharmacy delivers it itself.
       */
      rider:
        o.delivery?.riderSnapshot?.name &&
        ['assigned', 'picked_up', 'delivered'].includes(o.delivery.status)
          ? {
              name: o.delivery.riderSnapshot.name,
              vehicle: o.delivery.riderSnapshot.vehicle,
              plate: o.delivery.riderSnapshot.plate,
            }
          : null,
      /** The rider has the medicines: nothing left for the counter to do. */
      riderHasIt: ['picked_up', 'delivered'].includes(o.delivery?.status),
    }
  }
  return { ...(o.toObject?.() ?? o), id: o._id }
}

const vendorView = async (o) =>
  orderOut(
    await o.populate([
      { path: 'customer', select: 'name' },
      { path: 'delivery', select: 'status riderSnapshot' },
    ]),
    'vendor'
  )

async function notify(o, extraVars = {}) {
  bookingEvent('medicine', o, extraVars)
  // The customer's view shows the rider, which lives on the delivery document.
  if (o.delivery && !o.populated?.('delivery'))
    await o.populate?.('delivery', 'status riderSnapshot times')
  emitToUser(
    String(o.customer?._id ?? o.customer),
    'order:update',
    orderOut(o, 'customer')
  )
  if (o.vendor) emitToUser(String(o.vendor), 'vendor:order', await vendorView(o))
  emitToOps('ops:order', orderOut(o, 'admin'))
}

/**
 * Pushes an order's change out to everyone watching it. Exported for the
 * delivery dispatcher, which moves the order into `picked_up` from outside
 * this file. `extraVars` fills template placeholders this file can't know,
 * such as the rider's name.
 */
export const notifyOrder = notify

/* -------------------------------------------------------------- pricing */

/** Today's delivery charge and free-delivery limit (Admin → Settings → Medicine orders). */
async function deliveryTerms() {
  return {
    fee: Number(await getSetting('medicine.deliveryFee')) || 0,
    freeAbove: Number(await getSetting('medicine.freeDeliveryAbove')) || 0,
  }
}

/** The terms an order was placed under. Orders from before they were stored use today's. */
const termsOf = async (order) =>
  order.deliveryTerms?.fee != null ? order.deliveryTerms : deliveryTerms()

function computeTotals(items, terms) {
  const itemsTotal = items
    .filter((i) => !i.unavailable)
    .reduce((s, i) => s + i.price * i.qty, 0)
  const free = terms.freeAbove && itemsTotal >= terms.freeAbove
  const deliveryFee = itemsTotal && !free ? terms.fee : 0
  return { items: itemsTotal, deliveryFee, total: itemsTotal + deliveryFee }
}

/** Prices a cart from the master catalogue (pharmacies may quote lower later). */
export async function priceCart(cart) {
  const codes = [...new Set(cart.map((c) => c.medicine))]
  const meds = await Medicine.find({ code: { $in: codes }, active: true }).lean()
  const byCode = new Map(meds.map((m) => [m.code, m]))
  const items = cart.map((c, i) => {
    const m = byCode.get(c.medicine)
    if (!m)
      throw ApiError.validation('Please correct the highlighted fields.', {
        [`items.${i}.medicine`]: 'This medicine is no longer available',
      })
    return {
      medicine: m.code,
      name: m.name,
      pack: m.pack,
      rx: m.rx,
      qty: c.qty,
      mrp: m.mrp,
      price: m.price,
    }
  })
  const terms = await deliveryTerms()
  return {
    items,
    terms,
    totals: computeTotals(items, terms),
    needsPrescription: items.some((i) => i.rx),
  }
}

/* -------------------------------------------------------------- creating */

async function newCode() {
  for (let i = 0; i < 10; i++) {
    const code = `LL-M-${Math.floor(10000 + Math.random() * 90000)}`
    if (!(await MedicineOrder.exists({ code }))) return code
  }
  throw new ApiError(500, 'Could not create an order code')
}

export async function createOrder(customerId, input) {
  if ((await getSetting('service.medicine.enabled')) === false)
    throw new ApiError(503, 'Medicine delivery is paused right now.', {
      code: 'SERVICE_OFF',
    })
  const rxOnly = !input.items?.length && Boolean(input.prescriptionFileId)
  const { items, totals, terms, needsPrescription } = rxOnly
    ? {
        items: [],
        terms: await deliveryTerms(),
        totals: { items: 0, deliveryFee: 0, total: 0 },
        needsPrescription: true,
      }
    : await priceCart(input.items)
  const minOrder = Number(await getSetting('medicine.minOrder')) || 0
  if (!rxOnly && totals.items < minOrder)
    throw ApiError.validation('Please correct the highlighted fields.', {
      items: `Minimum order is ₹${minOrder}`,
    })
  if (needsPrescription && !input.prescriptionFileId) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      prescriptionFileId: 'Upload a prescription for the medicines marked Rx',
    })
  }
  let rxRead = null
  if (input.prescriptionFileId) {
    const { PrivateFile } = await import('../models/partners/index.js')
    const file = await PrivateFile.findOne({
      _id: input.prescriptionFileId,
      owner: customerId,
      purpose: 'prescription',
    })
      .select('extraction')
      .lean()
    if (!file)
      throw ApiError.validation('Please correct the highlighted fields.', {
        prescriptionFileId: 'Upload the prescription again',
      })
    rxRead = file.extraction || null
  }
  // Don't create an order no pharmacy can take: say why instead (rx-only orders just need a store in reach).
  const location = await addressLocation(input.address)
  const place = { ...input.address, location }
  const { available, reason } = await availabilityNear(
    place,
    rxOnly ? undefined : items.map((i) => i.medicine)
  )
  if (
    rxOnly ? reason === 'out_of_range' || reason === 'no_open_store' : !available.length
  ) {
    const message = noVendorMessage(
      reason || 'not_stocked',
      items.map((i) => i.name)
    )
    throw new ApiError(422, message, {
      code: 'NOT_AVAILABLE_NEARBY',
      fieldErrors: { items: message },
    })
  }
  const order = await MedicineOrder.create({
    code: await newCode(),
    customer: customerId,
    items,
    totals,
    // Kept on the order, so a delivery charge changed later can't alter a bill the customer already agreed to.
    deliveryTerms: terms,
    needsPrescription,
    prescription: input.prescriptionFileId
      ? {
          file: input.prescriptionFileId,
          note: input.prescriptionNote || '',
          // Copied from the upload if it was read already; otherwise attachRxExtraction fills it in.
          extractionStatus: rxRead?.status,
          doctor: rxRead?.doctor || '',
          extracted: rxRead?.lines || [],
        }
      : undefined,
    address: place,
    paymentMethod: input.paymentMethod,
    deliveryOtp: String(crypto.randomInt(1000, 10000)),
    timeline: [{ status: 'searching', by: 'customer' }],
  })
  emitToOps('ops:order', orderOut(order, 'admin'))
  routeNext(order._id).catch((e) => console.error('[medicine] route failed', e))
  return order
}

/* -------------------------------------------------------------- routing */

/**
 * Open, approved pharmacies that deliver to `place` (an address: `location`
 * and/or `city` + `pincode`), each with its distance. A store delivers within
 * the smaller of its own radius and `medicine.maxRadiusKm`. With no GPS on
 * either side it falls back to the same pincode, else the same city.
 */
async function reachableVendors(place) {
  const radius = Number(await getSetting('medicine.maxRadiusKm')) || 8
  const vendors = await Partner.find({
    role: 'vendor',
    status: 'approved',
    storeOpen: true,
  })
    .select('user displayName area city details')
    .lean()
  const here = place?.location
  return vendors
    .map((v) => {
      const km = distanceKm(here, v.details?.location)
      const reach = Math.min(radius, Number(v.details?.deliveryRadiusKm) || radius)
      const near =
        km != null
          ? km <= reach
          : Boolean(
              (place?.pincode && v.details?.pincode === place.pincode) ||
              sameCity(v.city, place?.city)
            )
      return { vendor: v, km, near }
    })
    .filter((c) => c.near)
}

/**
 * Which medicines can be delivered to `place` right now: the codes at least one
 * reachable pharmacy has in stock (all codes, or only `codes`). `reason` says
 * why nothing can be, when no store reaches the address.
 */
export async function availabilityNear(place, codes) {
  const reachable = await reachableVendors(place)
  if (!reachable.length) {
    const anyOpen = await Partner.exists({
      role: 'vendor',
      status: 'approved',
      storeOpen: true,
    })
    return {
      stores: 0,
      available: [],
      reason: anyOpen ? 'out_of_range' : 'no_open_store',
    }
  }
  const filter = {
    vendor: { $in: reachable.map((c) => c.vendor.user) },
    inStock: true,
    stock: { $gt: 0 },
  }
  if (codes) filter.medicine = { $in: codes }
  const available = await VendorItem.distinct('medicine', filter)
  return {
    stores: reachable.length,
    available,
    reason: available.length || (codes && !codes.length) ? null : 'not_stocked',
  }
}

/** Customer-facing words for a reason from availabilityNear / whyNoVendor. */
export function noVendorMessage(reason, names = []) {
  const what = names.length
    ? names.slice(0, 3).join(', ') +
      (names.length > 3 ? ` and ${names.length - 3} more` : '')
    : 'these medicines'
  return (
    {
      no_open_store:
        'No partner pharmacy is open right now. Please try again a little later.',
      out_of_range: 'No partner pharmacy delivers to this address yet.',
      not_stocked: `No pharmacy near you has ${what} in stock right now.`,
      all_declined:
        'The pharmacies near you that have these medicines couldn’t take the order right now. Try again in a few minutes.',
    }[reason] || 'No nearby pharmacy can take this order right now.'
  )
}

/** Why routing found nobody, for the customer and the admin. */
async function whyNoVendor(order) {
  const codes = order.items.filter((i) => !i.unavailable).map((i) => i.medicine)
  const { reason } = await availabilityNear(
    order.address,
    order.items.length ? codes : undefined
  )
  // Somebody reachable stocks it, so they were all asked already (declined / timed out) or are busy.
  return reason || 'all_declined'
}

/** Catalogue medicines matched on a prescription-only order's photo, as `{ medicine, qty }`. */
const rxWanted = (order) =>
  (order.prescription?.extracted || [])
    .filter((l) => l.status === 'matched' && l.medicine)
    .map((l) => ({ medicine: l.medicine, qty: l.qty || 1 }))

/**
 * A prescription was read after the order was placed (the photo is read in the
 * background): save the medicines on the order and refresh the pharmacy's view.
 */
export async function attachRxExtraction(fileId, extraction) {
  const set = { 'prescription.extractionStatus': extraction.status }
  if (extraction.status === 'done')
    Object.assign(set, {
      'prescription.doctor': extraction.doctor || '',
      'prescription.extracted': extraction.lines || [],
    })
  const orders = await MedicineOrder.find({
    'prescription.file': fileId,
    status: { $in: MEDICINE_ACTIVE },
  }).select('_id')
  for (const { _id } of orders) {
    const o = await MedicineOrder.findOneAndUpdate(
      { _id },
      { $set: set },
      { returnDocument: 'after' }
    )
    if (!o) continue
    const to = o.status === 'new' ? o.offer?.vendor : o.vendor
    if (to) emitToUser(String(to), 'vendor:order', await vendorView(o))
    emitToUser(String(o.customer), 'order:update', orderOut(o, 'customer'))
  }
}

/** Open, approved pharmacies that reach the order and weren't asked yet, ranked by items in stock then distance. */
async function candidates(order) {
  const asked = new Set(order.offers.map((o) => String(o.vendor)))
  const reachable = await reachableVendors(order.address)
  const users = reachable.map((c) => c.vendor.user)
  const busyCounts = await MedicineOrder.aggregate([
    { $match: { 'offer.vendor': { $in: users }, status: 'new' } },
    { $group: { _id: '$offer.vendor', n: { $sum: 1 } } },
  ])
  const pending = new Set(busyCounts.map((b) => String(b._id)))
  // A prescription-only order is ranked by the medicines read off the photo (any stock counts; still offered to all in reach).
  const wanted = order.items.length ? order.items : rxWanted(order)
  const stock = await VendorItem.find({
    vendor: { $in: users },
    medicine: { $in: wanted.map((i) => i.medicine) },
    inStock: true,
  }).lean()
  return reachable
    .filter(
      (c) => !asked.has(String(c.vendor.user)) && !pending.has(String(c.vendor.user))
    )
    .map((c) => ({
      ...c,
      have: wanted.filter((i) =>
        stock.some(
          (st) =>
            String(st.vendor) === String(c.vendor.user) &&
            st.medicine === i.medicine &&
            st.stock >= (order.items.length ? i.qty : 1)
        )
      ).length,
    }))
    .filter((c) => order.items.length === 0 || c.have > 0)
    .sort((a, b) => b.have - a.have || (a.km ?? Infinity) - (b.km ?? Infinity))
}

export async function routeNext(orderId) {
  const order = await MedicineOrder.findById(orderId)
  if (!order || order.status !== 'searching') return
  const minutes = Number(await getSetting('ops.orderAcceptMinutes')) || 5
  const [next] = await candidates(order)
  if (!next) {
    const reason = await whyNoVendor(order)
    const none = await MedicineOrder.findOneAndUpdate(
      { _id: orderId, status: 'searching' },
      {
        status: 'no_vendor',
        noVendorReason: reason,
        $push: { timeline: { status: 'no_vendor', by: 'system', note: reason } },
      },
      { returnDocument: 'after' }
    )
    if (none) await notify(none)
    return
  }
  const expiresAt = new Date(Date.now() + minutes * 60000)
  const offered = await MedicineOrder.findOneAndUpdate(
    { _id: orderId, status: 'searching' },
    {
      status: 'new',
      offer: { vendor: next.vendor.user, expiresAt },
      $push: {
        offers: {
          vendor: next.vendor.user,
          distanceKm: next.km == null ? undefined : Math.round(next.km * 10) / 10,
          itemsInStock: next.have,
          offeredAt: new Date(),
        },
      },
    },
    { returnDocument: 'after' }
  )
  if (!offered) return
  emitToUser(String(next.vendor.user), 'vendor:order:new', await vendorView(offered))
  push(
    'vendor.new_order',
    next.vendor.user,
    { code: offered.code, items: offered.items.length, minutes },
    {
      ref: { type: 'medicine', id: String(offered._id) },
      dedupeKey: `vendor.new_order:${offered._id}:${next.vendor.user}:${offered.offers.length}`,
    }
  )
  emitToOps('ops:order', orderOut(offered, 'admin'))
  clearTimer(orderId)
  timers.set(
    String(orderId),
    setTimeout(
      () => endOffer(orderId, next.vendor.user, 'timeout').catch(console.error),
      minutes * 60000 + 500
    )
  )
}

/** Offer closed without acceptance — pass it on. */
export async function endOffer(orderId, vendorId, response, reason = '') {
  const o = await MedicineOrder.findOneAndUpdate(
    { _id: orderId, status: 'new', 'offer.vendor': vendorId },
    {
      status: 'searching',
      $unset: { offer: 1 },
      $set: {
        'offers.$[o].response': response,
        'offers.$[o].reason': reason,
        'offers.$[o].at': new Date(),
      },
    },
    {
      arrayFilters: [{ 'o.vendor': vendorId, 'o.response': { $exists: false } }],
      returnDocument: 'after',
    }
  )
  if (!o) return false
  clearTimer(orderId)
  if (response === 'timeout')
    emitToUser(String(vendorId), 'vendor:order:gone', { id: String(orderId) })
  await routeNext(orderId)
  return true
}

/* -------------------------------------------------------------- vendor actions */

async function vendorOrder(vendorId, orderId, statuses) {
  const o = await MedicineOrder.findOne({
    _id: orderId,
    $or: [{ vendor: vendorId }, { 'offer.vendor': vendorId }],
  })
  if (!o) throw new ApiError(404, 'Order not found')
  if (statuses && !statuses.includes(o.status))
    throw new ApiError(409, 'This order has moved on — refresh', { code: 'STALE' })
  return o
}

/**
 * Applies a pharmacy's changes to the items: mark missing (with an optional
 * substitute suggestion), lower the price or quantity, or add a catalogue
 * medicine (e.g. read off a prescription) at the pharmacy's own price.
 */
async function applyEdits(o, edits = [], vendorId) {
  let changed = false
  const items = o.items.map((it) => {
    const e = edits?.find((x) => x.medicine === it.medicine)
    if (!e) return it.toObject()
    const price =
      e.price != null ? Math.min(Number(e.price), it.mrp ?? Infinity) : it.price
    const qty = e.qty != null ? Number(e.qty) : it.qty
    if (
      Boolean(e.unavailable) !== it.unavailable ||
      price !== it.price ||
      qty !== it.qty ||
      (e.substitute || '') !== (it.substitute || '')
    )
      changed = true
    return {
      ...it.toObject(),
      price,
      qty,
      unavailable: Boolean(e.unavailable),
      substitute: e.substitute || '',
    }
  })
  const added = (edits || []).filter(
    (e) => !e.unavailable && !o.items.some((it) => it.medicine === e.medicine)
  )
  if (added.length) {
    const [meds, mine] = await Promise.all([
      Medicine.find({ code: { $in: added.map((e) => e.medicine) }, active: true }).lean(),
      VendorItem.find({
        vendor: vendorId,
        medicine: { $in: added.map((e) => e.medicine) },
      }).lean(),
    ])
    for (const e of added) {
      const m = meds.find((x) => x.code === e.medicine)
      if (!m)
        throw ApiError.validation('Please correct the highlighted fields.', {
          items: `${e.medicine} isn’t in the catalogue`,
        })
      const own = mine.find((v) => v.medicine === m.code)?.price ?? m.price
      items.push({
        medicine: m.code,
        name: m.name,
        pack: m.pack,
        rx: m.rx,
        qty: Number(e.qty) || 1,
        mrp: m.mrp,
        price: Math.min(e.price ?? own, m.mrp),
        unavailable: false,
        substitute: '',
      })
      changed = true
    }
  }
  if (items.every((i) => i.unavailable))
    throw ApiError.validation('Please correct the highlighted fields.', {
      items: 'If nothing is available, reject the order instead',
    })
  return { items, changed }
}

/**
 * While packing the pharmacy finds something missing: send the changed order
 * back to the customer to approve (they approve → packing again).
 */
export async function requoteOrder(vendorId, orderId, { items: edits } = {}) {
  const o = await vendorOrder(vendorId, orderId, ['packing'])
  const { items, changed } = await applyEdits(o, edits, vendorId)
  if (!changed) return o
  const updated = await MedicineOrder.findOneAndUpdate(
    { _id: orderId, vendor: vendorId, status: 'packing' },
    {
      status: 'quote_sent',
      items,
      totals: computeTotals(items, await termsOf(o)),
      quoteSentAt: new Date(),
      $push: {
        timeline: { status: 'quote_sent', by: 'vendor', note: 'changed while packing' },
      },
    },
    { returnDocument: 'after' }
  )
  if (!updated)
    throw new ApiError(409, 'This order has moved on — refresh', { code: 'STALE' })
  await notify(updated)
  return updated
}

/**
 * Pharmacy accepts. If it changes anything (missing items, lower prices) or the
 * order needs a prescription check, this becomes a quote the customer approves;
 * otherwise packing starts.
 */
export async function acceptOrder(vendorId, orderId, { items: edits } = {}) {
  const o = await vendorOrder(vendorId, orderId, ['new'])
  if (!o.offer?.expiresAt || o.offer.expiresAt < new Date())
    throw new ApiError(409, 'This order is no longer available.', { code: 'OFFER_GONE' })
  const partner = await Partner.findOne({ user: vendorId, role: 'vendor' }).lean()
  const user = await VendorAccount.findById(vendorId).select('phone').lean()

  const { items, changed } = await applyEdits(o, edits, vendorId)
  const quote = changed || o.needsPrescription
  const totals = computeTotals(items, await termsOf(o))

  const updated = await MedicineOrder.findOneAndUpdate(
    {
      _id: orderId,
      status: 'new',
      'offer.vendor': vendorId,
      'offer.expiresAt': { $gt: new Date() },
    },
    {
      status: quote ? 'quote_sent' : 'packing',
      vendor: vendorId,
      vendorSnapshot: {
        name: partner?.displayName,
        area: partner?.area,
        phone: user?.phone,
      },
      items,
      totals,
      quoteSentAt: quote ? new Date() : undefined,
      $unset: { offer: 1 },
      $set: { 'offers.$[o].response': 'accepted', 'offers.$[o].at': new Date() },
      $push: { timeline: { status: quote ? 'quote_sent' : 'packing', by: 'vendor' } },
    },
    {
      arrayFilters: [{ 'o.vendor': vendorId, 'o.response': { $exists: false } }],
      returnDocument: 'after',
    }
  )
  if (!updated)
    throw new ApiError(409, 'This order is no longer available.', { code: 'OFFER_GONE' })
  clearTimer(orderId)
  await notify(updated)
  return updated
}

export async function rejectOrder(vendorId, orderId, reason) {
  const ok = await endOffer(orderId, vendorId, 'rejected', reason)
  if (!ok)
    throw new ApiError(409, 'This order is no longer available.', { code: 'OFFER_GONE' })
}

export async function markReady(vendorId, orderId) {
  const o = await MedicineOrder.findOneAndUpdate(
    { _id: orderId, vendor: vendorId, status: 'packing' },
    {
      status: 'ready',
      readyAt: new Date(),
      $push: { timeline: { status: 'ready', by: 'vendor' } },
    },
    { returnDocument: 'after' }
  )
  if (!o)
    throw new ApiError(409, 'Only orders being packed can be marked ready', {
      code: 'STALE',
    })
  await notify(o)
  // Look for a Lifeline rider. If none is free the delivery becomes `no_rider`
  // and this order stays `ready`, so the pharmacy can still deliver it itself.
  import('./deliveryDispatch.service.js')
    .then(({ startDelivery }) => startDelivery(o))
    .catch((err) => console.error('[delivery]', err.message))
  return o
}

/**
 * Moves an order to `delivered` and does the bookkeeping once, whoever
 * delivered it: the pharmacy's earning and commission, the stock reduction and
 * the cash record. The only place an order becomes `delivered`.
 *
 * `byRider`: a Lifeline rider delivered it, so the delivery fee is theirs and
 * the pharmacy's share is the medicines less commission. The pharmacy's own
 * rider keeps the fee, as it did before delivery riders existed.
 */
export async function settleOrder(
  current,
  { cashCollected, collectedBy, collectedByRole, byRider = false } = {}
) {
  const vendorId = current.vendor
  const alreadyPaid = current.payment?.status === 'paid'
  const cash =
    current.paymentMethod === 'cod' && !alreadyPaid ? cashCollected !== false : false
  const percent = await commissionPercent('medicine', vendorId)
  const { commission } = split(current.totals.items, percent)
  const o = await MedicineOrder.findOneAndUpdate(
    { _id: current._id, vendor: vendorId, status: { $in: ['ready', 'picked_up'] } },
    {
      status: 'delivered',
      deliveredAt: new Date(),
      cashCollected: cash,
      'totals.commission': commission,
      'totals.commissionPercent': percent,
      'totals.vendorShare':
        (byRider ? current.totals.items : current.totals.total) - commission,
      payment: alreadyPaid ? current.payment : { status: 'due' },
      $push: { timeline: { status: 'delivered', by: byRider ? 'rider' : 'vendor' } },
    },
    { returnDocument: 'after' }
  )
  if (!o) throw new ApiError(409, 'This order has moved on — refresh', { code: 'STALE' })
  // Commission is on the medicines only.
  await recordJobEarning({
    user: vendorId,
    role: 'vendor',
    service: 'medicine',
    bookingId: o._id,
    bookingCode: o.code,
    gross: byRider ? o.totals.items : o.totals.total,
    percent,
    commission,
    // Cash sits with whoever took it at the door: the rider, when a rider delivered.
    cashCollected: cash && !byRider,
  })
  for (const it of o.items.filter((i) => !i.unavailable)) {
    await VendorItem.updateOne(
      { vendor: vendorId, medicine: it.medicine },
      [{ $set: { stock: { $max: [0, { $subtract: ['$stock', it.qty] }] } } }],
      { updatePipeline: true }
    )
  }
  // Delivered by the pharmacy's own rider: call off any Lifeline rider search still running.
  if (!byRider) {
    const { cancelDeliveryFor } = await import('./deliveryDispatch.service.js')
    await cancelDeliveryFor(o._id, { by: 'vendor', note: 'delivered by the pharmacy' })
  }
  // The pharmacy is told its order arrived; today it hears nothing.
  push(
    'vendor.order_delivered',
    vendorId,
    { code: o.code },
    {
      ref: { type: 'medicine', id: String(o._id) },
      dedupeKey: `vendor.order_delivered:${o._id}`,
    }
  ).catch(() => {})
  if (cash) {
    await recordCashPayment({
      customerId: o.customer,
      service: 'medicine',
      bookingId: o._id,
      bookingCode: o.code,
      amount: o.totals.total,
      collectedBy: collectedBy ?? vendorId,
      collectedByRole: collectedByRole ?? 'vendor',
    })
    return MedicineOrder.findById(o._id).then(async (x) => (await notify(x), x))
  }
  await notify(o)
  return o
}

/** Delivered by the pharmacy's own rider. Refused once a Lifeline rider holds the order. */
export async function markDelivered(vendorId, orderId, { cashCollected, otp } = {}) {
  const current = await vendorOrder(vendorId, orderId, ['ready'])
  const { default: MedicineDelivery } =
    await import('../models/bookings/MedicineDelivery.js')
  const held =
    current.delivery &&
    (await MedicineDelivery.exists({
      _id: current.delivery,
      status: { $in: ['assigned', 'picked_up', 'delivered'] },
    }))
  if (held) {
    throw new ApiError(409, 'A Lifeline rider is delivering this order.', {
      code: 'RIDER_ASSIGNED',
    })
  }
  if (current.deliveryOtp && String(otp || '') !== current.deliveryOtp) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      otp: 'That code doesn’t match. Ask the customer for the code in their app.',
    })
  }
  return settleOrder(current, {
    cashCollected,
    collectedBy: vendorId,
    collectedByRole: 'vendor',
    byRider: false,
  })
}

/* -------------------------------------------------------------- customer actions */

export async function respondToQuote(customerId, orderId, accept) {
  const o = await MedicineOrder.findOneAndUpdate(
    { _id: orderId, customer: customerId, status: 'quote_sent' },
    accept
      ? {
          status: 'packing',
          $push: {
            timeline: { status: 'packing', by: 'customer', note: 'quote approved' },
          },
        }
      : {
          status: 'cancelled',
          cancelledBy: 'customer',
          cancelReason: 'Quote declined',
          $push: {
            timeline: { status: 'cancelled', by: 'customer', note: 'quote declined' },
          },
        },
    { returnDocument: 'after' }
  )
  if (!o)
    throw new ApiError(409, 'There is no quote waiting on this order', {
      code: 'NO_QUOTE',
    })
  await notify(o)
  return o
}

/** Customer: before packing. Admin: any active order. */
export async function cancelOrder(orderId, { by, reason = '', customerId }) {
  const allowed =
    by === 'customer'
      ? ['searching', 'new', 'quote_sent', 'no_vendor']
      : [...MEDICINE_ACTIVE, 'no_vendor']
  const filter = { _id: orderId, status: { $in: allowed } }
  if (customerId) filter.customer = customerId
  const before = await MedicineOrder.findOne(filter).select('offer vendor status').lean()
  if (!before) {
    if (
      !(await MedicineOrder.exists(
        customerId ? { _id: orderId, customer: customerId } : { _id: orderId }
      ))
    )
      throw new ApiError(404, 'Order not found')
    throw new ApiError(
      409,
      by === 'customer'
        ? 'The pharmacy is already packing this order — call support to change it.'
        : 'This order is already closed',
      { code: 'NOT_CANCELLABLE' }
    )
  }
  const o = await MedicineOrder.findOneAndUpdate(
    { _id: orderId, status: before.status },
    {
      status: 'cancelled',
      cancelledBy: by,
      cancelReason: reason,
      $unset: { offer: 1 },
      $push: { timeline: { status: 'cancelled', by, note: reason } },
    },
    { returnDocument: 'after' }
  )
  if (!o)
    throw new ApiError(409, 'The order changed — refresh and try again', {
      code: 'STALE',
    })
  clearTimer(orderId)
  // A rider looking for, or carrying, this order is stood down.
  const { cancelDeliveryFor } = await import('./deliveryDispatch.service.js')
  await cancelDeliveryFor(orderId, { by, note: reason || 'order cancelled' })
  const vendor = before.vendor || before.offer?.vendor
  if (vendor)
    emitToUser(String(vendor), 'vendor:order:gone', { id: String(orderId), reason })
  await notify(o)
  return o
}

/** Customer or admin: try again after no_vendor. */
export async function retryOrder(orderId, filter = {}) {
  const o = await MedicineOrder.findOneAndUpdate(
    { _id: orderId, status: 'no_vendor', ...filter },
    {
      status: 'searching',
      offers: [],
      noVendorReason: '',
      $push: {
        timeline: {
          status: 'searching',
          by: filter.customer ? 'customer' : 'admin',
          note: 'retry',
        },
      },
    },
    { returnDocument: 'after' }
  )
  if (!o)
    throw new ApiError(409, 'This order can’t be retried', { code: 'NOT_RETRYABLE' })
  await routeNext(o._id)
  return MedicineOrder.findById(o._id)
}

/** A pharmacy opened: give waiting orders another chance. */
export async function offerWaitingOrders() {
  const waiting = await MedicineOrder.find({ status: 'searching' }).select('_id').lean()
  for (const o of waiting) await routeNext(o._id)
}

export async function recoverMedicine() {
  const live = await MedicineOrder.find({ status: { $in: ['searching', 'new'] } }).lean()
  for (const o of live) {
    if (o.status === 'new' && o.offer?.expiresAt > new Date()) {
      timers.set(
        String(o._id),
        setTimeout(
          () => endOffer(o._id, o.offer.vendor, 'timeout').catch(console.error),
          o.offer.expiresAt - Date.now() + 500
        )
      )
    } else if (o.status === 'new') await endOffer(o._id, o.offer.vendor, 'timeout')
    else await routeNext(o._id)
  }
  if (live.length) console.log(`[medicine] recovered ${live.length} order(s)`)
}
