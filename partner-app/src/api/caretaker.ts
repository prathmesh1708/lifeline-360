import { api } from './client';
import { alertLocationOff, getLocation } from './location';
import type { Booking, BookingStatus, WeeklySchedule } from '../store/types';

/**
 * Caretaker endpoints (/api/v1/partner/caretaker, Phase 8): the Available
 * switch, weekly schedule / leave / services, and booking requests and shifts.
 */

type LatLng = { lat: number; lng: number };

export type ServerBooking = {
  id: string;
  code: string;
  status: 'searching' | 'requested' | 'accepted' | 'on_the_way' | 'in_progress' | 'completed' | 'cancelled' | 'no_caretaker';
  service: { code: string; name: string };
  package: { code: string; label: string; price: number; note?: string };
  hours: number;
  days: number;
  startAt: string;
  careNotes: string[];
  amount: number;
  tasks: { id: string; label: string; time: string; done: boolean; doneAt?: string }[];
  shiftNotes: string;
  startedAt?: string;
  completedAt?: string;
  cancelReason?: string;
  createdAt: string;
  patient: { name?: string; age?: number; gender?: string; condition?: string };
  familyName: string;
  familyRelation: string;
  address: { line?: string; area?: string; city?: string; pincode?: string; location?: LatLng };
  distanceKm: number | null;
  respondBy: string | null;
  payout: number | null;
  checkInDistanceM: number | null;
  rating: { stars: number; text: string; at: string } | null;
  paymentMethod: 'cash' | 'online';
};

const t = (v?: string | null) => (v ? Date.parse(v) : undefined);

const STATUS: Record<ServerBooking['status'], BookingStatus> = {
  searching: 'declined', // passed to someone else
  requested: 'requested',
  accepted: 'accepted',
  on_the_way: 'on_the_way',
  in_progress: 'in_progress',
  completed: 'completed',
  cancelled: 'declined',
  no_caretaker: 'declined',
};

export function bookingFromServer(b: ServerBooking): Booking & { location?: LatLng; paymentMethod?: 'cash' | 'online'; ratingText?: string } {
  return {
    id: b.id,
    code: b.code,
    patientName: b.patient.name || 'Patient',
    patientAge: b.patient.age ?? 0,
    patientGender: b.patient.gender === 'Male' ? 'Male' : 'Female',
    condition: b.patient.condition || '',
    serviceId: b.service.code,
    serviceName: b.service.name,
    packageLabel: b.package.label,
    startAt: t(b.startAt) ?? Date.now(),
    hours: b.hours,
    address: [b.address.line, b.address.area, b.address.city, b.address.pincode].filter(Boolean).join(', '),
    area: b.address.area || b.address.city || '',
    distanceKm: b.distanceKm ?? 0,
    familyName: b.familyName,
    familyRelation: b.familyRelation,
    careNotes: b.careNotes,
    tasks: b.tasks.map((x) => ({ id: x.id, label: x.label, time: x.time, done: x.done, doneAt: t(x.doneAt) })),
    amount: b.amount,
    payout: b.payout ?? b.amount,
    status: STATUS[b.status],
    requestedAt: t(b.createdAt) ?? Date.now(),
    respondBy: t(b.respondBy) ?? 0,
    seen: b.status !== 'requested',
    checkInDistanceM: b.checkInDistanceM ?? undefined,
    startedAt: t(b.startedAt),
    completedAt: t(b.completedAt),
    notes: b.shiftNotes,
    completionOtp: '', // checked by the server
    declineReason: b.status === 'cancelled' ? b.cancelReason || 'Cancelled by the family' : b.status === 'searching' || b.status === 'no_caretaker' ? 'Passed to another caretaker' : undefined,
    rating: b.rating?.stars,
    ratingText: b.rating?.text,
    location: b.address.location,
    paymentMethod: b.paymentMethod,
  };
}

export type CaretakerState = { available: boolean; schedule: Partial<WeeklySchedule>; leaveDates: string[]; services: string[]; catalog?: CatalogService[]; rating: number | null; reviews: number };
/** A nursing service from the admin catalogue (code, name, first package). */
export type CatalogService = { id: string; name: string; unit: string; rate: number; share?: number };

const one = (r: { data: ServerBooking }) => bookingFromServer(r.data);

export const caretakerApi = {
  state: () => api<{ data: CaretakerState }>('GET', '/partner/caretaker/state').then((r) => r.data),
  /** Going online also sends a GPS fix, so the server can match nearby bookings by distance. */
  setAvailable: async (available: boolean) => {
    const location = available ? await currentLocation() : null;
    return api<{ data: { available: boolean } }>('POST', '/partner/caretaker/available', { available, ...(location ? { location } : {}) }).then((r) => r.data);
  },
  setAvailability: (body: { schedule?: WeeklySchedule; leaveDates?: string[]; services?: string[] }) => api('PUT', '/partner/caretaker/availability', body),
  bookings: () => api<{ data: ServerBooking[] }>('GET', '/partner/caretaker/bookings').then((r) => r.data.map(bookingFromServer)),
  accept: (id: string) => api<{ data: ServerBooking }>('POST', `/partner/caretaker/bookings/${id}/accept`).then(one),
  decline: (id: string, reason: string) => api('POST', `/partner/caretaker/bookings/${id}/decline`, { reason }),
  travel: (id: string) => api<{ data: ServerBooking }>('POST', `/partner/caretaker/bookings/${id}/travel`).then(one),
  checkIn: (id: string, location?: LatLng | null) => api<{ data: ServerBooking }>('POST', `/partner/caretaker/bookings/${id}/check-in`, { location: location ?? undefined }).then(one),
  shift: (id: string, body: { taskId?: string; done?: boolean; notes?: string }) => api<{ data: ServerBooking }>('POST', `/partner/caretaker/bookings/${id}/shift`, body).then(one),
  complete: (id: string, otp: string, cashCollected?: boolean) => api<{ data: ServerBooking }>('POST', `/partner/caretaker/bookings/${id}/complete`, { otp, cashCollected }).then(one),
};

/** One GPS fix. Resolves null when location is refused or off, after offering to turn it on. */
export async function currentLocation(): Promise<LatLng | null> {
  const r = await getLocation({ precise: true });
  if (r.status !== 'ok') alertLocationOff(r.status, 'We use it to send you work near you and to confirm you have reached the address.');
  return r.point;
}

/** Straight-line metres between two points (shown before checking in; the server makes the final check). */
export function metersBetween(a?: LatLng | null, b?: LatLng | null): number | null {
  if (!a || !b) return null;
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
