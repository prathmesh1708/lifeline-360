import Geolocation from '@/modules/app-kit/native/geolocation';
import { io, type Socket } from 'socket.io-client';
import { api, loadSession } from './client';
import { API_URL } from './config';
import { alertLocationOff, askPermission } from './location';
import type { EmergencyRequest, TripRecord } from '../data/sampleData';

/**
 * Live dispatch for the Driver app (Phase 5): availability, GPS, offers and
 * trip stages against /api/v1/driver, plus the Socket.IO connection that
 * delivers new requests instantly.
 */

export type ServerTripStatus = 'searching' | 'accepted' | 'arrived' | 'on_board' | 'reached' | 'completed' | 'cancelled' | 'no_driver';

/** A booking as the driver sees it (no customer phone number). */
export type ServerTrip = {
  id: string;
  code: string;
  status: ServerTripStatus;
  ambulanceType: string;
  ambulanceTypeName: string;
  pickup: { address: string; landmark?: string; location?: { lat: number; lng: number } };
  hospital: { code?: string; name: string; address?: string; location?: { lat: number; lng: number } };
  distanceKm?: number;
  fare: { estimate: number; final?: number; driverShare: number; commissionPercent?: number; breakdown?: { base: number; distance: number } };
  /** How the customer chose to pay (they can switch until it's paid). */
  paymentMethod?: 'online' | 'cash';
  payment?: { status: 'due' | 'paid'; method?: 'online' | 'cash'; amount?: number } | null;
  patient: { name?: string; age?: number; gender?: string; condition?: string };
  paymentCollected?: boolean;
  createdAt: string;
  timeline?: { status: string; at: string }[];
  offer?: { expiresAt: string; seconds: number; distanceToPickupKm: number | null; etaMinutes: number | null; sos?: boolean };
  /** Raised by the customer's emergency button rather than the booking form. */
  emergency?: boolean;
  tripRoute?: RouteInfo | null;
  liveRoute?: (RouteInfo & { leg: 'to_pickup' | 'to_hospital' }) | null;
  /** ETA to the current target from the live route. */
  eta?: { minutes: number; distanceKm: number } | null;
};

export type RouteInfo = { polyline: string | null; distanceMeters: number; durationSec: number; source: 'google' | 'estimate' };
/** `trip:progress` — the server's ETA after each GPS fix. */
export type TripProgress = { id: string; lat: number; lng: number; etaMinutes: number | null; distanceKm: number | null; leg: 'to_pickup' | 'to_hospital' | null };

export const driverApi = {
  state: () => api<{ data: { presence: { online: boolean; onlineSince: string | null }; offer: ServerTrip | null; trip: ServerTrip | null } }>('GET', '/driver/state').then((r) => r.data),
  setOnline: (online: boolean) => api('POST', '/driver/status', { online }),
  sendLocation: (loc: { lat: number; lng: number; heading?: number; accuracy?: number }) => api('POST', '/driver/location', loc),
  accept: (id: string) => api<{ data: ServerTrip }>('POST', `/driver/offers/${id}/accept`).then((r) => r.data),
  decline: (id: string, reason?: string) => api('POST', `/driver/offers/${id}/decline`, { reason: reason || '' }),
  /** An SOS leaves with the nearest emergency hospital; set the real destination once you know. */
  setHospital: (id: string, hospital: string) => api<{ data: ServerTrip }>('POST', `/driver/trips/${id}/hospital`, { hospital }).then((r) => r.data),
  advance: (id: string, paymentCollected?: boolean) =>
    api<{ data: ServerTrip }>('POST', `/driver/trips/${id}/advance`, paymentCollected === undefined ? {} : { paymentCollected }).then((r) => r.data),
  trips: () => api<{ data: ServerTrip[] }>('GET', '/driver/trips').then((r) => r.data),
};

/* -------------------------------------------------------------- mapping */

const SEVERITY: Record<string, EmergencyRequest['severity']> = { icu: 'Critical', als: 'Severe' };

/** Server offer/trip → the EmergencyRequest the request and trip screens already render. */
export function toEmergencyRequest(t: ServerTrip): EmergencyRequest {
  return {
    id: t.id,
    bookingCode: t.code,
    severity: t.emergency ? 'Critical' : SEVERITY[t.ambulanceType] ?? 'Urgent',
    patientName: t.patient?.name || 'Patient',
    patientAge: t.patient?.age ?? 0,
    patientGender: t.patient?.gender === 'Female' ? 'Female' : 'Male',
    condition: t.patient?.condition || 'Not specified',
    pickupAddress: t.pickup?.address || '',
    pickupLandmark: t.pickup?.landmark || '',
    distanceKm: t.offer?.distanceToPickupKm ?? 0,
    etaMinutes: t.offer?.etaMinutes ?? 0,
    hospitalName: t.hospital?.name || '',
    hospitalAddress: t.hospital?.address || '',
    hospitalDistanceKm: t.distanceKm ?? 0,
    estimatedFare: t.fare?.estimate ?? 0,
    driverShare: t.fare?.driverShare,
    commissionPercent: t.fare?.commissionPercent,
    fareBreakdown: t.fare?.breakdown,
    paymentMethod: t.paymentMethod ?? 'cash',
    serviceType: t.ambulanceTypeName || t.ambulanceType,
    createdAt: Date.parse(t.createdAt) || Date.now(),
    expiresAt: t.offer?.expiresAt ? Date.parse(t.offer.expiresAt) : undefined,
    sos: Boolean(t.offer?.sos || t.emergency),
    pickupLocation: t.pickup?.location,
    hospitalLocation: t.hospital?.location,
    tripRoute: t.tripRoute?.polyline ?? null,
    liveRoute: t.liveRoute
      ? { leg: t.liveRoute.leg, polyline: t.liveRoute.polyline, distanceKm: t.liveRoute.distanceMeters / 1000, minutes: Math.max(1, Math.round(t.liveRoute.durationSec / 60)) }
      : null,
  };
}

/** Server status → the app's trip stage. */
export const STAGE_FOR_STATUS = {
  accepted: 'TO_PICKUP',
  arrived: 'ARRIVED',
  on_board: 'TO_HOSPITAL',
  reached: 'REACHED',
} as const;

const dateLabel = (iso: string) => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `Today, ${time}` : `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${time}`;
};

/** Finished trip → the TripRecord the history and earnings screens use. */
export function toTripRecord(t: ServerTrip): TripRecord {
  const start = Date.parse(t.timeline?.find((x) => x.status === 'accepted')?.at || t.createdAt);
  const end = Date.parse(t.timeline?.[t.timeline.length - 1]?.at || t.createdAt);
  return {
    id: t.id,
    bookingCode: t.code,
    date: dateLabel(t.createdAt),
    patientName: t.patient?.name || 'Patient',
    pickup: t.pickup?.address || '',
    destination: t.hospital?.name || '',
    fare: t.fare?.estimate ?? 0,
    driverShare: t.status === 'completed' ? t.fare?.driverShare ?? 0 : 0,
    distanceKm: t.distanceKm ?? 0,
    durationMins: Math.max(1, Math.round((end - start) / 60000)),
    status: t.status === 'completed' ? 'completed' : 'cancelled',
    serviceType: t.ambulanceTypeName || t.ambulanceType,
    paymentMode: (t.payment?.method ?? (t.paymentCollected ? 'cash' : t.paymentMethod)) === 'cash' ? 'Cash' : 'Online',
    paymentStatus: t.payment?.status === 'paid' ? 'paid' : 'due',
    commissionPercent: t.fare?.commissionPercent,
    fareBreakdown: t.fare?.breakdown,
  };
}

/* -------------------------------------------------------------- socket */

let socket: Socket | null = null;

/** Connects once; re-authenticates with the latest token on every reconnect. */
export function connectLive(handlers: Record<string, (data: any) => void>) {
  if (socket) {
    socket.removeAllListeners();
  } else {
    socket = io(API_URL.replace(/\/api\/v1$/, ''), {
      path: '/api/socket.io',
      transports: ['websocket', 'polling'],
      auth: (cb) => {
        loadSession().then((s) => cb({ token: s?.accessToken }));
      },
      reconnectionDelayMax: 10000,
    });
  }
  for (const [event, fn] of Object.entries(handlers)) socket.on(event, fn);
  // An expired token is refused at connect; refresh it through any API call, then retry.
  // /auth/me works for both Driver-app logins (ambulance and medicine delivery).
  socket.on('connect_error', () => {
    loadSession()
      .then((s) => (s ? api('GET', '/auth/me') : null))
      .catch(() => {});
  });
  return socket;
}

export function disconnectLive() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}

/* ----------------------------------------------------------------- GPS */

let watchId: number | null = null;
let lastSent = 0;

type Loc = { lat: number; lng: number; heading?: number; accuracy?: number };
/** Where a GPS fix goes when the socket is down. Riders post to /delivery/location instead. */
let sendOverRest: (loc: Loc) => Promise<unknown> = (loc) => driverApi.sendLocation(loc);
export function setLocationSender(fn: (loc: Loc) => Promise<unknown>) {
  sendOverRest = fn;
}

/** GPS stopped while online: tell the driver (at most every 2 minutes), or requests quietly stop coming. */
let lastGpsAlert = 0;
function onGpsError(err: { code?: number; message?: string }) {
  console.warn('[gps]', err.message);
  if (err.code === 3 || Date.now() - lastGpsAlert < 120000) return; // 3 = slow fix, the watch keeps trying
  lastGpsAlert = Date.now();
  alertLocationOff(err.code === 1 ? 'blocked' : 'off', 'You are online, but we can’t see where you are. Requests near you won’t reach you until location is on.');
}

/** The driver's own position, for the trip map (every fix, not throttled). */
export type OwnPosition = { lat: number; lng: number; heading?: number };
const ownListeners = new Set<(p: OwnPosition) => void>();
let lastOwn: OwnPosition | null = null;
export function onOwnLocation(fn: (p: OwnPosition) => void) {
  ownListeners.add(fn);
  if (lastOwn) fn(lastOwn);
  return () => {
    ownListeners.delete(fn);
  };
}

const publishLocation = (pos: any) => {
  const h = pos.coords.heading;
  lastOwn = { lat: pos.coords.latitude, lng: pos.coords.longitude, heading: Number.isFinite(h) && h >= 0 ? h : lastOwn?.heading };
  ownListeners.forEach((fn) => fn(lastOwn!));
  if (Date.now() - lastSent < 4000) return;
  lastSent = Date.now();
  const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, heading: pos.coords.heading ?? undefined, accuracy: pos.coords.accuracy ?? undefined };
  if (socket?.connected) socket.emit('driver:location', loc);
  else sendOverRest(loc).catch(() => {});
};

/**
 * Starts sending GPS every few seconds (over the socket, falling back to REST).
 * Returns false if the driver refused location access.
 */
export async function startLocation(): Promise<boolean> {
  if (watchId != null) return true;
  const allowed = await askPermission(true, 'to receive requests near you');
  if (allowed !== 'ok') {
    lastGpsAlert = Date.now();
    alertLocationOff(allowed, 'Lifeline 360 needs your location while you are online, so requests near you can reach you.', () => {
      askPermission(true, 'to receive requests near you');
    });
    return false;
  }
  Geolocation.getCurrentPosition(publishLocation, () => {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  watchId = Geolocation.watchPosition(
    publishLocation,
    onGpsError,
    { enableHighAccuracy: true, distanceFilter: 20, interval: 5000, fastestInterval: 3000 },
  );
  return true;
}

export function stopLocation() {
  if (watchId != null) Geolocation.clearWatch(watchId);
  watchId = null;
}
