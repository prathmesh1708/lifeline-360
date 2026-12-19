import { api } from './client';

/**
 * Medicine delivery riders (/api/v1/delivery). A rider signs in to the Driver
 * app with their own login; packed medicine orders near the pharmacy are
 * offered to them one at a time, like ambulance requests are to drivers.
 */

export type DeliveryStatus = 'searching' | 'offered' | 'assigned' | 'picked_up' | 'delivered' | 'no_rider' | 'cancelled';

type Point = { lat: number; lng: number } | null | undefined;

/** One delivery as the rider sees it. Never carries the customer's code or phone. */
export type DeliveryJob = {
  id: string;
  code: string; // LL-D-12345
  /** The order to ask the pharmacy for (LL-M-12345). */
  orderCode: string | null;
  status: DeliveryStatus;
  paymentMethod: 'cod' | 'online';
  pickup: { name?: string; area?: string; line?: string; phone?: string; location?: Point };
  drop: { line?: string; area?: string; city?: string; pincode?: string; location?: Point };
  /** Cash to take at the door; 0 when the customer pays in the app. */
  collectAmount: number;
  /** The order's delivery fee. */
  deliveryFee: number;
  /** What the rider actually keeps: the fee less Lifeline's cut (set in Admin → Pricing & commission). */
  earning: number;
  acceptBy: string | null;
  distanceKm: number | null;
  etaMinutes: number | null;
  pickedUpAt: string | null;
};

/** An offer on screen: the job plus its countdown. */
export type DeliveryOffer = DeliveryJob & { offer: { expiresAt: string; seconds: number } };

export type DeliveryState = {
  presence: { online: boolean; onlineSince: string | null; location: Point; locationAt: string | null };
  offer: DeliveryOffer | null;
  job: DeliveryJob | null;
};

export type RiderNotice = {
  id: string;
  title: string;
  body: string;
  service?: string;
  ref?: { id?: string; code?: string };
  read: boolean;
  createdAt: string;
};

export const deliveryApi = {
  state: () => api<{ data: DeliveryState }>('GET', '/delivery/state').then((r) => r.data),
  setOnline: (online: boolean) => api('POST', '/delivery/status', { online }),
  sendLocation: (loc: { lat: number; lng: number; heading?: number; accuracy?: number }) => api('POST', '/delivery/location', loc),
  accept: (id: string) => api<{ data: DeliveryJob }>('POST', `/delivery/offers/${id}/accept`).then((r) => r.data),
  decline: (id: string, reason = '') => api('POST', `/delivery/offers/${id}/decline`, { reason }),
  pickup: (id: string) => api<{ data: DeliveryJob }>('POST', `/delivery/jobs/${id}/pickup`).then((r) => r.data),
  /** Closes the delivery with the 4-digit code the customer reads out. */
  delivered: (id: string, body: { otp: string; cashCollected?: boolean }) =>
    api<{ data: DeliveryJob }>('POST', `/delivery/jobs/${id}/delivered`, body).then((r) => r.data),
  jobs: () => api<{ data: DeliveryJob[] }>('GET', '/delivery/jobs').then((r) => r.data),
  notifications: () => api<{ data: RiderNotice[]; meta: { unread: number } }>('GET', '/me/notifications'),
  markNotificationsRead: (ids?: string[]) => api('POST', '/me/notifications/read', ids ? { ids } : {}),
};

/** "bike" → "Bike", for the vehicle line on the rider's profile. */
export const vehicleKindLabel = (kind?: string) => (kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : '');
