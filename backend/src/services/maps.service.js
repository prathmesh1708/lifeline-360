import { env } from '../config/env.js'
import { distanceKm, etaMinutes, isPoint } from './geo.js'

/**
 * Google Maps Platform, server side. The key (GOOGLE_MAPS_API_KEY) never leaves
 * the backend; apps call /api/v1/maps/* instead.
 *
 * Every function degrades gracefully: with no key, or when Google errors or is
 * slow, it returns null (or the straight-line estimate for routes) so bookings
 * never fail because of maps.
 *
 * APIs used: Geocoding, Places (New), Routes (computeRoutes, computeRouteMatrix).
 */

const TIMEOUT_MS = 6000
const REGION = 'in'
const LANGUAGE = 'en'

export const mapsEnabled = () => Boolean(env.maps.googleApiKey)

/* ------------------------------------------------------------------ cache */

/** Small in-memory LRU with TTL — geocodes and place details barely change. */
function lru(max, ttlMs) {
  const m = new Map()
  return {
    get(k) {
      const hit = m.get(k)
      if (!hit) return undefined
      if (hit.exp < Date.now()) {
        m.delete(k)
        return undefined
      }
      m.delete(k)
      m.set(k, hit)
      return hit.v
    },
    set(k, v) {
      m.set(k, { v, exp: Date.now() + ttlMs })
      if (m.size > max) m.delete(m.keys().next().value)
    },
  }
}
const geoCache = lru(2000, 24 * 60 * 60 * 1000)
/** Same trip asked again within minutes (estimate → book) reuses the route; keyed to ~11 m. */
const routeCache = lru(500, 5 * 60 * 1000)
/** Hospitals around a ~1 km square: they don't move, and everyone nearby shares the one paid lookup. */
const hospitalCache = lru(500, 24 * 60 * 60 * 1000)

/* ------------------------------------------------------------------ http */

/** Google API host → when to try it again after it refused the key. */
const refused = new Map()
const REFUSED_PAUSE_MS = 5 * 60 * 1000

async function call(url, { method = 'GET', body, fieldMask } = {}) {
  const host = new URL(url).host
  if (refused.get(host) > Date.now()) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method,
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': env.maps.googleApiKey,
        ...(fieldMask ? { 'X-Goog-FieldMask': fieldMask } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = await res.json().catch(() => null)
    if (res.status === 403) {
      // The key may not use this API: say so once and stop asking for a while, instead of slowing every booking.
      refused.set(host, Date.now() + REFUSED_PAUSE_MS)
      console.error(
        `[maps] ${host} refused GOOGLE_MAPS_API_KEY (${data?.error?.message || 'forbidden'}). Enable this API for the key in Google Cloud Console; until then ${host.startsWith('routes') ? 'distances are straight-line estimates and no road route is drawn' : 'its results are empty'}.`
      )
      return null
    }
    if (!res.ok) {
      console.warn(
        `[maps] ${method} ${url.split('?')[0]} → ${res.status} ${data?.error?.message || ''}`
      )
      return null
    }
    return data
  } catch (e) {
    console.warn(
      `[maps] ${url.split('?')[0]} failed: ${e.name === 'AbortError' ? 'timeout' : e.message}`
    )
    return null
  } finally {
    clearTimeout(timer)
  }
}

const round = (n, d = 6) => Math.round(n * 10 ** d) / 10 ** d
const llKey = (p) => `${round(p.lat, 5)},${round(p.lng, 5)}`
const latLng = (p) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } })

/* ------------------------------------------------------------- geocoding */

/** Geocoding result → { formattedAddress, location, placeId, line, area, city, state, pincode }. */
export function shapeGeocode(r) {
  if (!r) return null
  const comp = (...types) => {
    for (const t of types) {
      const c = r.address_components?.find((x) => x.types?.includes(t))
      if (c) return c.long_name
    }
    return ''
  }
  const line = [comp('premise', 'street_number'), comp('route')].filter(Boolean).join(' ')
  return {
    formattedAddress: r.formatted_address,
    placeId: r.place_id,
    location: { lat: r.geometry.location.lat, lng: r.geometry.location.lng },
    line,
    area: comp('sublocality_level_1', 'sublocality', 'neighborhood'),
    city: comp('locality') || comp('administrative_area_level_2'),
    state: comp('administrative_area_level_1'),
    pincode: comp('postal_code'),
  }
}

async function geocodeQuery(params) {
  if (!mapsEnabled()) return null
  const qs = new URLSearchParams({
    ...params,
    region: REGION,
    language: LANGUAGE,
    key: env.maps.googleApiKey,
  })
  const data = await call(`https://maps.googleapis.com/maps/api/geocode/json?${qs}`)
  if (!data || data.status !== 'OK') {
    if (data && data.status !== 'ZERO_RESULTS')
      console.warn(`[maps] geocode ${data.status} ${data.error_message || ''}`)
    return null
  }
  // Prefer a street address over a shop or landmark that happens to be at the point.
  const plain = data.results.find(
    (r) => !r.types?.some((t) => ['establishment', 'point_of_interest'].includes(t))
  )
  return shapeGeocode(plain || data.results[0])
}

/** Address text → place. Null when unknown or maps are off. */
export async function geocode(address) {
  const q = String(address || '').trim()
  if (q.length < 3) return null
  const key = `fwd:${q.toLowerCase()}`
  const hit = geoCache.get(key)
  if (hit !== undefined) return hit
  const out = await geocodeQuery({
    address: q,
    components: `country:${REGION.toUpperCase()}`,
  })
  // A failed lookup is not remembered: a moment's network trouble would hide the address for a day.
  if (out) geoCache.set(key, out)
  return out
}

/** { lat, lng } → nearest street address. */
export async function reverseGeocode(point) {
  if (!isPoint(point)) return null
  const key = `rev:${llKey(point)}`
  const hit = geoCache.get(key)
  if (hit !== undefined) return hit
  const out = await geocodeQuery({ latlng: `${point.lat},${point.lng}` })
  if (out) geoCache.set(key, out)
  return out
}

/* ---------------------------------------------------------------- places */

/** Google place types searched for each `kind` the apps may ask for. */
const PLACE_KINDS = { hospital: ['hospital'] }

/**
 * Address suggestions as the user types. `sessionToken` groups keystrokes and
 * the final place-details call into one billed session. `kind` limits results
 * to one sort of place (e.g. 'hospital'); `near` biases them and, as the origin,
 * gives each suggestion its straight-line distance.
 */
export async function autocomplete(input, { sessionToken, near, kind } = {}) {
  if (!mapsEnabled()) return []
  const q = String(input || '').trim()
  if (q.length < 2) return []
  const body = {
    input: q,
    includedRegionCodes: [REGION],
    languageCode: LANGUAGE,
    ...(sessionToken ? { sessionToken } : {}),
    ...(PLACE_KINDS[kind] ? { includedPrimaryTypes: PLACE_KINDS[kind] } : {}),
    ...(isPoint(near)
      ? {
          origin: { latitude: near.lat, longitude: near.lng },
          locationBias: {
            circle: {
              center: { latitude: near.lat, longitude: near.lng },
              radius: 30000,
            },
          },
        }
      : {}),
  }
  const data = await call('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    body,
  })
  return (data?.suggestions || [])
    .map((s) => s.placePrediction)
    .filter(Boolean)
    .map((p) => ({
      placeId: p.placeId,
      text: p.text?.text || '',
      main: p.structuredFormat?.mainText?.text || p.text?.text || '',
      secondary: p.structuredFormat?.secondaryText?.text || '',
      distanceKm: typeof p.distanceMeters === 'number' ? Math.round(p.distanceMeters / 100) / 10 : null,
    }))
}

/**
 * Hospitals around a point on Google, nearest first, in the same shape as
 * autocomplete suggestions. Only basic fields are asked for, which keeps it on
 * Google's cheaper price.
 */
export async function nearbyHospitals(point, { radiusKm = 10 } = {}) {
  if (!mapsEnabled() || !isPoint(point)) return []
  const centre = { lat: round(point.lat, 2), lng: round(point.lng, 2) }
  const key = `${centre.lat},${centre.lng}`
  let places = hospitalCache.get(key)
  if (!places) {
    const data = await call('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      fieldMask: 'places.id,places.displayName,places.formattedAddress,places.location',
      body: {
        includedPrimaryTypes: ['hospital'],
        maxResultCount: 20,
        rankPreference: 'DISTANCE',
        regionCode: REGION,
        languageCode: LANGUAGE,
        locationRestriction: {
          circle: { center: { latitude: centre.lat, longitude: centre.lng }, radius: radiusKm * 1000 },
        },
      },
    })
    if (!data) return []
    places = (data.places || []).map((p) => ({
      placeId: p.id,
      main: p.displayName?.text || '',
      secondary: (p.formattedAddress || '').replace(/, India$/, ''),
      location: { lat: p.location.latitude, lng: p.location.longitude },
    }))
    hospitalCache.set(key, places)
  }
  return places
    .map((p) => ({ ...p, text: `${p.main}, ${p.secondary}`, distanceKm: round(distanceKm(point, p.location), 1) }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
}

/** Place id → address + coordinates (ends an autocomplete session). */
export async function placeDetails(placeId, { sessionToken } = {}) {
  if (!mapsEnabled() || !/^[\w-]{10,300}$/.test(String(placeId || ''))) return null
  const key = `place:${placeId}`
  const hit = geoCache.get(key)
  if (hit !== undefined) return hit
  const qs = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : ''
  const data = await call(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}${qs}`,
    {
      fieldMask: 'id,displayName,formattedAddress,location,addressComponents',
    }
  )
  if (!data?.location) return null
  const comp = (...types) => {
    for (const t of types) {
      const c = data.addressComponents?.find((x) => x.types?.includes(t))
      if (c) return c.longText
    }
    return ''
  }
  const out = {
    placeId: data.id,
    name: data.displayName?.text || '',
    formattedAddress: data.formattedAddress,
    location: { lat: data.location.latitude, lng: data.location.longitude },
    line:
      [comp('premise', 'street_number'), comp('route')].filter(Boolean).join(' ') ||
      data.displayName?.text ||
      '',
    area: comp('sublocality_level_1', 'sublocality', 'neighborhood'),
    city: comp('locality') || comp('administrative_area_level_2'),
    state: comp('administrative_area_level_1'),
    pincode: comp('postal_code'),
  }
  geoCache.set(key, out)
  return out
}

/* ---------------------------------------------------------------- routes */

const seconds = (d) => (d == null ? null : Number.parseInt(String(d), 10) || 0)

/** Straight-line stand-in with the same shape as a real route (no polyline). */
export function straightLineRoute(from, to) {
  const km = distanceKm(from, to)
  if (km == null) return null
  return {
    polyline: null,
    distanceMeters: Math.round(km * 1000),
    durationSec: etaMinutes(km) * 60,
    source: 'estimate',
  }
}

/**
 * Driving route with live traffic: { polyline, distanceMeters, durationSec, source }.
 * Falls back to the straight-line estimate; null only when a point is missing.
 * `via` is a stop on the way (the pharmacy, before a delivery is collected).
 */
export async function computeRoute(from, to, { via } = {}) {
  if (!isPoint(from) || !isPoint(to)) return null
  const stop = isPoint(via) ? via : null
  const estimate = () => {
    if (!stop) return straightLineRoute(from, to)
    const a = straightLineRoute(from, stop)
    const b = straightLineRoute(stop, to)
    return {
      ...a,
      distanceMeters: a.distanceMeters + b.distanceMeters,
      durationSec: a.durationSec + b.durationSec,
    }
  }
  if (!mapsEnabled()) return estimate()
  const key = [from, stop, to]
    .filter(Boolean)
    .map((p) => `${round(p.lat, 4)},${round(p.lng, 4)}`)
    .join('>')
  const hit = routeCache.get(key)
  if (hit) return hit
  const data = await call('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    fieldMask: 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
    body: {
      origin: latLng(from),
      destination: latLng(to),
      ...(stop ? { intermediates: [latLng(stop)] } : {}),
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
      regionCode: REGION,
      languageCode: LANGUAGE,
    },
  })
  const r = data?.routes?.[0]
  if (!r) return estimate()
  const out = {
    polyline: r.polyline?.encodedPolyline || null,
    distanceMeters: r.distanceMeters ?? 0,
    durationSec: seconds(r.duration),
    source: 'google',
  }
  routeCache.set(key, out)
  return out
}

/**
 * Road ETAs from many origins to one destination, in origin order:
 * [{ distanceMeters, durationSec, source } | null]. Used to rank drivers.
 */
export async function routeMatrix(origins, to) {
  const fallback = () => origins.map((o) => straightLineRoute(o, to))
  if (!isPoint(to) || !origins.length) return fallback()
  if (!mapsEnabled()) return fallback()
  const valid = origins.map((o, i) => (isPoint(o) ? i : -1)).filter((i) => i >= 0)
  if (!valid.length) return fallback()
  const data = await call(
    'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix',
    {
      method: 'POST',
      fieldMask: 'originIndex,destinationIndex,distanceMeters,duration,condition',
      body: {
        origins: valid.map((i) => ({ waypoint: latLng(origins[i]) })),
        destinations: [{ waypoint: latLng(to) }],
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
        regionCode: REGION,
      },
    }
  )
  if (!Array.isArray(data)) return fallback()
  const out = fallback()
  for (const el of data) {
    if (el.condition !== 'ROUTE_EXISTS') continue
    const i = valid[el.originIndex]
    out[i] = {
      distanceMeters: el.distanceMeters ?? 0,
      durationSec: seconds(el.duration),
      source: 'google',
    }
  }
  return out
}

/* -------------------------------------------------------------- polyline */

/** Google encoded polyline → [{ lat, lng }]. */
export function decodePolyline(str) {
  const pts = []
  let i = 0
  let lat = 0
  let lng = 0
  while (str && i < str.length) {
    for (const axis of [0, 1]) {
      let shift = 0
      let result = 0
      let b
      do {
        b = str.charCodeAt(i++) - 63
        result |= (b & 0x1f) << shift
        shift += 5
      } while (b >= 0x20 && i < str.length)
      const d = result & 1 ? ~(result >> 1) : result >> 1
      if (axis === 0) lat += d
      else lng += d
    }
    pts.push({ lat: lat / 1e5, lng: lng / 1e5 })
  }
  return pts
}

/** Distance in metres from a point to the nearest vertex/segment of a path (flat-earth; fine at city scale). */
export function distanceToPathM(p, path) {
  if (!isPoint(p) || !path?.length) return Infinity
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180)
  const ky = 110540
  const xy = (q) => [(q.lng - p.lng) * kx, (q.lat - p.lat) * ky]
  let best = Infinity
  for (let i = 0; i < path.length; i++) {
    const [ax, ay] = xy(path[i])
    if (i === path.length - 1) {
      best = Math.min(best, Math.hypot(ax, ay))
      break
    }
    const [bx, by] = xy(path[i + 1])
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return best
}

/** Metres along a path from the point's closest spot on it to the end (the distance still to drive). */
export function remainingAlongPathM(p, path) {
  if (!isPoint(p) || !path?.length) return null
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180)
  const ky = 110540
  const seg = (a, b) => Math.hypot((b.lng - a.lng) * kx, (b.lat - a.lat) * ky)
  if (path.length === 1) return seg(p, path[0])
  // Closest segment, and how far along it the point projects.
  let best = { d: Infinity, i: 0, t: 0 }
  for (let i = 0; i < path.length - 1; i++) {
    const ax = (path[i].lng - p.lng) * kx
    const ay = (path[i].lat - p.lat) * ky
    const dx = (path[i + 1].lng - path[i].lng) * kx
    const dy = (path[i + 1].lat - path[i].lat) * ky
    const len2 = dx * dx + dy * dy
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
    const d = Math.hypot(ax + t * dx, ay + t * dy)
    if (d < best.d) best = { d, i, t }
  }
  let rest = seg(path[best.i], path[best.i + 1]) * (1 - best.t)
  for (let i = best.i + 1; i < path.length - 1; i++) rest += seg(path[i], path[i + 1])
  return rest
}

/** Total length of a path in metres. */
export function pathLengthM(path) {
  if (!path?.length) return 0
  return remainingAlongPathM(path[0], path) ?? 0
}

/**
 * Coordinates for a booking address: the ones sent with it, or the typed
 * address geocoded (undefined when unknown or maps are off).
 */
export async function addressLocation(address) {
  if (isPoint(address?.location)) return { lat: address.location.lat, lng: address.location.lng }
  const text = [address?.line, address?.area, address?.city, address?.pincode].filter(Boolean).join(', ')
  return (await geocode(text))?.location ?? undefined
}
