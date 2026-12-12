import AmbulanceBooking from '../../models/bookings/AmbulanceBooking.js'
import { AmbulanceType, Hospital } from '../../models/catalog/index.js'
import { bookingOut, cancelBooking, createBooking, createSosBooking, estimateFare, retryDispatch, setPaymentMethod } from '../../services/dispatch.service.js'
import { isPoint } from '../../services/geo.js'
import { computeRoute, placeDetails } from '../../services/maps.service.js'
import { getSetting } from '../../services/settings.service.js'
import { ApiError } from '../../utils/ApiError.js'

const ensureServiceOn = async () => {
  if ((await getSetting('service.ambulance.enabled')) === false) {
    throw new ApiError(503, 'Ambulance booking is paused right now. In an emergency, call 112.', { code: 'SERVICE_OFF' })
  }
}

/** POST /api/v1/app/ambulance/estimate — every active type with its fare for this trip. */
export async function estimate(req, res) {
  const { hospital: hospitalCode, hospitalPlaceId, pickupLocation } = req.body
  let route = null
  if (hospitalCode && isPoint(pickupLocation)) {
    const h = await Hospital.findOne({ code: hospitalCode, active: true }).select('location').lean()
    route = await computeRoute(pickupLocation, h?.location)
  } else if (hospitalPlaceId && isPoint(pickupLocation)) {
    const p = await placeDetails(hospitalPlaceId)
    route = await computeRoute(pickupLocation, p?.location)
  }
  const km = route ? route.distanceMeters / 1000 : null
  const byRoad = route?.source === 'google'
  const types = await AmbulanceType.find({ active: true }).sort({ sortOrder: 1 }).lean()
  res.json({
    success: true,
    data: {
      distanceKm: km == null ? null : Math.round(km * 10) / 10,
      durationMinutes: route ? Math.max(1, Math.round(route.durationSec / 60)) : null,
      route, // pickup → hospital, for the booking map
      types: types.map((t) => ({ id: t.code, name: t.name, short: t.short, note: t.note, ...estimateFare(t, km, { byRoad }) })),
    },
  })
}

/** POST /api/v1/app/ambulance/bookings */
export async function create(req, res) {
  await ensureServiceOn()
  const booking = await createBooking({ customerId: req.user._id, input: req.body })
  res.status(201).json({ success: true, data: bookingOut(booking, 'customer') })
}

/**
 * POST /api/v1/app/ambulance/sos — the emergency button.
 * One tap, no form: nearest emergency hospital as the destination and every
 * free ambulance nearby alerted at once. Tapping again returns the trip that
 * is already running instead of an error.
 */
export async function sos(req, res) {
  await ensureServiceOn()
  const booking = await createSosBooking({ customerId: req.user._id, ...req.body })
  res.status(201).json({ success: true, data: bookingOut(booking, 'customer') })
}

/** GET /api/v1/app/ambulance/bookings — the customer's own, newest first. */
export async function list(req, res) {
  const items = await AmbulanceBooking.find({ customer: req.user._id }).sort({ createdAt: -1 }).limit(50)
  res.json({ success: true, data: items.map((b) => bookingOut(b, 'customer')) })
}

/** GET /api/v1/app/ambulance/bookings/:id */
export async function getOne(req, res) {
  const b = await AmbulanceBooking.findOne({ _id: req.params.id, customer: req.user._id })
  if (!b) throw new ApiError(404, 'Booking not found')
  res.json({ success: true, data: bookingOut(b, 'customer') })
}

/** PATCH /api/v1/app/ambulance/bookings/:id/payment-method  { paymentMethod: 'online' | 'cash' } */
export async function paymentMethod(req, res) {
  const b = await setPaymentMethod(req.params.id, req.user._id, req.body.paymentMethod)
  res.json({ success: true, data: bookingOut(b, 'customer') })
}

/** POST /api/v1/app/ambulance/bookings/:id/cancel  { reason } */
export async function cancel(req, res) {
  const b = await cancelBooking(req.params.id, { by: 'customer', reason: req.body.reason, customerId: req.user._id })
  res.json({ success: true, data: bookingOut(b, 'customer') })
}

/** POST /api/v1/app/ambulance/bookings/:id/retry — ask drivers again after "no driver". */
export async function retry(req, res) {
  await ensureServiceOn()
  const b = await retryDispatch(req.params.id, req.user._id)
  res.json({ success: true, data: bookingOut(b, 'customer') })
}
