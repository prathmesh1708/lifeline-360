import AmbulanceBooking from '../../models/bookings/AmbulanceBooking.js'
import DriverPresence from '../../models/partners/DriverPresence.js'
import { acceptOffer, advanceTrip, bookingOut, driverTerms, endOffer, setOnline, setTripHospital, updateLocation } from '../../services/dispatch.service.js'
import { distanceKm, etaMinutes } from '../../services/geo.js'
import { ApiError } from '../../utils/ApiError.js'

const presenceOut = (p) => ({ online: Boolean(p?.online), onlineSince: p?.onlineSince ?? null, location: p?.location ?? null, locationAt: p?.locationAt ?? null })

/** GET /api/v1/driver/state — online status, any offer on screen, and the active trip. */
export async function state(req, res) {
  const presence = await DriverPresence.findOne({ user: req.user._id }).lean()
  let offer = null
  let trip = null
  if (presence?.busyWith) {
    const b = await AmbulanceBooking.findById(presence.busyWith)
    if (b?.status === 'searching' && String(b.offer?.driver) === String(req.user._id)) {
      // Road figures saved when the offer went out; straight line for older offers.
      const mine = [...(b.offers || [])].reverse().find((o) => String(o.driver) === String(req.user._id))
      const km = mine?.distanceKm ?? distanceKm(presence.location, b.pickup?.location)
      const eta = mine?.etaMinutes ?? etaMinutes(km)
      offer = { ...bookingOut(b, 'driver'), offer: { expiresAt: b.offer.expiresAt, seconds: Math.max(0, Math.round((b.offer.expiresAt - Date.now()) / 1000)), distanceToPickupKm: km == null ? null : Math.round(km * 10) / 10, etaMinutes: eta } }
    } else if (b && String(b.driver) === String(req.user._id) && ['accepted', 'arrived', 'on_board', 'reached'].includes(b.status)) {
      trip = bookingOut(b, 'driver')
    } else if (Date.now() - new Date(presence.updatedAt || 0) > 3000) {
      // Recover from any orphaned busyWith lock so the driver can receive offers again.
      // A fresh one is a reservation whose offer is being written right now: dropping it would hide that offer.
      await DriverPresence.updateOne({ _id: presence._id, busyWith: presence.busyWith }, { busyWith: null })
    }
  }
  // An SOS reserves nobody, so it is not on `busyWith`: look for a live broadcast this driver is in.
  if (!offer && !trip && presence?.online) {
    const sos = await AmbulanceBooking.findOne({
      status: 'searching',
      emergency: true,
      'broadcast.expiresAt': { $gt: new Date() },
      'broadcast.drivers': { $elemMatch: { driver: req.user._id, response: { $exists: false } } },
    })
    if (sos) {
      const mine = (sos.broadcast.drivers || []).find((d) => String(d.driver) === String(req.user._id))
      const out = bookingOut(sos, 'driver')
      offer = {
        ...out,
        fare: { ...out.fare, ...(await driverTerms(sos.fare, req.user._id)) },
        offer: {
          expiresAt: sos.broadcast.expiresAt,
          seconds: Math.max(0, Math.round((sos.broadcast.expiresAt - Date.now()) / 1000)),
          sos: true,
          distanceToPickupKm: mine?.distanceKm ?? null,
          etaMinutes: mine?.etaMinutes ?? null,
        },
      }
    }
  }
  res.json({ success: true, data: { presence: presenceOut(presence), offer, trip } })
}

/** POST /api/v1/driver/status  { online } */
export async function status(req, res) {
  const presence = await setOnline(req.user, req.body.online)
  res.json({ success: true, data: { presence: presenceOut(presence) } })
}

/** POST /api/v1/driver/location  { lat, lng, heading?, accuracy? } — sockets can send `driver:location` instead. */
export async function location(req, res) {
  const presence = await updateLocation(req.user._id, req.body)
  if (!presence) throw new ApiError(409, 'Go online to share your location', { code: 'OFFLINE' })
  res.json({ success: true })
}

/** POST /api/v1/driver/offers/:id/accept */
export async function accept(req, res) {
  const b = await acceptOffer(req.user._id, req.params.id)
  res.json({ success: true, data: bookingOut(b, 'driver') })
}

/** POST /api/v1/driver/offers/:id/decline  { reason } */
export async function decline(req, res) {
  const ok = await endOffer(req.params.id, req.user._id, 'declined', req.body.reason)
  if (!ok) throw new ApiError(409, 'This request is no longer available.', { code: 'OFFER_GONE' })
  res.json({ success: true })
}

/**
 * POST /api/v1/driver/trips/:id/hospital  { hospital? | hospitalPlaceId? }
 * An SOS starts with the nearest emergency hospital; the driver sets the real
 * destination once they know what the patient needs.
 */
export async function hospital(req, res) {
  const b = await setTripHospital(req.user._id, req.params.id, req.body)
  res.json({ success: true, data: bookingOut(b, 'driver') })
}

/** POST /api/v1/driver/trips/:id/advance  { paymentCollected? } — next stage. */
export async function advance(req, res) {
  const b = await advanceTrip(req.user._id, req.params.id, req.body)
  res.json({ success: true, data: bookingOut(b, 'driver') })
}

/** GET /api/v1/driver/trips — the driver's finished and cancelled trips. */
export async function trips(req, res) {
  const items = await AmbulanceBooking.find({ driver: req.user._id, status: { $in: ['completed', 'cancelled'] } }).sort({ createdAt: -1 }).limit(100)
  // Profile stats from the database (the list above is capped at 100).
  const [stats] = await AmbulanceBooking.aggregate([
    { $match: { driver: req.user._id, status: 'completed' } },
    { $group: { _id: null, completedTrips: { $sum: 1 }, rating: { $avg: '$rating' } } },
  ])
  res.json({
    success: true,
    data: items.map((b) => bookingOut(b, 'driver')),
    meta: { completedTrips: stats?.completedTrips ?? 0, rating: stats?.rating == null ? null : Math.round(stats.rating * 10) / 10 },
  })
}
