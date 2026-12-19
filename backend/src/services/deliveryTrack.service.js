import MedicineDelivery from '../models/bookings/MedicineDelivery.js'
import DeliveryRiderPresence from '../models/partners/DeliveryRiderPresence.js'
import { emitToDelivery } from '../sockets/index.js'
import { distanceKm, etaMinutes, isPoint } from './geo.js'
import {
  computeRoute,
  decodePolyline,
  distanceToPathM,
  pathLengthM,
  remainingAlongPathM,
} from './maps.service.js'

/**
 * The customer's live map of a medicine delivery: where the rider is, the route
 * they will take and the time left.
 *
 * While the rider is still going to the pharmacy the route runs through it to
 * the customer (`via`); once the medicines are picked up it is rider → customer.
 * Routes live in memory only: they are cheap to work out again after a restart.
 */

/** Further than this from the drawn route → work out a new one. */
const OFF_ROUTE_M = 150
/** Traffic changes: refresh a road route at least this often while moving. */
const ROUTE_MAX_AGE_MS = 2 * 60 * 1000
/** Never ask Google more often than this for one delivery. */
const ROUTE_MIN_GAP_MS = 20 * 1000
/** An older fix says nothing useful about where the rider is. */
const LAST_SEEN_MS = 15 * 60 * 1000

export const TRACKED = ['assigned', 'picked_up']
export const TRACK_FIELDS = 'status rider pickup.location drop.location'

/** `delivery:rider:status` → { route, path, at }. A new stage or rider starts fresh. */
const routes = new Map()
/** Same key → the route request in flight. */
const pending = new Map()
const keyOf = (d) => `${d._id}:${d.rider}:${d.status}`
const plain = (p) => (isPoint(p) ? { lat: p.lat, lng: p.lng } : null)

/** The pharmacy, while the rider still has to stop there and its position is known. */
export function viaOf(d) {
  if (d.status !== 'assigned') return null
  const shop = plain(d.pickup?.location)
  const home = plain(d.drop?.location)
  // A pharmacy with no saved position falls back to the customer's own address.
  return shop && home && distanceKm(shop, home) > 0.02 ? shop : null
}

/**
 * Time and distance left to the customer's door. Null before pickup: how long
 * the pharmacy stop takes is not known, so no arrival time is promised.
 */
export function etaLeft(d, point, known) {
  if (d.status !== 'picked_up') return null
  const { route, path } = known ?? {}
  if (path?.length > 1 && route.distanceMeters && route.durationSec) {
    const total = pathLengthM(path) || route.distanceMeters
    const share = Math.max(0, Math.min(1, remainingAlongPathM(point, path) / total))
    return {
      minutes: Math.max(1, Math.round((route.durationSec * share) / 60)),
      distanceKm: Math.round((route.distanceMeters * share) / 100) / 10,
    }
  }
  const km = distanceKm(point, d.drop?.location)
  return km == null
    ? null
    : { minutes: etaMinutes(km), distanceKm: Math.round(km * 10) / 10 }
}

function needsRoute(known, point) {
  if (!known) return true
  const age = Date.now() - known.at
  if (age < ROUTE_MIN_GAP_MS) return false
  return (
    age > ROUTE_MAX_AGE_MS ||
    Boolean(known.path && distanceToPathM(point, known.path) > OFF_ROUTE_M)
  )
}

/** Works out the route from `point` and remembers it; callers at the same moment share one request. */
function findRoute(d, point) {
  const key = keyOf(d)
  if (!pending.has(key)) {
    const job = computeRoute(point, plain(d.drop?.location), { via: viaOf(d) })
      .then((route) => {
        if (!route) return null
        const known = {
          route,
          path: route.polyline ? decodePolyline(route.polyline) : null,
          at: Date.now(),
        }
        routes.delete(key)
        routes.set(key, known)
        if (routes.size > 500) routes.delete(routes.keys().next().value)
        return known
      })
      .finally(() => pending.delete(key))
    pending.set(key, job)
  }
  return pending.get(key)
}

const trackOut = (d, point, known) => {
  const eta = etaLeft(d, point, known)
  return {
    stage: d.status,
    /** Encoded road route; null when Google has none, and the app draws a direct line. */
    polyline: known?.route.polyline ?? null,
    via: viaOf(d),
    etaMinutes: eta?.minutes ?? null,
    distanceKm: eta?.distanceKm ?? null,
  }
}

/** A new GPS fix from the rider carrying `d`: pass it on, and re-route when they leave the route. */
export function trackMove(d, point, heading) {
  const id = String(d._id)
  const known = routes.get(keyOf(d))
  const eta = etaLeft(d, point, known)
  emitToDelivery(id, 'rider:location', {
    ...point,
    heading,
    etaMinutes: eta?.minutes ?? null,
    distanceKm: eta?.distanceKm ?? null,
  })
  if (!needsRoute(known, point) || pending.has(keyOf(d))) return
  findRoute(d, point)
    .then(async (fresh) => {
      // The stage may have moved on while Google was answering.
      if (
        fresh &&
        (await MedicineDelivery.exists({ _id: d._id, rider: d.rider, status: d.status }))
      )
        emitToDelivery(id, 'rider:route', trackOut(d, point, fresh))
    })
    .catch((err) => console.error('[delivery] route failed', err.message))
}

/**
 * What the map needs when it opens, before the rider next moves (and, where
 * sockets are off, on every poll). Null unless a rider is on the job.
 */
export async function trackNow(deliveryId) {
  const d = await MedicineDelivery.findOne({
    _id: deliveryId,
    status: { $in: TRACKED },
  })
    .select(TRACK_FIELDS)
    .lean()
  if (!d?.rider) return null
  const presence = await DeliveryRiderPresence.findOne({ user: d.rider })
    .select('location locationAt')
    .lean()
  const point = plain(presence?.location)
  if (!point || !(presence.locationAt > new Date(Date.now() - LAST_SEEN_MS))) return null
  let known = routes.get(keyOf(d))
  if (needsRoute(known, point)) known = (await findRoute(d, point)) ?? known
  return {
    rider: { ...point, heading: presence.location.heading },
    ...trackOut(d, point, known),
  }
}
