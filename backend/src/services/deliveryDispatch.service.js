import MedicineDelivery, { DELIVERY_ACTIVE } from '../models/bookings/MedicineDelivery.js'
import MedicineOrder from '../models/bookings/MedicineOrder.js'
import DeliveryRiderPresence from '../models/partners/DeliveryRiderPresence.js'
import { Partner } from '../models/partners/index.js'
import { MedicineDeliveryAccount } from '../models/auth/accounts.js'
import { getSetting } from './settings.service.js'
import { distanceKm, etaMinutes, isPoint } from './geo.js'
import { emitToDelivery, emitToOps, emitToUser } from '../sockets/index.js'
import { notify as push } from './notify.service.js'
import { TRACKED, TRACK_FIELDS, trackMove } from './deliveryTrack.service.js'
import { approvedRiderPhoto } from './partner.service.js'
import { ApiError } from '../utils/ApiError.js'

/**
 * Medicine delivery dispatch (Phase 16).
 *
 * When a pharmacy marks an order `ready`, a MedicineDelivery is created and
 * offered to ONE rider at a time — the nearest online, approved, free rider
 * within `ops.deliveryRadiusKm` of the pharmacy — for
 * `ops.deliveryOfferSeconds`. Decline or timeout moves on to the next rider.
 * If nobody is left the delivery becomes `no_rider` and the order stays
 * `ready`, so the pharmacy can still deliver it itself. Accepting is an
 * atomic update, so two riders can never get the same delivery.
 *
 * Timers live in this process, like ambulance dispatch. On start-up
 * `recoverDelivery()` re-arms or expires anything left mid-offer.
 */

/** A GPS fix older than this doesn't count for "nearest rider". */
const STALE_LOCATION_MS = 3 * 60 * 1000

const timers = new Map()
const clearTimer = (id) => {
  clearTimeout(timers.get(String(id)))
  timers.delete(String(id))
}

/* -------------------------------------------------------------- candidates */

/**
 * Ranks presence rows by distance from `from`. Pure, so it can be tested
 * without a database: filtering rules live here, not in the query.
 */
export function rankRiders(rows, from, radiusKm, excludeRiderIds = []) {
  const skip = new Set(excludeRiderIds.map(String))
  const cutoff = Date.now() - STALE_LOCATION_MS
  return rows
    .filter((r) => r.online && !r.busyWith && !skip.has(String(r.user)))
    .filter(
      (r) =>
        r.locationAt && new Date(r.locationAt).getTime() >= cutoff && isPoint(r.location)
    )
    .map((r) => ({ rider: r.user, presence: r, km: distanceKm(r.location, from) }))
    .filter((r) => r.km != null && r.km <= radiusKm)
    .map((r) => ({ ...r, etaMinutes: etaMinutes(r.km) }))
    .sort((a, b) => a.km - b.km)
}

/** Approved riders with a live presence row, ranked nearest-first from `from`. */
export async function riderCandidates(from, radiusKm, excludeRiderIds = []) {
  const partners = await Partner.find({ role: 'medicine_delivery', status: 'approved' })
    .select('user')
    .lean()
  if (!partners.length) return []
  const rows = await DeliveryRiderPresence.find({
    user: { $in: partners.map((p) => p.user) },
    online: true,
    busyWith: null,
  }).lean()
  return rankRiders(rows, from, radiusKm, excludeRiderIds)
}

/* -------------------------------------------------------------- starting a delivery */

/**
 * A delivery code not already in use (LL-D-12345), tried up to 10 times like
 * order codes. Throws rather than letting the unique index fail the insert,
 * which would silently cost the order its rider search.
 */
export async function newDeliveryCode(
  isTaken = (code) => MedicineDelivery.exists({ code }),
  rand = Math.random
) {
  for (let i = 0; i < 10; i++) {
    const code = `LL-D-${Math.floor(10000 + rand() * 90000)}`
    if (!(await isTaken(code))) return code
  }
  throw new ApiError(500, 'Could not create a delivery code')
}

/** Where the pharmacy is, for ranking riders: its saved shop position, else the drop. */
async function pharmacyPickup(order) {
  const partner = await Partner.findOne({ user: order.vendor, role: 'vendor' })
    .select('displayName area details')
    .lean()
  return {
    name: order.vendorSnapshot?.name || partner?.displayName || 'The pharmacy',
    area: order.vendorSnapshot?.area || partner?.area || '',
    line: partner?.details?.address || '',
    phone: order.vendorSnapshot?.phone || partner?.details?.phone || '',
    location: partner?.details?.location || order.address?.location,
  }
}

/**
 * Creates the delivery for a packed order and starts offering it. Idempotent:
 * an order that already has one is returned as-is (the unique index on
 * `order` is the backstop if two calls race).
 */
export async function startDelivery(order) {
  if (order.delivery) return MedicineDelivery.findById(order.delivery)
  const existing = await MedicineDelivery.findOne({ order: order._id })
  if (existing) return existing
  const pickup = await pharmacyPickup(order)
  const prepaid = order.payment?.status === 'paid' || order.paymentMethod === 'online'
  // The rate riders are shown while the job is on offer; re-read when one accepts.
  const { commissionPercent } = await import('./ledger.service.js')
  const basePercent = await commissionPercent('medicine_delivery', null)
  // Free for the customer is not free for the rider: Lifeline pays the amount set by the admin.
  const charged = order.totals?.deliveryFee ?? 0
  const riderFee = charged || Number(await getSetting('medicine.riderPayWhenFree')) || 0
  const delivery = await MedicineDelivery.create({
    code: await newDeliveryCode(),
    order: order._id,
    customer: order.customer?._id ?? order.customer,
    vendor: order.vendor,
    status: 'searching',
    pickup,
    drop: {
      line: order.address?.line,
      area: order.address?.area,
      city: order.address?.city,
      pincode: order.address?.pincode,
      location: order.address?.location,
    },
    paymentMethod: order.paymentMethod,
    collectAmount: prepaid ? 0 : (order.totals?.total ?? 0),
    deliveryFee: riderFee,
    commissionPercent: basePercent,
    timeline: [{ status: 'searching', by: 'system' }],
  })
  await MedicineOrder.updateOne({ _id: order._id }, { delivery: delivery._id })
  await offerToNextRider(delivery._id)
  return MedicineDelivery.findById(delivery._id)
}

/* -------------------------------------------------------------- offering */

/** Offers the delivery to the nearest rider not yet asked; `no_rider` when none is left. */
export async function offerToNextRider(deliveryId) {
  const d = await MedicineDelivery.findById(deliveryId)
  if (!d || !['searching', 'no_rider'].includes(d.status)) return
  // The pharmacy may have delivered it itself, or it was cancelled: no rider is needed any more.
  if (!(await MedicineOrder.exists({ _id: d.order, status: 'ready' }))) {
    await cancelDeliveryFor(d.order, {
      by: 'system',
      note: 'order no longer waiting for a rider',
    })
    return
  }
  const radiusKm = Number(await getSetting('ops.deliveryRadiusKm')) || 20
  const seconds = Number(await getSetting('ops.deliveryOfferSeconds')) || 45
  const asked = (d.offers || []).map((o) => o.rider)

  // Reserve the nearest free rider so they can't hold two offers at once
  // (the same rule ambulance dispatch follows with DriverPresence.busyWith).
  let next = null
  for (const candidate of await riderCandidates(d.pickup?.location, radiusKm, asked)) {
    const reserved = await DeliveryRiderPresence.findOneAndUpdate(
      { user: candidate.rider, online: true, busyWith: null },
      { busyWith: d._id }
    )
    if (reserved) {
      next = candidate
      break
    }
  }

  if (!next) {
    const none = await MedicineDelivery.findOneAndUpdate(
      { _id: deliveryId, status: { $in: ['searching', 'no_rider'] } },
      {
        status: 'no_rider',
        'times.noRiderAt': new Date(),
        $push: {
          timeline: { status: 'no_rider', by: 'system', note: 'no rider available' },
        },
      },
      { returnDocument: 'after' }
    )
    if (none)
      emitToOps('ops:delivery', {
        id: String(none._id),
        code: none.code,
        status: none.status,
      })
    return
  }

  const expiresAt = new Date(Date.now() + seconds * 1000)
  const offered = await MedicineDelivery.findOneAndUpdate(
    { _id: deliveryId, status: { $in: ['searching', 'no_rider'] } },
    {
      status: 'offered',
      offer: { rider: next.rider, expiresAt },
      'times.offeredAt': new Date(),
      $push: {
        offers: {
          rider: next.rider,
          distanceKm: next.km == null ? undefined : Math.round(next.km * 10) / 10,
          etaMinutes: next.etaMinutes,
          offeredAt: new Date(),
        },
      },
    },
    { returnDocument: 'after' }
  )
  if (!offered) {
    await DeliveryRiderPresence.updateOne(
      { user: next.rider, busyWith: d._id },
      { busyWith: null }
    )
    return
  }

  const { deliveryOut } = await import('./delivery.view.js')
  await offered.populate('order', 'code')
  emitToUser(String(next.rider), 'delivery:offer', {
    ...deliveryOut(offered, 'rider'),
    offer: { expiresAt, seconds },
  })
  push(
    'medicine_delivery.new_job',
    next.rider,
    {
      code: offered.code,
      vendor: offered.pickup?.name || 'the pharmacy',
      km: Math.round((next.km ?? 0) * 10) / 10,
      seconds,
    },
    {
      ref: { type: 'medicine_delivery', id: String(offered._id) },
      dedupeKey: `medicine_delivery.new_job:${offered._id}:${next.rider}:${offered.offers.length}`,
    }
  ).catch(() => {})
  emitToOps('ops:delivery', {
    id: String(offered._id),
    code: offered.code,
    status: offered.status,
  })

  clearTimer(deliveryId)
  timers.set(
    String(deliveryId),
    setTimeout(
      () => endRiderOffer(deliveryId, next.rider, 'timeout').catch(console.error),
      seconds * 1000 + 500
    )
  )
}

/** Offer closed without acceptance — pass it on. */
export async function endRiderOffer(deliveryId, riderId, response, reason = '') {
  const d = await MedicineDelivery.findOneAndUpdate(
    { _id: deliveryId, status: 'offered', 'offer.rider': riderId },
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
      returnDocument: 'after',
      arrayFilters: [{ 'o.rider': riderId, 'o.response': { $exists: false } }],
    }
  )
  if (!d) return false
  // Only now that this rider is known to hold the offer: a stranger's decline
  // must not stop the real holder's countdown.
  clearTimer(deliveryId)
  await DeliveryRiderPresence.updateOne(
    { user: riderId, busyWith: d._id },
    { busyWith: null }
  )
  if (response === 'timeout')
    emitToUser(String(riderId), 'delivery:expired', { id: String(d._id) })
  await offerToNextRider(deliveryId)
  offerWaitingSoon()
  return true
}

/**
 * The order no longer needs a Lifeline rider — the pharmacy delivered it
 * itself, or it was cancelled. Calls off the search or the job, frees whoever
 * was holding it, and tells them.
 */
export async function cancelDeliveryFor(orderId, { by = 'system', note = '' } = {}) {
  const d = await MedicineDelivery.findOne({
    order: orderId,
    status: { $in: [...DELIVERY_ACTIVE, 'no_rider'] },
  })
  if (!d) return null
  clearTimer(d._id)
  const holder = d.rider || d.offer?.rider
  const cancelled = await MedicineDelivery.findOneAndUpdate(
    { _id: d._id, status: d.status },
    {
      status: 'cancelled',
      $unset: { offer: 1 },
      $push: { timeline: { status: 'cancelled', by, note } },
    },
    { returnDocument: 'after' }
  )
  if (!cancelled) return null
  if (holder) {
    await DeliveryRiderPresence.updateOne(
      { user: holder, busyWith: d._id },
      { busyWith: null }
    )
    emitToUser(String(holder), 'delivery:cancelled', {
      id: String(d._id),
      code: d.code,
      reason: note,
    })
    offerWaitingSoon()
  }
  emitToOps('ops:delivery', {
    id: String(cancelled._id),
    code: cancelled.code,
    status: cancelled.status,
  })
  return cancelled
}

/* -------------------------------------------------------------- rider actions */

/** Accepting is atomic, so only one rider can ever win a delivery. */
export async function acceptDelivery(riderId, deliveryId) {
  const rider = await MedicineDeliveryAccount.findById(riderId).select('name').lean()
  const partner = await Partner.findOne({ user: riderId, role: 'medicine_delivery' })
    .select('displayName details status')
    .lean()
  if (!partner || partner.status !== 'approved')
    throw new ApiError(
      403,
      'Your account must be approved before you can take deliveries',
      { code: 'NOT_APPROVED' }
    )

  const photo = await approvedRiderPhoto(partner._id)

  // This rider's own rate, in case an admin gave them one.
  const { commissionPercent } = await import('./ledger.service.js')
  const riderPercent = await commissionPercent('medicine_delivery', riderId)

  const d = await MedicineDelivery.findOneAndUpdate(
    {
      _id: deliveryId,
      status: 'offered',
      'offer.rider': riderId,
      'offer.expiresAt': { $gt: new Date() },
    },
    {
      status: 'assigned',
      commissionPercent: riderPercent,
      rider: riderId,
      riderSnapshot: {
        name: partner.displayName || rider?.name || 'Your rider',
        vehicle: partner.details?.vehicle?.kind || '',
        plate: partner.details?.vehicle?.plate || '',
        ...(photo ? { photo } : {}),
      },
      'times.assignedAt': new Date(),
      $unset: { offer: 1 },
      $set: { 'offers.$[o].response': 'accepted', 'offers.$[o].at': new Date() },
      $push: { timeline: { status: 'assigned', by: 'rider' } },
    },
    {
      returnDocument: 'after',
      arrayFilters: [{ 'o.rider': riderId, 'o.response': { $exists: false } }],
    }
  )
  if (!d)
    throw new ApiError(409, 'This delivery is no longer available.', {
      code: 'OFFER_GONE',
    })
  // As in ambulance dispatch: the countdown stops only once this rider has won it.
  clearTimer(deliveryId)
  await DeliveryRiderPresence.updateOne({ user: riderId }, { busyWith: d._id })
  await notifyCustomer(d)
  emitToOps('ops:delivery', { id: String(d._id), code: d.code, status: d.status })
  return d
}

/** The rider has the medicines: the order follows into `picked_up`. */
export async function markPickedUp(riderId, deliveryId) {
  const d = await MedicineDelivery.findOneAndUpdate(
    { _id: deliveryId, rider: riderId, status: 'assigned' },
    {
      status: 'picked_up',
      'times.pickedUpAt': new Date(),
      $push: { timeline: { status: 'picked_up', by: 'rider' } },
    },
    { returnDocument: 'after' }
  )
  if (!d)
    throw new ApiError(409, 'This delivery has moved on — refresh', { code: 'STALE' })
  const order = await MedicineOrder.findOneAndUpdate(
    { _id: d.order, status: 'ready' },
    { status: 'picked_up', $push: { timeline: { status: 'picked_up', by: 'rider' } } },
    { returnDocument: 'after' }
  )
  if (order) {
    const { notifyOrder } = await import('./medicine.service.js')
    await notifyOrder(order, { rider: d.riderSnapshot?.name })
  }
  emitToOps('ops:delivery', { id: String(d._id), code: d.code, status: d.status })
  return d
}

/**
 * Handed over against the customer's code. Settles the order once (through
 * medicine.service's settleOrder) and records the rider's own earning: the
 * delivery fee, with no commission on it.
 */
export async function riderDelivered(riderId, deliveryId, { otp, cashCollected } = {}) {
  const d = await MedicineDelivery.findOne({
    _id: deliveryId,
    rider: riderId,
    status: 'picked_up',
  })
  if (!d)
    throw new ApiError(409, 'This delivery has moved on — refresh', { code: 'STALE' })
  const order = await MedicineOrder.findById(d.order)
  if (!order) throw new ApiError(404, 'Order not found')
  if (order.deliveryOtp && String(otp || '') !== order.deliveryOtp) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      otp: 'That code doesn’t match. Ask the customer for the code in their app.',
    })
  }

  const { recordJobEarning, split } = await import('./ledger.service.js')
  const { settleOrder } = await import('./medicine.service.js')
  const settled = await settleOrder(order, {
    cashCollected,
    collectedBy: riderId,
    collectedByRole: 'medicine_delivery',
    byRider: true,
  })

  const done = await MedicineDelivery.findOneAndUpdate(
    { _id: deliveryId, rider: riderId, status: 'picked_up' },
    {
      status: 'delivered',
      cashCollected: Boolean(settled.cashCollected),
      'times.deliveredAt': new Date(),
      $push: { timeline: { status: 'delivered', by: 'rider' } },
    },
    { returnDocument: 'after' }
  )
  // The rider earns the delivery fee, less whatever cut Admin → Pricing &
  // commission sets for `medicine_delivery` (0% by default, so the rider keeps
  // it all until an admin says otherwise). Booked against the DELIVERY, not the
  // order: the ledger allows one earning per booking id, and the pharmacy's
  // earning already used the order's.
  const fee = done.deliveryFee ?? 0
  // The rate stored when this rider took the job, so an admin changing it
  // mid-delivery never changes what the rider was promised.
  const percent = done.commissionPercent ?? 0
  const { commission } = split(fee, percent)
  await recordJobEarning({
    user: riderId,
    role: 'medicine_delivery',
    service: 'medicine',
    bookingId: done._id,
    bookingCode: settled.code,
    gross: fee,
    percent,
    commission,
    // The rider holds the whole order total in cash, not just their fee.
    cashCollected: Boolean(settled.cashCollected),
    cashAmount: settled.totals?.total ?? 0,
  })
  await DeliveryRiderPresence.updateOne({ user: riderId }, { busyWith: null })
  offerWaitingSoon()
  await notifyCustomer(done)
  emitToOps('ops:delivery', {
    id: String(done._id),
    code: done.code,
    status: done.status,
  })
  return done
}

/* -------------------------------------------------------------- presence */

export async function setRiderOnline(user, online) {
  const partner = await Partner.findOne({
    user: user._id,
    role: 'medicine_delivery',
  }).lean()
  if (!partner || partner.status !== 'approved')
    throw new ApiError(403, 'Your account must be approved before you can go online', {
      code: 'NOT_APPROVED',
    })
  const presence = await DeliveryRiderPresence.findOneAndUpdate(
    { user: user._id },
    { $setOnInsert: { user: user._id, partner: partner._id } },
    { upsert: true, returnDocument: 'after' }
  )
  if (!online && presence.busyWith) {
    const d = await MedicineDelivery.findById(presence.busyWith)
      .select('status rider')
      .lean()
    if (d && d.status === 'picked_up' && String(d.rider) === String(user._id)) {
      throw new ApiError(409, 'Finish your current delivery before going offline', {
        code: 'ON_DELIVERY',
      })
    }
  }
  presence.online = online
  presence.onlineSince = online ? (presence.onlineSince ?? new Date()) : null
  await presence.save()
  emitToOps('ops:rider', {
    user: String(user._id),
    name: partner.displayName,
    online,
    location: presence.location,
    busyWith: presence.busyWith,
  })
  if (online) offerWaitingSoon()
  else setImmediate(() => releaseRider(user._id).catch(console.error))
  return presence
}

/** GPS update (REST or socket). Forwards to the delivery's watchers while carrying one. */
export async function updateRiderLocation(riderId, loc) {
  const point = { lat: Number(loc?.lat), lng: Number(loc?.lng) }
  if (!isPoint(point)) throw new ApiError(422, 'Invalid location')
  const presence = await DeliveryRiderPresence.findOneAndUpdate(
    { user: riderId, online: true },
    {
      location: { ...point, heading: loc.heading, accuracy: loc.accuracy },
      locationAt: new Date(),
    },
    { returnDocument: 'before' }
  )
  if (!presence) return null
  // Riders without a fresh fix are skipped by rankRiders, and the app goes
  // online before its first fix arrives. So the fix that makes a rider
  // rankable again must also re-offer whatever is waiting.
  const lastFix = presence.locationAt ? new Date(presence.locationAt).getTime() : 0
  if (!presence.busyWith && lastFix < Date.now() - STALE_LOCATION_MS)
    offerWaitingSoon()
  // busyWith is also set while an offer is only on screen; the customer sees
  // the rider's position once they have taken the job, not before.
  const carrying =
    presence.busyWith &&
    (await MedicineDelivery.findOne({
      _id: presence.busyWith,
      rider: riderId,
      status: { $in: TRACKED },
    })
      .select(TRACK_FIELDS)
      .lean())
  if (carrying) trackMove(carrying, point, loc.heading)
  return presence
}

/**
 * Frees a rider and returns anything they were holding but had not picked up.
 * A delivery already picked up keeps its rider: the medicines are on their bike.
 */
export async function releaseRider(riderId) {
  const presence = await DeliveryRiderPresence.findOne({ user: riderId })
  if (!presence) return
  const live = await MedicineDelivery.findOne({
    _id: presence.busyWith ?? null,
    status: { $in: DELIVERY_ACTIVE },
  })
  if (live && live.status === 'picked_up') return
  await DeliveryRiderPresence.updateOne({ user: riderId }, { busyWith: null })
  if (!live) return
  if (live.status === 'offered') {
    await endRiderOffer(live._id, riderId, 'withdrawn', 'went offline')
    return
  }
  if (live.status === 'assigned') {
    clearTimer(live._id)
    await MedicineDelivery.updateOne(
      { _id: live._id, status: 'assigned' },
      {
        status: 'searching',
        rider: null,
        $unset: { riderSnapshot: 1, offer: 1 },
        $push: {
          timeline: { status: 'searching', by: 'system', note: 'rider went offline' },
        },
      }
    )
    await offerToNextRider(live._id)
  }
}

/** A rider just became available (online, first GPS fix, or freed from a job or offer). */
const offerWaitingSoon = () =>
  setImmediate(() => offerWaitingDeliveries().catch(console.error))

/**
 * A rider became available: re-offer anything nobody has taken. Each delivery
 * re-ranks every free rider, so the one who just became free is considered.
 */
export async function offerWaitingDeliveries() {
  const waiting = await MedicineDelivery.find({
    status: { $in: ['no_rider', 'searching'] },
    rider: null,
  })
    .select('_id')
    .lean()
  for (const d of waiting) await offerToNextRider(d._id)
}

/* -------------------------------------------------------------- recovery */

export async function recoverDelivery() {
  const live = await MedicineDelivery.find({
    status: { $in: ['searching', 'offered', 'no_rider'] },
  }).lean()
  for (const d of live) {
    if (d.status === 'offered' && d.offer?.expiresAt > new Date()) {
      timers.set(
        String(d._id),
        setTimeout(
          () => endRiderOffer(d._id, d.offer.rider, 'timeout').catch(console.error),
          d.offer.expiresAt - Date.now() + 500
        )
      )
    } else if (d.status === 'offered') {
      await endRiderOffer(d._id, d.offer.rider, 'timeout')
    } else {
      await offerToNextRider(d._id)
    }
  }
  if (live.length) console.log(`[delivery] recovered ${live.length} delivery(ies)`)
}

/* -------------------------------------------------------------- helpers */

async function notifyCustomer(d) {
  const { deliveryOut } = await import('./delivery.view.js')
  emitToUser(String(d.customer), 'delivery:update', deliveryOut(d, 'customer'))
  emitToDelivery(String(d._id), 'delivery:update', deliveryOut(d, 'customer'))
}
