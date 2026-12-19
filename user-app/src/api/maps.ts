import { api } from './client';

/** Google Maps through the backend (/api/v1/maps): the key stays on the server. */

export type LatLng = { lat: number; lng: number };
export type Place = {
  placeId?: string;
  name?: string;
  formattedAddress: string;
  location: LatLng;
  line: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
};
export type Suggestion = { placeId: string; text: string; main: string; secondary: string; distanceKm?: number | null };

export type RoadRoute = { polyline: string | null; distanceMeters: number; durationSec: number; source: 'google' | 'estimate' };

/** Opens Google Maps: directions to a point, or the place itself. */
export const directionsUrl = (to: LatLng) => `https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lng}`;
export const placeUrl = (s: Suggestion) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.text || s.main)}&query_place_id=${s.placeId}`;

export const mapsApi = {
  reverseGeocode: (location: LatLng) => api<{ data: Place | null }>('POST', '/maps/reverse-geocode', { location }).then((r) => r.data),
  geocode: (address: string) => api<{ data: Place | null }>('POST', '/maps/geocode', { address }).then((r) => r.data),
  /** `kind: 'hospital'` returns only hospitals; `near` ranks results around it and adds each one's distance. */
  autocomplete: (input: string, sessionToken?: string, near?: LatLng, kind?: 'hospital') =>
    api<{ data: Suggestion[] }>('POST', '/maps/autocomplete', { input, sessionToken, near, kind }).then((r) => r.data),
  /** Hospitals around a point on Google, nearest first. */
  hospitals: (location: LatLng) => api<{ data: Suggestion[] }>('POST', '/maps/hospitals', { location }).then((r) => r.data),
  /** The road between two points; `polyline` is null when only an estimate is available. */
  route: (from: LatLng, to: LatLng) => api<{ data: RoadRoute | null }>('POST', '/maps/route', { from, to }).then((r) => r.data),
  place: (placeId: string, sessionToken?: string) => api<{ data: Place | null }>('POST', '/maps/place', { placeId, sessionToken }).then((r) => r.data),
};

/** Groups one search's keystrokes + the final pick into a single billed Places session. */
export const newSessionToken = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
