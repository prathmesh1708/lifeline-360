import * as maps from '../services/maps.service.js'

/** POST /api/v1/maps/autocomplete { input, sessionToken?, near?, kind? } → suggestions */
export async function autocomplete(req, res) {
  const { input, sessionToken, near, kind } = req.body
  res.json({
    success: true,
    data: await maps.autocomplete(input, { sessionToken, near, kind }),
  })
}

/** POST /api/v1/maps/place { placeId, sessionToken? } → address + location */
export async function place(req, res) {
  res.json({
    success: true,
    data: await maps.placeDetails(req.body.placeId, {
      sessionToken: req.body.sessionToken,
    }),
  })
}

/** POST /api/v1/maps/geocode { address } */
export async function geocode(req, res) {
  res.json({ success: true, data: await maps.geocode(req.body.address) })
}

/** POST /api/v1/maps/reverse-geocode { location } */
export async function reverseGeocode(req, res) {
  res.json({ success: true, data: await maps.reverseGeocode(req.body.location) })
}

/** POST /api/v1/maps/hospitals { location } → hospitals around it on Google, nearest first */
export async function nearbyHospitals(req, res) {
  res.json({ success: true, data: await maps.nearbyHospitals(req.body.location) })
}

/** POST /api/v1/maps/route { from, to } → { polyline, distanceMeters, durationSec, source } */
export async function route(req, res) {
  res.json({ success: true, data: await maps.computeRoute(req.body.from, req.body.to) })
}
