import { PermissionsAndroid, Platform } from '@/modules/app-kit/rn';
import Geolocation from '@/modules/app-kit/native/geolocation';
import { io, type Socket } from 'socket.io-client';
import { api, loadSession } from './client';
import { API_URL } from './config';

/**
 * Ambulance booking and live tracking for the User app (Phase 5),
 * against /api/v1/app/ambulance plus Socket.IO for instant updates.
 */

export type AmbulanceStatus = 'searching' | 'accepted' | 'arrived' | 'on_board' | 'reached' | 'completed' | 'cancelled' | 'no_driver';
export type LatLng = { lat: number; lng: number };

export type AmbulanceBooking = {
  id: string;
  code: string;
  status: AmbulanceStatus;
  /** Raised by the emergency button rather than the booking form. */
  emergency?: boolean;
  ambulanceType: string;
  ambulanceTypeName: string;
  pickup: { address: string; landmark?: string; location?: LatLng };
  hospital: { code?: string; name: string; address?: string; location?: LatLng };
  distanceKm?: number;
  /** Pickup → hospital by road. */
  tripRoute?: RouteInfo | null;
  /** The driver's current route (to the pickup, then to the hospital). */
  liveRoute?: (RouteInfo & { leg: 'to_pickup' | 'to_hospital'; computedAt: string }) | null;
  eta?: { minutes: number; distanceKm: number; at: string } | null;
  fare: { estimate: number; min: number; max: number; final?: number; breakdown?: { base: number; distance: number } };
  /** How the customer will pay: online in the app after the trip, or cash to the driver. */
  paymentMethod?: 'online' | 'cash';
  patient: { name?: string; condition?: string };
  driver: { name: string; plate?: string; vehicleModel?: string } | null;
  driverLocation: (LatLng & { heading?: number; at: string }) | null;
  payment: { status: 'due' | 'paid'; method?: 'online' | 'cash'; amount?: number; discount?: number } | null;
  cancelReason?: string;
  createdAt: string;
};

export type TypeEstimate = { id: string; name: string; short: string; note: string; estimate: number; min: number; max: number };
export type RouteInfo = { polyline: string | null; distanceMeters: number; durationSec: number; source: 'google' | 'estimate' };
export type DriverPosition = LatLng & { heading?: number | null; at: string; etaMinutes: number | null; distanceKm: number | null; leg?: 'to_pickup' | 'to_hospital' | null };
export type Estimate = { distanceKm: number | null; durationMinutes: number | null; route: RouteInfo | null; types: TypeEstimate[] };

export const ambulanceApi = {
  estimate: (hospital?: string, pickupLocation?: LatLng) =>
    api<{ data: Estimate }>('POST', '/app/ambulance/estimate', { hospital, pickupLocation }).then((r) => r.data),
  create: (body: {
    ambulanceType: string;
    hospital?: string;
    pickup: { address: string; landmark?: string; location?: LatLng };
    patient?: { name?: string; condition?: string };
    paymentMethod?: 'online' | 'cash';
  }) => api<{ data: AmbulanceBooking }>('POST', '/app/ambulance/bookings', body).then((r) => r.data),
  /**
   * The emergency button: no form, no choices. The server picks the ambulance
   * type and the nearest emergency hospital and alerts every free ambulance
   * near you at once. Tapping again returns the trip already running.
   */
  sos: (body: { location?: LatLng; address?: string; phone?: string }) =>
    api<{ data: AmbulanceBooking }>('POST', '/app/ambulance/sos', body).then((r) => r.data),
  list: () => api<{ data: AmbulanceBooking[] }>('GET', '/app/ambulance/bookings').then((r) => r.data),
  get: (id: string) => api<{ data: AmbulanceBooking }>('GET', `/app/ambulance/bookings/${id}`).then((r) => r.data),
  cancel: (id: string, reason = '') => api<{ data: AmbulanceBooking }>('POST', `/app/ambulance/bookings/${id}/cancel`, { reason }).then((r) => r.data),
  setPaymentMethod: (id: string, paymentMethod: 'online' | 'cash') =>
    api<{ data: AmbulanceBooking }>('PATCH', `/app/ambulance/bookings/${id}/payment-method`, { paymentMethod }).then((r) => r.data),
  retry: (id: string) => api<{ data: AmbulanceBooking }>('POST', `/app/ambulance/bookings/${id}/retry`).then((r) => r.data),
};

/* ------------------------------------------------------------- live */

let socket: Socket | null = null;

export function getUserSocket() {
  if (!socket) {
    socket = io(API_URL.replace(/\/api\/v1$/, ''), {
      path: '/api/socket.io',
      transports: ['websocket', 'polling'],
      auth: (cb) => {
        loadSession().then((s) => cb({ token: s?.accessToken }));
      },
    });
    // A refused connection usually means an expired token: refresh it through the API, then reconnect.
    socket.on('connect_error', () => {
      loadSession()
        .then((s) => (s ? api('GET', '/auth/me') : null))
        .catch(() => {});
    });
  }
  return socket;
}

export function disconnectUserSocket() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}

/**
 * Follows one booking: status changes and the driver's position.
 * Also polls every 10 s, so the screen stays right if the socket drops.
 * Returns a function that stops following.
 */
export function followBooking(id: string, onBooking: (b: AmbulanceBooking) => void, onDriver: (p: DriverPosition) => void) {
  const s = getUserSocket();
  const watch = () => s.emit('booking:watch', id);
  const handleBooking = (b: AmbulanceBooking) => {
    if (b.id === id) onBooking(b);
  };
  s.on('connect', watch);
  s.on('booking:update', handleBooking);
  s.on('driver:location', onDriver);
  if (s.connected) watch();
  const poll = setInterval(() => {
    ambulanceApi.get(id).then(onBooking).catch(() => {});
  }, 10000);
  ambulanceApi.get(id).then(onBooking).catch(() => {});
  return () => {
    clearInterval(poll);
    s.emit('booking:unwatch', id);
    s.off('connect', watch);
    s.off('booking:update', handleBooking);
    s.off('driver:location', onDriver);
  };
}

/* ---------------------------------------------------------------- GPS */

/**
 * A location fix for the emergency button. Never waits longer than `timeout` —
 * an SOS goes out with whatever we have, and the address fills in afterwards.
 */
export async function quickLocation(timeout = 2500): Promise<LatLng | null> {
  return Promise.race([
    currentLocation(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeout)),
  ]);
}

/** One location fix for the pickup point. Resolves null if refused or unavailable (booking still works). */
export async function currentLocation(): Promise<LatLng | null> {
  if (Platform.OS === 'android') {
    const ok = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION, {
      title: 'Use your location?',
      message: 'So the nearest ambulance reaches you. Your location is shared only with the driver on this trip.',
      buttonPositive: 'Allow',
    });
    if (ok !== PermissionsAndroid.RESULTS.GRANTED) return null;
  }
  return new Promise((resolve) => {
    Geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });
}

/** Rupees: "₹1,200". */
export const rupees = (n?: number) => (n == null ? '—' : `₹${n.toLocaleString('en-IN')}`);
