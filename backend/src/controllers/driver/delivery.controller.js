import MedicineDelivery from '../../models/bookings/MedicineDelivery.js'
import DeliveryRiderPresence from '../../models/partners/DeliveryRiderPresence.js'
import {
  acceptDelivery,
  endRiderOffer,
  markPickedUp,
  riderDelivered,
  setRiderOnline,
  updateRiderLocation,
} from '../../services/deliveryDispatch.service.js'
import { deliveryOut } from '../../services/delivery.view.js'
import { ApiError } from '../../utils/ApiError.js'

/** Driver app, medicine delivery rider. Mounted at /api/v1/delivery. */

const presenceOut = (p) => ({
  online: Boolean(p?.online),
  onlineSince: p?.onlineSince ?? null,
  location: p?.location ?? null,
  locationAt: p?.locationAt ?? null,
})

/** GET /api/v1/delivery/state — online status, any offer on screen, and the delivery in hand. */
export async function state(req, res) {
  const presence = await DeliveryRiderPresence.findOne({ user: req.user._id }).lean()
  let offer = null
  let job = null

  const live = await MedicineDelivery.findOne({
    $or: [
      {
        'offer.rider': req.user._id,
        status: 'offered',
        'offer.expiresAt': { $gt: new Date() },
      },
      { rider: req.user._id, status: { $in: ['assigned', 'picked_up'] } },
    ],
  }).populate('order', 'code')
  if (live?.status === 'offered') {
    offer = {
      ...deliveryOut(live, 'rider'),
      offer: {
        expiresAt: live.offer.expiresAt,
        seconds: Math.max(0, Math.round((live.offer.expiresAt - Date.now()) / 1000)),
      },
    }
  } else if (live) {
    job = deliveryOut(live, 'rider')
  } else if (presence?.busyWith && Date.now() - new Date(presence.updatedAt || 0) > 3000) {
    // (A lock newer than that is an offer being written right now; leave it.)
    // Recover from an orphaned lock so the rider can be offered work again.
    await DeliveryRiderPresence.updateOne(
      { _id: presence._id, busyWith: presence.busyWith },
      { busyWith: null }
    )
  }

  res.json({ success: true, data: { presence: presenceOut(presence), offer, job } })
}

/** POST /api/v1/delivery/status  { online } */
export async function status(req, res) {
  const presence = await setRiderOnline(req.user, req.body.online)
  res.json({ success: true, data: { presence: presenceOut(presence) } })
}

/** POST /api/v1/delivery/location  { lat, lng, heading?, accuracy? } */
export async function location(req, res) {
  const presence = await updateRiderLocation(req.user._id, req.body)
  if (!presence)
    throw new ApiError(409, 'Go online to share your location', { code: 'OFFLINE' })
  res.json({ success: true })
}

/** POST /api/v1/delivery/offers/:id/accept */
export async function accept(req, res) {
  const d = await acceptDelivery(req.user._id, req.params.id)
  await d.populate('order', 'code')
  res.json({ success: true, data: deliveryOut(d, 'rider') })
}

/** POST /api/v1/delivery/offers/:id/decline  { reason } */
export async function decline(req, res) {
  const done = await endRiderOffer(
    req.params.id,
    req.user._id,
    'declined',
    req.body?.reason
  )
  if (!done)
    throw new ApiError(409, 'This delivery is no longer available.', {
      code: 'OFFER_GONE',
    })
  res.json({ success: true })
}

/** POST /api/v1/delivery/jobs/:id/pickup */
export async function pickup(req, res) {
  const d = await markPickedUp(req.user._id, req.params.id)
  await d.populate('order', 'code')
  res.json({ success: true, data: deliveryOut(d, 'rider') })
}

/** POST /api/v1/delivery/jobs/:id/delivered  { otp, cashCollected? } */
export async function delivered(req, res) {
  const d = await riderDelivered(req.user._id, req.params.id, req.body)
  await d.populate('order', 'code')
  res.json({ success: true, data: deliveryOut(d, 'rider') })
}

/** GET /api/v1/delivery/jobs — the rider's finished deliveries. */
export async function jobs(req, res) {
  const items = await MedicineDelivery.find({ rider: req.user._id, status: 'delivered' })
    .populate('order', 'code')
    .sort({ createdAt: -1 })
    .limit(100)
  res.json({
    success: true,
    data: items.map((d) => deliveryOut(d, 'rider')),
    meta: { completed: items.length },
  })
}
