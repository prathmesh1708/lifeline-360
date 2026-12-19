import AmbulanceBooking, { ACTIVE_STATUSES, TRIP_FLOW } from '../models/bookings/AmbulanceBooking.js'
import DriverPresence from '../models/partners/DriverPresence.js'
import { Partner } from '../models/partners/index.js'
import { AmbulanceType, Hospital } from '../models/catalog/index.js'
import { CustomerAccount, DriverAccount } from '../models/auth/accounts.js'
import { getSetting } from './settings.service.js'
import { distanceKm, etaMinutes, isPoint } from './geo.js'
import { computeRoute, decodePolyline, geocode, placeDetails, distanceToPathM, pathLengthM, remainingAlongPathM, reverseGeocode, routeMatrix } from './maps.service.js'
import { emitToBooking, emitToOps, emitToUser } from '../sockets/index.js'
import { bookingEvent, notify as push } from './notify.service.js'
import { ApiError } from '../utils/ApiError.js'
import { commissionPercent, recordJobEarning, split } from './ledger.service.js'
import { recordCashPayment } from './payments.service.js'

/**
 * Ambulance dispatch (Phase 5).
 *
 * A new booking is offered to ONE driver at a time — the nearest online,
 * approved, free driver with the right ambulance type — for
 * `ops.ambulanceRequestSeconds`. Decline or timeout moves on to the next
 * driver; if nobody is left, the booking becomes `no_driver`. Accepting is an
 * atomic update, so two drivers can never get the same trip.
 *
 * Timers live in this process (single server, localhost). On start-up
 * `recoverDispatch()` re-schedules or re-offers anything left mid-offer.
 */

/** A GPS fix older than this doesn't count for "nearest driver". */
const STALE_LOCATION_MS = 3 * 60 * 1000
/** Nearest drivers (straight line) re-ranked by real road ETA each offer round. */
const ROAD_RANK_TOP = 5
/** Re-route when the driver is this far off the live route… */
const OFF_ROUTE_M = 150
/** …or the route is this old (traffic changes)… */
const ROUTE_MAX_AGE_MS = 2 * 60 * 1000
/** …but never more often than this per trip. */
const ROUTE_MIN_GAP_MS = 20 * 1000

const timers = new Map()
const clearTimer = (bookingId) => {
  clearTimeout(timers.get(String(bookingId)))
  timers.delete(String(bookingId))
}

/* ------------------------------------------------------------- shapes */

/**
 * What each side sees. Personal phone numbers are not shared between customer
 * and driver — calls will go through the masked-calling provider once it is
 * configured; admins see them.
 */
export function bookingOut(b, viewer = 'customer') {
  const base = {
    id: b._id,
    code: b.code,
    status: b.status,
    ambulanceType: b.ambulanceType,
    ambulanceTypeName: b.ambulanceTypeName,
    pickup: b.pickup,
    hospital: b.hospital,
    distanceKm: b.distanceKm,
    tripRoute: b.tripRoute?.distanceMeters != null ? b.tripRoute : null,
    liveRoute: b.liveRoute?.leg ? b.liveRoute : null,
    eta: b.eta?.minutes != null ? b.eta : null,
    fare: viewer === 'driver' ? { estimate: b.fare?.estimate, final: b.fare?.final, driverShare: b.fare?.driverShare, commissionPercent: b.fare?.commissionPercent, breakdown: b.fare?.breakdown } : b.fare,
    paymentMethod: b.paymentMethod || 'cash',
    payment: b.payment?.status ? { status: b.payment.status, method: b.payment.method, amount: b.payment.amount } : null,
    emergency: Boolean(b.emergency),
    timeline: b.timeline,
    createdAt: b.createdAt,
    cancelReason: b.cancelReason,
    cancelledBy: b.cancelledBy,
  }
  if (viewer === 'customer') {
    return {
      ...base,
      patient: b.patient,
      driver: b.driver ? { name: b.driverSnapshot?.name, plate: b.driverSnapshot?.plate, vehicleModel: b.driverSnapshot?.vehicleModel } : null,
      driverLocation: b.driverLocation?.lat != null ? b.driverLocation : null,
    }
  }
  if (viewer === 'driver') {
    return { ...base, patient: { name: b.patient?.name, age: b.patient?.age, gender: b.patient?.gender, condition: b.patient?.condition }, paymentCollected: b.paymentCollected }
  }
  return { ...b.toObject?.() ?? b, id: b._id } // admin
}

/** Status change: push notification + live updates. */
const notifyAll = (b) => {
  bookingEvent('ambulance', b)
  emitLive(b)
}

/** Live updates only (route refreshes — no push notification). */
const emitLive = (b) => {
  emitToUser(String(b.customer), 'booking:update', bookingOut(b, 'customer'))
  emitToBooking(String(b._id), 'booking:update', bookingOut(b, 'customer'))
  if (b.driver) emitToUser(String(b.driver), 'trip:update', bookingOut(b, 'driver'))
  emitToOps('ops:booking', bookingOut(b, 'admin'))
}

/* ------------------------------------------------------------ pricing */

/**
 * Fare from the admin's ambulance-type prices (Catalogue → Ambulance types):
 * base + per km, never below the minimum fare nor above the maximum (0 = no
 * maximum). With no base or per-km price the minimum is a flat fare. `byRoad` =
 * km is real road distance; otherwise it is straight line and gets the usual
 * ×1.3 road factor.
 *
 * `breakdown` splits the estimate into base + distance. It is worked out here,
 * from the prices the customer was quoted, so a later price change can't
 * rewrite the bill of a trip already booked.
 */
export function estimateFare(type, km, { byRoad = false } = {}) {
  const min = type.fareMin || 0
  const cap = type.fareMax || 0
  const baseFare = type.baseFare || 0
  const perKm = type.perKm || 0
  let estimate = Math.round(baseFare + perKm * (km ?? 0) * (byRoad ? 1 : 1.3))
  estimate = Math.max(estimate, min)
  if (cap) estimate = Math.min(estimate, cap)
  const base = perKm && km != null ? Math.min(baseFare, estimate) : estimate
  return { estimate, min, max: cap || Math.max(min, estimate), breakdown: { base, distance: estimate - base } }
}

/* ------------------------------------------------------------ creating */

/**
 * The distance a trip is charged for, to 0.1 km: the road route, or the straight
 * line ×1.3 when maps gave no route. Shown on the bill as it is, so
 * base + km × rate adds up for the customer.
 */
export function billedKm(route) {
  if (!route) return null
  const km = (route.distanceMeters / 1000) * (route.source === 'google' ? 1 : 1.3)
  return Math.round(km * 10) / 10
}

async function newCode() {
  for (let i = 0; i < 10; i++) {
    const code = `LL-A-${Math.floor(10000 + Math.random() * 90000)}`
    if (!(await AmbulanceBooking.exists({ code }))) return code
  }
  throw new ApiError(500, 'Could not create a booking code')
}

/** Shared by the customer app and admin "book on behalf". */
export async function createBooking({ customerId, input, source = 'app' }) {
  const type = await AmbulanceType.findOne({ code: input.ambulanceType, active: true }).lean()
  if (!type) throw ApiError.validation('Please correct the highlighted fields.', { ambulanceType: 'Choose an ambulance type' })

  let hospital = { name: input.hospitalName || '' }
  if (input.hospital) {
    const h = await Hospital.findOne({ code: input.hospital, active: true }).lean()
    if (!h) throw ApiError.validation('Please correct the highlighted fields.', { hospital: 'Choose a hospital from the list' })
    hospital = { code: h.code, name: h.name, address: [h.area, h.city].filter(Boolean).join(', '), location: isPoint(h.location) ? h.location : undefined }
  } else if (input.hospitalPlaceId) {
    // Not in our list: a hospital the user found through the map search. Its name and position come from Google, not the app.
    const p = await placeDetails(input.hospitalPlaceId)
    if (!p) throw ApiError.validation('Please correct the highlighted fields.', { hospital: 'Could not find that hospital. Search again or pick one from the list.' })
    hospital = { name: p.name || p.formattedAddress, address: String(p.formattedAddress || '').replace(/, India$/, ''), location: p.location }
  }
  // No GPS fix (denied, or booked before it arrived): place the typed/saved address on the map instead.
  const pickupLocation = isPoint(input.pickup.location) ? input.pickup.location : (await geocode(input.pickup.address))?.location

  const active = await AmbulanceBooking.exists({ customer: customerId, status: { $in: ACTIVE_STATUSES } })
  if (active && source === 'app') throw new ApiError(409, 'You already have an ambulance on the way. Open it from Bookings.', { code: 'ACTIVE_BOOKING' })

  // Road route pickup → hospital (cached from the estimate a moment ago; straight line if maps are off).
  const tripRoute = await computeRoute(pickupLocation, hospital.location)
  const km = billedKm(tripRoute)
  const fare = estimateFare(type, km, { byRoad: true })
  // Shown to drivers on the offer; recalculated with their own rule when the trip completes.
  const percent = await commissionPercent('ambulance', null)
  const booking = await AmbulanceBooking.create({
    code: await newCode(),
    customer: customerId,
    ambulanceType: type.code,
    ambulanceTypeName: type.name,
    patient: input.patient || {},
    pickup: { address: input.pickup.address, landmark: input.pickup.landmark || '', location: pickupLocation },
    hospital,
    distanceKm: km ?? undefined,
    tripRoute: tripRoute || undefined,
    fare: { ...fare, commissionPercent: percent, driverShare: split(fare.estimate, percent).share },
    paymentMethod: input.paymentMethod === 'online' ? 'online' : 'cash',
    source,
    timeline: [{ status: 'searching', by: source }],
  })
  emitToOps('ops:booking', bookingOut(booking, 'admin'))
  dispatchNext(booking._id).catch((err) => console.error('[dispatch] start failed', err))
  return booking
}

/* ----------------------------------------------------------------- SOS */

/**
 * The emergency button in the User app. No form: we take the caller's position,
 * send the nearest hospital with an emergency department as the destination
 * (the driver or an admin can change it on the way) and alert every free
 * ambulance nearby at once.
 */
export async function createSosBooking({ customerId, location, address, phone }) {
  if ((await getSetting('ops.sosEnabled')) === false) {
    throw new ApiError(503, 'The emergency button is switched off right now. Please call 112.', { code: 'SOS_OFF' })
  }

  // Tapped twice, or tapped with a trip already running: show them the one they have.
  const live = await AmbulanceBooking.findOne({ customer: customerId, status: { $in: ACTIVE_STATUSES } }).sort({ createdAt: -1 })
  if (live) return live

  const type = await sosAmbulanceType()
  if (!type) throw new ApiError(503, 'No ambulance type is set up. Please call 112.', { code: 'NO_TYPE' })

  const pickupLocation = isPoint(location) ? location : (address ? (await geocode(address))?.location : null)
  const customer = await CustomerAccount.findById(customerId).select('name phone bloodGroup').lean()
  const hospital = (await nearestHospital(pickupLocation)) || { name: '' }

  const tripRoute = await computeRoute(pickupLocation, hospital.location)
  const km = billedKm(tripRoute)
  const fare = estimateFare(type, km, { byRoad: true })
  const percent = await commissionPercent('ambulance', null)

  const booking = await AmbulanceBooking.create({
    code: await newCode(),
    customer: customerId,
    emergency: true,
    ambulanceType: type.code,
    ambulanceTypeName: type.name,
    patient: { name: customer?.name || '', phone: phone || customer?.phone || '', condition: 'Emergency — details not given' },
    pickup: { address: address || (await addressFor(pickupLocation)), location: pickupLocation || undefined },
    hospital,
    distanceKm: km ?? undefined,
    tripRoute: tripRoute || undefined,
    fare: { ...fare, commissionPercent: percent, driverShare: split(fare.estimate, percent).share },
    paymentMethod: 'cash',
    source: 'sos',
    timeline: [{ status: 'searching', by: 'sos', note: 'Emergency button' }],
  })

  emitToOps('ops:sos', bookingOut(booking, 'admin'))
  emitToOps('ops:booking', bookingOut(booking, 'admin'))
  push('ambulance.sos_received', customerId, { code: booking.code }, { ref: { type: 'ambulance', id: String(booking._id) } })
  broadcastSos(booking._id).catch((err) => console.error('[sos] broadcast failed', err))
  return booking
}

/**
 * Which ambulance an SOS asks for. The admin's choice wins; otherwise we take a
 * type that drivers are actually out in right now, so the fare and the trip
 * record match the ambulance that turns up. Only if nobody is online do we fall
 * back to the first type in the catalogue.
 */
async function sosAmbulanceType() {
  const code = await getSetting('ops.sosDefaultAmbulanceType')
  if (code) {
    const chosen = await AmbulanceType.findOne({ code, active: true }).lean()
    if (chosen) return chosen
  }
  const online = await DriverPresence.find({ online: true, busyWith: null }).select('ambulanceType').lean()
  const counts = new Map()
  for (const p of online) if (p.ambulanceType) counts.set(p.ambulanceType, (counts.get(p.ambulanceType) || 0) + 1)
  const common = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c)
  for (const c of common) {
    const t = await AmbulanceType.findOne({ code: c, active: true }).lean()
    if (t) return t
  }
  return AmbulanceType.findOne({ active: true }).sort({ sortOrder: 1 }).lean()
}

/** The pickup address for the map and the driver's screen; never blocks the booking. */
async function addressFor(point) {
  if (!isPoint(point)) return 'Location not available — call the customer'
  const place = await reverseGeocode(point).catch(() => null)
  return place?.formattedAddress || `Near ${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`
}

/**
 * Closest hospital that takes emergencies. Straight line is enough here — it is
 * a starting destination, and the driver can change it once the patient is on board.
 */
async function nearestHospital(point) {
  if (!isPoint(point)) return null
  const all = await Hospital.find({ active: true }).select('code name area city location emergency24x7').lean()
  const withPos = all.map((h) => ({ h, km: isPoint(h.location) ? distanceKm(point, h.location) : null })).filter((x) => x.km != null)
  if (!withPos.length) return null
  const emergency = withPos.filter((x) => x.h.emergency24x7)
  const best = (emergency.length ? emergency : withPos).sort((a, b) => a.km - b.km)[0].h
  return { code: best.code, name: best.name, address: [best.area, best.city].filter(Boolean).join(', '), location: best.location }
}

/**
 * Show one SOS to every free driver nearby at once, for `ops.sosBroadcastSeconds`.
 * Nobody is reserved — the first to accept takes it (see `acceptOffer`) — so a
 * driver who misses the alert costs the patient nothing.
 */
export async function broadcastSos(bookingId) {
  const booking = await AmbulanceBooking.findById(bookingId)
  if (!booking || booking.status !== 'searching') return
  const now = new Date()
  // Already running (a driver just came online): add them to the round in progress,
  // never restart the clock — the patient's window must keep counting down.
  const running = booking.broadcast?.expiresAt > now
  const seconds = Number(await getSetting('ops.sosBroadcastSeconds')) || 45
  const radiusKm = Number(await getSetting('ops.sosRadiusKm')) || 25
  // An emergency takes whatever can come: any ambulance type, a wider radius.
  const already = new Set((booking.broadcast?.drivers || []).map((d) => String(d.driver)))
  const found = (await candidates(booking, { radiusKm, anyType: true })).filter((c) => !already.has(String(c.presence.user)))

  if (!found.length) {
    if (running) return
    // Nobody to ask. Record the empty round so the admin board can say so, then close it.
    await AmbulanceBooking.updateOne({ _id: bookingId }, { $set: { broadcast: { startedAt: now, expiresAt: now, drivers: [] } } })
    return endBroadcast(bookingId, 'nobody online')
  }

  const startedAt = running ? booking.broadcast.startedAt : now
  const expiresAt = running ? booking.broadcast.expiresAt : new Date(now.getTime() + seconds * 1000)
  const drivers = found.map(({ presence, km, etaMin }) => ({
    driver: presence.user,
    distanceKm: km == null ? undefined : Math.round(km * 10) / 10,
    etaMinutes: etaMin ?? etaMinutes(km) ?? undefined,
    notifiedAt: now,
  }))
  const updated = await AmbulanceBooking.findOneAndUpdate(
    { _id: bookingId, status: 'searching' },
    running ? { $push: { 'broadcast.drivers': { $each: drivers } } } : { $set: { broadcast: { startedAt, expiresAt, drivers } } },
    { returnDocument: 'after' }
  )
  if (!updated) return

  const trip = bookingOut(updated, 'driver')
  for (const d of drivers) {
    emitToUser(String(d.driver), 'offer:new', {
      ...trip,
      fare: { ...trip.fare, ...(await driverTerms(updated.fare, d.driver)) },
      offer: { expiresAt, seconds, sos: true, distanceToPickupKm: d.distanceKm ?? null, etaMinutes: d.etaMinutes ?? null },
    })
    push(
      'driver.sos_alert',
      d.driver,
      { distance: d.distanceKm == null ? 'nearby' : `${d.distanceKm} km`, seconds },
      { ref: { type: 'ambulance', id: String(bookingId) }, dedupeKey: `driver.sos_alert:${bookingId}:${d.driver}` }
    )
  }
  emitToOps('ops:booking', bookingOut(updated, 'admin'))
  if (!running) {
    clearTimer(bookingId)
    timers.set(String(bookingId), setTimeout(() => endBroadcast(bookingId, 'nobody accepted').catch(console.error), expiresAt - Date.now() + 500))
  }
}

/** Close everyone else's alert once the trip is taken (or the round is over). */
function withdrawBroadcast(drivers = [], bookingId, exceptDriverId) {
  for (const d of drivers) {
    if (String(d.driver) === String(exceptDriverId)) continue
    emitToUser(String(d.driver), 'offer:withdrawn', { id: String(bookingId), reason: exceptDriverId ? 'taken' : 'expired' })
  }
}

/** A driver turns down an SOS they were shown. Everyone declining ends the round early. */
async function declineBroadcast(bookingId, driverId, reason = '') {
  const now = new Date()
  const booking = await AmbulanceBooking.findOneAndUpdate(
    { _id: bookingId, status: 'searching', 'broadcast.expiresAt': { $gt: now }, 'broadcast.drivers.driver': driverId },
    { $set: { 'broadcast.drivers.$[d].response': 'declined', 'broadcast.drivers.$[d].at': now } },
    { arrayFilters: [{ 'd.driver': driverId, 'd.response': { $exists: false } }], returnDocument: 'after' }
  )
  if (!booking) return false
  if ((booking.broadcast.drivers || []).every((d) => d.response)) await endBroadcast(bookingId, 'everyone declined')
  else emitToUser(String(driverId), 'offer:withdrawn', { id: String(bookingId), reason: 'declined' })
  return true
}

/**
 * The SOS round is over and nobody took it. Rather than give up, fall back to
 * the ordinary one-at-a-time offers (a driver who ignored the banner may still
 * answer a request with a countdown) and put it in front of the admins.
 */
export async function endBroadcast(bookingId, why = '') {
  const now = new Date()
  const booking = await AmbulanceBooking.findOneAndUpdate(
    { _id: bookingId, status: 'searching', 'broadcast.startedAt': { $exists: true }, 'broadcast.endedAt': { $exists: false } },
    { $set: { 'broadcast.expiresAt': now, 'broadcast.endedAt': now } },
    { returnDocument: 'after' }
  )
  clearTimer(bookingId)
  if (!booking) return
  await AmbulanceBooking.updateOne(
    { _id: bookingId },
    { $set: { 'broadcast.drivers.$[d].response': 'missed', 'broadcast.drivers.$[d].at': now } },
    { arrayFilters: [{ 'd.response': { $exists: false } }] }
  )
  withdrawBroadcast(booking.broadcast?.drivers, bookingId, null)
  emitToOps('ops:sos-unanswered', { ...bookingOut(booking, 'admin'), reason: why })
  await dispatchNext(bookingId)
}

/* ------------------------------------------------------------ dispatch */

/**
 * Ambulances that may stand in for a booked type when none of that type is
 * out. Only ever a step UP the ladder: an ALS or ICU crew carries everything a
 * BLS crew does, so they can run a BLS job safely — never the reverse. A type
 * that is not on this ladder (a mortuary van, a type an admin added) is never
 * substituted, in either direction.
 */
const UPGRADES = { bls: ['als', 'icu'], als: ['icu'] }

/** Online, approved, free drivers for this booking who haven't been asked yet — own type first, then nearest. */
async function candidates(booking, { radiusKm, anyType = false } = {}) {
  const asked = new Set(booking.offers.map((o) => String(o.driver)))
  const radius = radiusKm || Number(await getSetting('ops.maxDispatchRadiusKm')) || 15
  const pickup = booking.pickup?.location
  const fresh = new Date(Date.now() - STALE_LOCATION_MS)
  // A booking is offered to its own ambulance type first; a better-equipped one
  // is asked only once that list runs out (`tier` below keeps that order).
  const upgrades = (await getSetting('ops.ambulanceTypeFallback')) === false ? [] : UPGRADES[booking.ambulanceType] || []
  const types = [booking.ambulanceType, ...upgrades]
  const online = await DriverPresence.find({ online: true, ...(anyType ? {} : { ambulanceType: { $in: types } }), busyWith: null }).lean()
  const approved = new Set(
    (await Partner.find({ _id: { $in: online.map((p) => p.partner) }, status: 'approved' }).select('_id').lean()).map((p) => String(p._id))
  )
  const byTier = (a, b) => a.tier - b.tier
  const list = online
    .filter((p) => approved.has(String(p.partner)) && !asked.has(String(p.user)))
    .map((p) => {
      const hasFix = isPoint(p.location) && p.locationAt > fresh
      // An emergency takes whoever is closest, whatever they drive, so it ranks on distance alone.
      return { presence: p, km: hasFix ? distanceKm(pickup, p.location) : null, etaMin: null, tier: anyType || p.ambulanceType === booking.ambulanceType ? 0 : 1 }
    })
    .filter((c) => !isPoint(pickup) || c.km == null || c.km <= radius)
    .sort((a, b) => byTier(a, b) || (a.km ?? Infinity) - (b.km ?? Infinity) || new Date(b.presence.locationAt || 0) - new Date(a.presence.locationAt || 0))

  // Straight line can mislead (rivers, flyovers, one-ways): re-rank the nearest few by road ETA.
  const top = list.slice(0, ROAD_RANK_TOP).filter((c) => c.km != null)
  if (top.length && isPoint(pickup)) {
    const road = await routeMatrix(top.map((c) => c.presence.location), pickup)
    top.forEach((c, i) => {
      if (!road[i]) return
      c.km = road[i].distanceMeters / 1000
      c.etaMin = Math.max(1, Math.round(road[i].durationSec / 60))
    })
    top.sort((a, b) => byTier(a, b) || (a.etaMin ?? Infinity) - (b.etaMin ?? Infinity))
    return [...top, ...list.filter((c) => !top.includes(c))]
  }
  return list
}

/** Offer the booking to the next driver, or mark it no_driver. */
export async function dispatchNext(bookingId) {
  const booking = await AmbulanceBooking.findById(bookingId)
  if (!booking || booking.status !== 'searching') return
  // An SOS is with every driver at once right now; asking one of them privately would double-book.
  if (booking.broadcast?.expiresAt > new Date()) return
  const seconds = Number(await getSetting('ops.ambulanceRequestSeconds')) || 30
  // An emergency keeps its rules when the broadcast falls back to one-at-a-time
  // offers: any ambulance type, the wider SOS radius. Narrowing back to the
  // booking's type here would leave an SOS with nobody to ask.
  const wide = booking.emergency ? { anyType: true, radiusKm: Number(await getSetting('ops.sosRadiusKm')) || 25 } : {}

  for (const { presence, km, etaMin } of await candidates(booking, wide)) {
    const eta = etaMin ?? etaMinutes(km)
    const terms = termsUpdate(await driverTerms(booking.fare, presence.user))
    // Reserve the driver so they can't get two offers at once.
    const reserved = await DriverPresence.findOneAndUpdate({ _id: presence._id, online: true, busyWith: null }, { busyWith: booking._id })
    if (!reserved) continue

    const expiresAt = new Date(Date.now() + seconds * 1000)
    const updated = await AmbulanceBooking.findOneAndUpdate(
      { _id: booking._id, status: 'searching' },
      {
        offer: { driver: presence.user, expiresAt },
        ...terms,
        $push: { offers: { driver: presence.user, distanceKm: km == null ? undefined : Math.round(km * 10) / 10, etaMinutes: eta ?? undefined, offeredAt: new Date() } },
      },
      { returnDocument: 'after' }
    )
    if (!updated) {
      await DriverPresence.updateOne({ _id: presence._id, busyWith: booking._id }, { busyWith: null })
      return
    }
    emitToUser(String(presence.user), 'offer:new', {
      ...bookingOut(updated, 'driver'),
      offer: { expiresAt, seconds, distanceToPickupKm: km == null ? null : Math.round(km * 10) / 10, etaMinutes: eta },
    })
    emitToOps('ops:booking', bookingOut(updated, 'admin'))
    push('driver.new_offer', presence.user, { distance: km == null ? 'nearby' : `${Math.round(km * 10) / 10} km`, seconds }, { ref: { type: 'ambulance', id: String(booking._id) }, dedupeKey: `driver.new_offer:${booking._id}:${presence.user}:${updated.offers.length}` })
    clearTimer(booking._id)
    timers.set(String(booking._id), setTimeout(() => endOffer(booking._id, presence.user, 'timeout').catch(console.error), seconds * 1000 + 500))
    return
  }

  const none = await AmbulanceBooking.findOneAndUpdate(
    { _id: booking._id, status: 'searching' },
    { status: 'no_driver', $unset: { offer: 1 }, $push: { timeline: { status: 'no_driver', by: 'system' } } },
    { returnDocument: 'after' }
  )
  if (none) notifyAll(none)
}

/** What a driver keeps of a booked fare, at their own commission rate when the admin has set one. */
export async function driverTerms(fare, driverId) {
  const percent = await commissionPercent('ambulance', driverId)
  return { commissionPercent: percent, driverShare: split(fare?.estimate ?? 0, percent).share }
}
const termsUpdate = (terms) => ({ 'fare.commissionPercent': terms.commissionPercent, 'fare.driverShare': terms.driverShare })

/** Close the current offer (declined / timed out / driver went offline) and move on. */
export async function endOffer(bookingId, driverId, response, reason = '') {
  const booking = await AmbulanceBooking.findOneAndUpdate(
    { _id: bookingId, status: 'searching', 'offer.driver': driverId },
    { $unset: { offer: 1 } },
    { returnDocument: 'after' }
  )
  // Not their private offer — in an SOS they are one of many, so it is a broadcast decline.
  if (!booking) return declineBroadcast(bookingId, driverId, reason)
  clearTimer(bookingId)
  await AmbulanceBooking.updateOne(
    { _id: bookingId },
    { $set: { 'offers.$[o].response': response, 'offers.$[o].reason': reason, 'offers.$[o].at': new Date() } },
    { arrayFilters: [{ 'o.driver': driverId, 'o.response': { $exists: false } }] }
  )
  await DriverPresence.updateOne({ user: driverId, busyWith: bookingId }, { busyWith: null })
  if (response === 'timeout') emitToUser(String(driverId), 'offer:expired', { id: bookingId })
  await dispatchNext(bookingId)
  return true
}

async function assignDriver(bookingId, driverId, filter, by) {
  const [partner, user, current] = await Promise.all([
    Partner.findOne({ user: driverId, role: 'driver', status: 'approved' }).lean(),
    DriverAccount.findById(driverId).select('phone name').lean(),
    AmbulanceBooking.findById(bookingId).select('fare').lean(),
  ])
  if (!partner) throw new ApiError(403, 'Driver is not approved', { code: 'NOT_APPROVED' })
  const booking = await AmbulanceBooking.findOneAndUpdate(
    { _id: bookingId, ...filter },
    {
      status: 'accepted',
      ...termsUpdate(await driverTerms(current?.fare, driverId)),
      driver: driverId,
      driverPartner: partner._id,
      driverSnapshot: { name: partner.displayName, phone: user?.phone, plate: partner.details?.vehicle?.plate, vehicleModel: partner.details?.vehicle?.model },
      $unset: { offer: 1 },
      $push: { timeline: { status: 'accepted', by } },
    },
    { returnDocument: 'after' }
  )
  return booking
}

/**
 * Driver accepts a request. Works two ways:
 *   - a private offer, while it is theirs and unexpired;
 *   - an SOS broadcast, where everyone nearby sees it and the first to accept wins.
 * In a broadcast nobody was reserved up front, so the winner claims their own
 * presence slot first and gives it back if the booking was already taken.
 */
export async function acceptOffer(driverId, bookingId) {
  const now = new Date()
  const pending = await AmbulanceBooking.findOne({ _id: bookingId, status: 'searching' }).select('offer broadcast').lean()
  const viaBroadcast =
    Boolean(pending?.broadcast?.expiresAt) &&
    pending.broadcast.expiresAt > now &&
    String(pending.offer?.driver || '') !== String(driverId) &&
    (pending.broadcast.drivers || []).some((d) => String(d.driver) === String(driverId))

  if (viaBroadcast) {
    const reserved = await DriverPresence.findOneAndUpdate({ user: driverId, online: true, busyWith: null }, { busyWith: bookingId })
    if (!reserved) throw new ApiError(409, 'Finish your current trip before taking this one.', { code: 'DRIVER_BUSY' })
  }

  const filter = viaBroadcast
    ? { status: 'searching', 'broadcast.drivers.driver': driverId, 'broadcast.expiresAt': { $gt: now } }
    : { status: 'searching', 'offer.driver': driverId, 'offer.expiresAt': { $gt: now } }
  const booking = await assignDriver(bookingId, driverId, filter, 'driver')
  if (!booking) {
    if (viaBroadcast) await DriverPresence.updateOne({ user: driverId, busyWith: bookingId }, { busyWith: null })
    throw new ApiError(409, 'This request is no longer available.', { code: 'OFFER_GONE' })
  }
  clearTimer(bookingId)
  if (viaBroadcast) {
    const mine = (pending.broadcast.drivers || []).find((d) => String(d.driver) === String(driverId))
    await AmbulanceBooking.updateOne(
      { _id: bookingId },
      {
        $set: { 'broadcast.drivers.$[d].response': 'accepted', 'broadcast.drivers.$[d].at': now, 'broadcast.expiresAt': now },
        // Keep one history row, so earnings and the trip log read the same as any other trip.
        $push: { offers: { driver: driverId, distanceKm: mine?.distanceKm, etaMinutes: mine?.etaMinutes, offeredAt: pending.broadcast.startedAt, response: 'accepted', at: now } },
      },
      { arrayFilters: [{ 'd.driver': driverId }] }
    )
    withdrawBroadcast(pending.broadcast.drivers, bookingId, driverId)
  } else {
    await AmbulanceBooking.updateOne(
      { _id: bookingId },
      { $set: { 'offers.$[o].response': 'accepted', 'offers.$[o].at': new Date() } },
      { arrayFilters: [{ 'o.driver': driverId, 'o.response': { $exists: false } }] }
    )
  }
  notifyAll(booking)
  refreshLiveRoute(booking._id, { force: true })
  return booking
}

/** Admin assigns an online, free driver directly (no offer step). */
export async function adminAssign(bookingId, driverId) {
  const reserved = await DriverPresence.findOneAndUpdate({ user: driverId, online: true, busyWith: null }, { busyWith: bookingId })
  if (!reserved) throw new ApiError(409, 'That driver is offline or busy', { code: 'DRIVER_BUSY' })
  // Withdraw any live offer to someone else first.
  const current = await AmbulanceBooking.findById(bookingId).select('offer status').lean()
  if (current?.offer?.driver) {
    await AmbulanceBooking.updateOne({ _id: bookingId }, { $unset: { offer: 1 } })
    await DriverPresence.updateOne({ user: current.offer.driver, busyWith: bookingId }, { busyWith: null })
    emitToUser(String(current.offer.driver), 'offer:withdrawn', { id: bookingId })
  }
  clearTimer(bookingId)
  const booking = await assignDriver(bookingId, driverId, { status: { $in: ['searching', 'no_driver'] } }, 'admin')
  if (!booking) {
    await DriverPresence.updateOne({ user: driverId, busyWith: bookingId }, { busyWith: null })
    throw new ApiError(409, 'This booking can no longer be assigned', { code: 'NOT_ASSIGNABLE' })
  }
  emitToUser(String(driverId), 'trip:assigned', bookingOut(booking, 'driver'))
  notifyAll(booking)
  refreshLiveRoute(booking._id, { force: true })
  return booking
}

/** Driver moves the trip to its next stage. Completing frees the driver. */
export async function advanceTrip(driverId, bookingId, { paymentCollected } = {}) {
  const current = await AmbulanceBooking.findOne({ _id: bookingId, driver: driverId })
  if (!current) throw new ApiError(404, 'Trip not found')
  const i = TRIP_FLOW.indexOf(current.status)
  if (i === -1 || i === TRIP_FLOW.length - 1) throw new ApiError(409, 'This trip is already closed', { code: 'TRIP_CLOSED' })
  const next = TRIP_FLOW[i + 1]
  const update = { status: next, $push: { timeline: { status: next, by: 'driver' } } }
  let earning = null
  let cashCollected = false
  if (['reached', 'completed'].includes(next)) {
    update.$unset = { liveRoute: 1, eta: 1 }
  }
  if (next === 'completed') {
    const final = current.fare?.estimate ?? 0
    const percent = await commissionPercent('ambulance', driverId)
    earning = { final, percent, ...split(final, percent) }
    update['fare.final'] = final
    update['fare.commissionPercent'] = percent
    update['fare.commission'] = earning.commission
    update['fare.driverShare'] = earning.share
    // Cash bookings: collected unless the driver says the customer couldn't pay (then it's due online).
    // Online bookings: the driver can still record cash if the customer paid that way instead.
    cashCollected = current.payment?.status === 'paid' ? false : current.paymentMethod === 'online' ? paymentCollected === true : paymentCollected !== false
    // Split at the booked prices; trips booked before the split was stored then have only a total.
    if (current.fare?.breakdown?.base == null) update['fare.breakdown'] = { base: final, distance: 0 }
    update.paymentCollected = cashCollected
    if (current.payment?.status !== 'paid') update.payment = { status: 'due' }
  }
  // Conditional on the current status, so a double tap can't skip a stage.
  const booking = await AmbulanceBooking.findOneAndUpdate({ _id: bookingId, driver: driverId, status: current.status }, update, { returnDocument: 'after' })
  if (!booking) throw new ApiError(409, 'The trip changed — refresh and try again', { code: 'STALE' })
  if (next === 'completed') {
    await DriverPresence.updateOne({ user: driverId, busyWith: bookingId }, { busyWith: null })
    // Driver's share into their ledger; cash taken from the customer counts against it.
    await recordJobEarning({
      user: driverId,
      role: 'driver',
      service: 'ambulance',
      bookingId: booking._id,
      bookingCode: booking.code,
      gross: earning.final,
      percent: earning.percent,
      cashCollected,
    })
    if (cashCollected) {
      await recordCashPayment({ customerId: booking.customer, service: 'ambulance', bookingId: booking._id, bookingCode: booking.code, amount: earning.final, collectedBy: driverId, collectedByRole: 'driver' })
      return AmbulanceBooking.findById(booking._id).then((b) => (notifyAll(b), b))
    }
  }
  notifyAll(booking)
  if (next === 'arrived' || next === 'on_board') refreshLiveRoute(booking._id, { force: true })
  return booking
}

/** Customer switches how they'll pay (online ↔ cash to the driver) any time before it's paid. */
/**
 * Change where a trip is heading. An SOS leaves with the nearest emergency
 * hospital filled in; the driver sets the real one once they have seen the
 * patient. The fare keeps its original estimate — the final fare is worked out
 * from the trip itself when it completes.
 */
export async function setTripHospital(driverId, bookingId, { hospital: code, hospitalPlaceId }) {
  const booking = await AmbulanceBooking.findOne({ _id: bookingId, driver: driverId })
  if (!booking) throw new ApiError(404, 'Trip not found')
  if (!['accepted', 'arrived', 'on_board'].includes(booking.status)) {
    throw new ApiError(409, 'This trip has already reached its destination', { code: 'TRIP_CLOSED' })
  }

  let hospital
  if (code) {
    const h = await Hospital.findOne({ code, active: true }).lean()
    if (!h) throw ApiError.validation('Please correct the highlighted fields.', { hospital: 'Choose a hospital from the list' })
    hospital = { code: h.code, name: h.name, address: [h.area, h.city].filter(Boolean).join(', '), location: isPoint(h.location) ? h.location : undefined }
  } else {
    const p = await placeDetails(hospitalPlaceId)
    if (!p) throw ApiError.validation('Please correct the highlighted fields.', { hospital: 'Could not find that hospital. Search again.' })
    hospital = { name: p.name || p.formattedAddress, address: String(p.formattedAddress || '').replace(/, India$/, ''), location: p.location }
  }

  const tripRoute = await computeRoute(booking.pickup?.location, hospital.location)
  booking.hospital = hospital
  booking.tripRoute = tripRoute || undefined
  booking.distanceKm = billedKm(tripRoute) ?? booking.distanceKm
  booking.timeline.push({ status: booking.status, by: 'driver', note: `Destination set to ${hospital.name}` })
  await booking.save()
  notifyAll(booking)
  refreshLiveRoute(booking._id, { force: true })
  return booking
}

/**
 * The customer switches how they will pay. An emergency (SOS) trip is cash
 * only: it is raised by holding one button, with no booking form and often for
 * somebody who cannot be asked to complete an online payment, so the fare is
 * settled with the driver. An ordinary booking can be either.
 */
export async function setPaymentMethod(bookingId, customerId, paymentMethod) {
  if (paymentMethod === 'online') {
    const sos = await AmbulanceBooking.findOne({ _id: bookingId, customer: customerId }).select('emergency').lean()
    if (sos?.emergency) {
      throw new ApiError(409, 'An emergency trip is paid in cash to the driver.', { code: 'EMERGENCY_CASH_ONLY' })
    }
  }
  const b = await AmbulanceBooking.findOneAndUpdate(
    { _id: bookingId, customer: customerId, status: { $ne: 'cancelled' }, 'payment.status': { $ne: 'paid' } },
    { paymentMethod },
    { returnDocument: 'after' }
  )
  if (!b) {
    const exists = await AmbulanceBooking.exists({ _id: bookingId, customer: customerId })
    if (!exists) throw new ApiError(404, 'Booking not found')
    throw new ApiError(409, 'This booking is already paid or closed', { code: 'NOT_CHANGEABLE' })
  }
  emitLive(b)
  return b
}

/** Cancel by customer (before the patient is on board) or admin (any active trip). */
export async function cancelBooking(bookingId, { by, reason = '', customerId } = {}) {
  const allowed = by === 'customer' ? ['searching', 'accepted', 'arrived', 'no_driver'] : [...ACTIVE_STATUSES, 'no_driver']
  const filter = { _id: bookingId, status: { $in: allowed } }
  if (customerId) filter.customer = customerId
  const before = await AmbulanceBooking.findOne(filter).select('offer driver status broadcast').lean()
  if (!before) {
    const exists = await AmbulanceBooking.exists(customerId ? { _id: bookingId, customer: customerId } : { _id: bookingId })
    if (!exists) throw new ApiError(404, 'Booking not found')
    throw new ApiError(409, by === 'customer' ? 'The patient is already on board — call support to change this trip.' : 'This booking is already closed', { code: 'NOT_CANCELLABLE' })
  }
  const booking = await AmbulanceBooking.findOneAndUpdate(
    { _id: bookingId, status: before.status },
    { status: 'cancelled', cancelledBy: by, cancelReason: reason, $unset: { offer: 1 }, $push: { timeline: { status: 'cancelled', by, note: reason } } },
    { returnDocument: 'after' }
  )
  if (!booking) throw new ApiError(409, 'The booking changed — refresh and try again', { code: 'STALE' })
  clearTimer(bookingId)
  if (before.broadcast?.expiresAt > new Date()) {
    await AmbulanceBooking.updateOne({ _id: bookingId }, { $set: { 'broadcast.expiresAt': new Date() } })
    withdrawBroadcast(before.broadcast.drivers, bookingId, before.driver || before.offer?.driver)
  }
  const freed = before.driver || before.offer?.driver
  if (freed) {
    await DriverPresence.updateOne({ user: freed, busyWith: bookingId }, { busyWith: null })
    emitToUser(String(freed), before.driver ? 'trip:cancelled' : 'offer:withdrawn', { id: bookingId, reason })
  }
  notifyAll(booking)
  return booking
}

/** Customer retries a no_driver booking (asks everyone again). */
export async function retryDispatch(bookingId, customerId) {
  const booking = await AmbulanceBooking.findOneAndUpdate(
    { _id: bookingId, customer: customerId, status: 'no_driver' },
    { status: 'searching', offers: [], $unset: { broadcast: 1 }, $push: { timeline: { status: 'searching', by: 'customer', note: 'retry' } } },
    { returnDocument: 'after' }
  )
  if (!booking) throw new ApiError(409, 'This booking can’t be retried', { code: 'NOT_RETRYABLE' })
  emitToOps('ops:booking', bookingOut(booking, 'admin'))
  if (booking.emergency) await broadcastSos(booking._id)
  else await dispatchNext(booking._id)
  return AmbulanceBooking.findById(booking._id)
}

/* ------------------------------------------------------------ drivers */

/** Online / offline. Going offline with a pending offer counts as declining it; not allowed mid-trip. */
export async function setOnline(user, online) {
  const partner = await Partner.findOne({ user: user._id, role: 'driver' }).lean()
  if (!partner || partner.status !== 'approved') throw new ApiError(403, 'Your account must be approved before you can go online', { code: 'NOT_APPROVED' })
  const presence = await DriverPresence.findOneAndUpdate(
    { user: user._id },
    { $setOnInsert: { user: user._id, partner: partner._id } },
    { upsert: true, returnDocument: 'after' }
  )
  if (presence.busyWith) {
    const b = await AmbulanceBooking.findById(presence.busyWith).select('status offer driver').lean()
    const isActiveTrip = b && ['accepted', 'arrived', 'on_board', 'reached'].includes(b.status) && String(b.driver) === String(user._id)
    const isLiveOffer = b && b.status === 'searching' && String(b.offer?.driver) === String(user._id)
    if (!online && isActiveTrip) throw new ApiError(409, 'Finish your current trip before going offline', { code: 'ON_TRIP' })
    if (!online && isLiveOffer) await endOffer(b._id, user._id, 'declined', 'went offline')
    if (!isActiveTrip && !isLiveOffer) presence.busyWith = null
  }
  presence.online = online
  presence.ambulanceType = partner.details?.vehicle?.type
  presence.onlineSince = online ? (presence.onlineSince ?? new Date()) : null
  await presence.save()
  emitToOps('ops:driver', { user: String(user._id), name: partner.displayName, online, location: presence.location, busyWith: presence.busyWith })
  if (online) setImmediate(() => offerWaitingBookings().catch(console.error))
  return presence
}

/** GPS update (REST or socket). Forwards to the trip's watchers while on a trip. */
export async function updateLocation(userId, loc) {
  const point = { lat: Number(loc?.lat), lng: Number(loc?.lng) }
  if (!isPoint(point)) throw new ApiError(422, 'Invalid location')
  const presence = await DriverPresence.findOneAndUpdate(
    { user: userId, online: true },
    { location: { ...point, heading: Number(loc.heading) || undefined, accuracy: Number(loc.accuracy) || undefined }, locationAt: new Date() },
    { returnDocument: 'after' }
  )
  if (!presence) return null
  if (presence.busyWith) {
    const heading = Number.isFinite(Number(loc.heading)) && Number(loc.heading) >= 0 ? Number(loc.heading) : undefined
    const b = await AmbulanceBooking.findOneAndUpdate(
      { _id: presence.busyWith, driver: userId, status: { $in: ['accepted', 'arrived', 'on_board', 'reached'] } },
      { driverLocation: { ...point, heading, at: new Date() } },
      { returnDocument: 'after' }
    ).select('_id driver pickup hospital status liveRoute')
    if (b) {
      const eta = liveEta(b, point)
      const payload = { ...point, heading: heading ?? null, at: new Date(), etaMinutes: eta?.minutes ?? null, distanceKm: eta?.distanceKm ?? null, leg: b.liveRoute?.leg ?? null }
      emitToBooking(String(b._id), 'driver:location', payload)
      emitToUser(String(userId), 'trip:progress', { id: String(b._id), ...payload })
      if (eta) AmbulanceBooking.updateOne({ _id: b._id }, { eta: { ...eta, at: new Date() } }).catch(() => {})
      if (needsReroute(b, point)) refreshLiveRoute(b._id)
    }
  }
  emitToOps('ops:driver', { user: String(userId), online: true, location: point, busyWith: presence.busyWith })
  return presence
}

/* ------------------------------------------------------------- routes */

const LEG_FOR_STATUS = { accepted: 'to_pickup', arrived: 'to_hospital', on_board: 'to_hospital' }
const pathCache = new Map() // polyline → decoded points (one per active trip)
const pathOf = (polyline) => {
  if (!polyline) return null
  let p = pathCache.get(polyline)
  if (!p) {
    p = decodePolyline(polyline)
    pathCache.set(polyline, p)
    if (pathCache.size > 300) pathCache.delete(pathCache.keys().next().value)
  }
  return p
}
const lastRouteAt = new Map()
const routing = new Set()
/**
 * Bookings whose stage moved while a route was still being computed. That
 * in-flight job writes only if the status it read is still the status on
 * record, so once the stage changes its result is thrown away — and the old
 * guard turned the new stage's own request into a no-op, leaving the trip with
 * the previous leg's route (the patient boards and the map never switches to
 * the hospital). They are run again as soon as the job in flight is done.
 */
const routeAgain = new Set()

/** ETA and distance left to the current target, from the live route (or straight line). */
function liveEta(b, point) {
  const target = b.status === 'accepted' ? b.pickup?.location : b.hospital?.location
  const r = b.liveRoute
  const path = r?.leg === LEG_FOR_STATUS[b.status] ? pathOf(r.polyline) : null
  if (path?.length > 1 && r.distanceMeters && r.durationSec) {
    const left = remainingAlongPathM(point, path)
    const total = pathLengthM(path) || r.distanceMeters
    const share = Math.max(0, Math.min(1, left / total))
    return { minutes: Math.max(1, Math.round((r.durationSec * share) / 60)), distanceKm: Math.round((r.distanceMeters * share) / 100) / 10 }
  }
  const km = distanceKm(point, target)
  return km == null ? null : { minutes: etaMinutes(km), distanceKm: Math.round(km * 10) / 10 }
}

/** Off the route, stale, or on the wrong leg → time for a new route. */
function needsReroute(b, point) {
  const leg = LEG_FOR_STATUS[b.status]
  if (!leg) return false
  const r = b.liveRoute
  if (!r?.leg || r.leg !== leg) return true
  if (Date.now() - new Date(r.computedAt || 0) > ROUTE_MAX_AGE_MS) return true
  const path = pathOf(r.polyline)
  return Boolean(path && distanceToPathM(point, path) > OFF_ROUTE_M)
}

/**
 * (Re)compute the driver's route to the current target and broadcast it.
 * Fire-and-forget; throttled and de-duplicated per booking.
 */
export function refreshLiveRoute(bookingId, { force = false } = {}) {
  const id = String(bookingId)
  if (routing.has(id)) {
    // A forced refresh means the stage (and so the leg) just changed: queue it.
    if (force) routeAgain.add(id)
    return
  }
  if (!force && Date.now() - (lastRouteAt.get(id) || 0) < ROUTE_MIN_GAP_MS) return
  routing.add(id)
  lastRouteAt.set(id, Date.now())
  ;(async () => {
    const b = await AmbulanceBooking.findById(id)
    const leg = b && LEG_FOR_STATUS[b.status]
    if (!leg) return
    const target = leg === 'to_pickup' ? b.pickup?.location : b.hospital?.location
    const fresh = b.driverLocation?.lat != null && Date.now() - new Date(b.driverLocation.at || 0) < STALE_LOCATION_MS
    let from = fresh ? b.driverLocation : null
    if (!from) {
      const presence = await DriverPresence.findOne({ user: b.driver }).select('location locationAt').lean()
      if (isPoint(presence?.location) && presence.locationAt > new Date(Date.now() - STALE_LOCATION_MS)) from = presence.location
    }
    if (!from && leg === 'to_hospital') from = b.pickup?.location
    // Waiting at the pickup: the planned pickup → hospital route is already known.
    const route =
      b.status === 'arrived' && b.tripRoute?.polyline
        ? { ...b.tripRoute.toObject?.() ?? b.tripRoute }
        : await computeRoute(from && { lat: from.lat, lng: from.lng }, target)
    if (!route) return
    const updated = await AmbulanceBooking.findOneAndUpdate(
      { _id: id, status: b.status },
      { liveRoute: { leg, ...route, computedAt: new Date() } },
      { returnDocument: 'after' }
    )
    if (!updated) return
    if (from) {
      const eta = liveEta(updated, from)
      if (eta) {
        updated.eta = { ...eta, at: new Date() }
        await updated.save()
      }
    }
    emitLive(updated)
  })()
    .catch((err) => console.error('[dispatch] route failed', err.message))
    .finally(() => {
      routing.delete(id)
      if (routeAgain.delete(id)) refreshLiveRoute(id, { force: true })
    })
}

/** When a driver comes online, give waiting (searching without an offer) bookings another go. */
async function offerWaitingBookings() {
  const waiting = await AmbulanceBooking.find({ status: 'searching', 'offer.driver': { $exists: false } }).select('_id emergency broadcast').lean()
  for (const b of waiting) {
    // A new driver coming online during an SOS round should see it straight away.
    if (b.broadcast?.expiresAt > new Date()) await broadcastSos(b._id)
    else await dispatchNext(b._id)
  }
}

/** On server start: re-arm offer timers and restart stalled searches. */
export async function recoverDispatch() {
  const searching = await AmbulanceBooking.find({ status: 'searching' }).lean()
  for (const b of searching) {
    if (b.broadcast?.expiresAt > new Date()) {
      // An SOS was mid-round when we restarted: let it run out, then fall back.
      timers.set(String(b._id), setTimeout(() => endBroadcast(b._id, 'nobody accepted').catch(console.error), b.broadcast.expiresAt - Date.now() + 500))
    } else if (b.offer?.driver && b.offer.expiresAt > new Date()) {
      timers.set(String(b._id), setTimeout(() => endOffer(b._id, b.offer.driver, 'timeout').catch(console.error), b.offer.expiresAt - Date.now() + 500))
    } else if (b.offer?.driver) {
      await endOffer(b._id, b.offer.driver, 'timeout')
    } else {
      await dispatchNext(b._id)
    }
  }
  if (searching.length) console.log(`[dispatch] recovered ${searching.length} searching booking(s)`)
}
