import { api } from './client';
import type { LatLng } from './ambulance';

/**
 * Lab tests, doctor consultations, blood requests and membership (/api/v1/app, Phase 9).
 */

/** "YYYY-MM-DD" in the phone's local time (toISOString would use UTC and can be a day off in India). */
export const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Address = { label?: string; line: string; area?: string; city: string; pincode?: string; location?: LatLng };
type Patient = { name: string; age?: number; gender?: string; relation?: string };
type Payment = { status: 'due' | 'paid'; method?: 'online' | 'cash'; amount?: number } | null;
type Step = { status: string; at: string; by?: string; note?: string };

/* ------------------------------------------------------------ lab */

export type LabStatus = 'booked' | 'agent_assigned' | 'sample_collected' | 'processing' | 'report_ready' | 'cancelled';
export type LabTotals = { items: number; mrp: number; memberDiscount: number; collectionFee: number; total: number };
export type LabBooking = {
  id: string;
  code: string;
  status: LabStatus;
  items: { test: string; name: string; price: number; preparation?: string }[];
  patient: Patient;
  slotDate: string;
  slotLabel: string;
  paymentMethod: 'online' | 'cash';
  totals: LabTotals;
  agent: { name: string; phone: string } | null;
  hasReport: boolean;
  reportNote: string;
  reportAt?: string;
  payment: Payment;
  cancelReason?: string;
  timeline: Step[];
  createdAt?: string;
};

export const labApi = {
  slots: (date: string) => api<{ data: { id: string; label: string; left: number }[] }>('GET', `/app/lab/slots?date=${date}`).then((r) => r.data),
  price: (items: string[]) => api<{ data: { totals: LabTotals } }>('POST', '/app/lab/price', { items }).then((r) => r.data.totals),
  create: (body: { items: string[]; slotDate: string; slot: string; patient: Patient; address: Address; paymentMethod: 'online' | 'cash' }) =>
    api<{ data: LabBooking }>('POST', '/app/lab/bookings', body).then((r) => r.data),
  list: () => api<{ data: LabBooking[] }>('GET', '/app/lab/bookings').then((r) => r.data),
  get: (id: string) => api<{ data: LabBooking }>('GET', `/app/lab/bookings/${id}`).then((r) => r.data),
  cancel: (id: string, reason = '') => api<{ data: LabBooking }>('POST', `/app/lab/bookings/${id}/cancel`, { reason }).then((r) => r.data),
  reportLink: (id: string) => api<{ data: { url: string } }>('GET', `/app/lab/bookings/${id}/report-link`).then((r) => r.data.url),
};

export const LAB_STEP: Record<LabStatus, { title: string; badge: string; step: number }> = {
  booked: { title: 'Booked — assigning a collection agent', badge: 'Scheduled', step: 0 },
  agent_assigned: { title: 'Collection agent assigned', badge: 'Scheduled', step: 1 },
  sample_collected: { title: 'Sample collected', badge: 'Sample collected', step: 2 },
  processing: { title: 'Testing in the lab', badge: 'Processing', step: 3 },
  report_ready: { title: 'Report ready', badge: 'Report ready', step: 4 },
  cancelled: { title: 'Booking cancelled', badge: 'Cancelled', step: -1 },
};

/* ------------------------------------------------------------ doctor */

export type SlotGroup = { name: string; slots: { time: string; taken: boolean }[] };
export type DoctorSlots = {
  doctor: { code: string; name: string; feeClinic: number; feeVideo: number; offersVideo: boolean; slotMinutes: number };
  groups: SlotGroup[];
  memberDiscount: { clinic: number; video: number };
};
export type Appointment = {
  id: string;
  code: string;
  status: 'booked' | 'completed' | 'no_show' | 'cancelled';
  doctor: { code: string; name: string; role?: string; clinic?: string; area?: string; city?: string };
  mode: 'clinic' | 'video';
  date: string;
  time: string;
  startAt: string;
  minutes: number;
  patient: Patient & { symptoms?: string };
  fee: number;
  memberDiscount: number;
  total: number;
  paymentMethod: 'online' | 'cash';
  payment: Payment;
  videoUrl?: string;
  videoOpensAt?: string;
  doctorNotes: string;
  createdAt?: string;
  cancelReason?: string;
};

export const doctorApi = {
  slots: (code: string, date: string) => api<{ data: DoctorSlots }>('GET', `/app/doctors/${code}/slots?date=${date}`).then((r) => r.data),
  book: (body: { doctor: string; mode: 'clinic' | 'video'; date: string; time: string; patient: Patient & { symptoms?: string }; paymentMethod: 'online' | 'cash' }) =>
    api<{ data: Appointment }>('POST', '/app/doctor/appointments', body).then((r) => r.data),
  list: () => api<{ data: Appointment[] }>('GET', '/app/doctor/appointments').then((r) => r.data),
  get: (id: string) => api<{ data: Appointment }>('GET', `/app/doctor/appointments/${id}`).then((r) => r.data),
  cancel: (id: string, reason = '') => api<{ data: Appointment }>('POST', `/app/doctor/appointments/${id}/cancel`, { reason }).then((r) => r.data),
};

/** "16:30" → "4:30 PM" */
export const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/* ------------------------------------------------------------ blood */

export type BloodRequest = {
  id: string;
  code: string;
  status: 'pending' | 'accepted' | 'declined' | 'collected' | 'cancelled';
  group: string;
  component: string;
  units: number;
  urgency: 'Critical' | 'Urgent' | 'Planned';
  bank: { code: string; name: string; area?: string; city?: string; phone?: string; address?: string };
  patient: string;
  hospital: string;
  reservedUntil?: string;
  bankNote: string;
  cancelReason?: string;
  createdAt?: string;
};

/** A bank's answer to one request. The server never sends how many units a bank holds. */
export type BankAnswer = {
  id: string;
  name: string;
  area?: string;
  city?: string;
  hours?: string;
  phone?: string;
  accepting?: boolean;
  components?: string[];
  hasGroup?: boolean;
  canSupply?: boolean;
};

export const bloodApi = {
  /** Asks the server, live, which banks can supply this group and number of units. */
  banks: (group: string, units: number) =>
    api<{ data: BankAnswer[] }>('GET', `/public/catalog/blood-banks?group=${encodeURIComponent(group)}&units=${units}`, undefined, false).then((r) => r.data),
  create: (body: { bank: string; group: string; component: string; units: number; urgency: string; patient: string; hospital: string; hasPrescription: boolean; contactPhone: string }) =>
    api<{ data: BloodRequest }>('POST', '/app/blood/requests', body).then((r) => r.data),
  list: () => api<{ data: BloodRequest[] }>('GET', '/app/blood/requests').then((r) => r.data),
  get: (id: string) => api<{ data: BloodRequest }>('GET', `/app/blood/requests/${id}`).then((r) => r.data),
  collected: (id: string) => api<{ data: BloodRequest }>('POST', `/app/blood/requests/${id}/collected`).then((r) => r.data),
  cancel: (id: string, reason = '') => api<{ data: BloodRequest }>('POST', `/app/blood/requests/${id}/cancel`, { reason }).then((r) => r.data),
};

export const APPT_BADGE: Record<Appointment['status'], string> = { booked: 'Confirmed', completed: 'Completed', no_show: 'Missed', cancelled: 'Cancelled' };

export const BLOOD_BADGE: Record<BloodRequest['status'], string> = { pending: 'Pending', accepted: 'Accepted', declined: 'Declined', collected: 'Completed', cancelled: 'Cancelled' };

/* ------------------------------------------------------------ membership */

export type Membership = {
  id: string;
  memberId: string;
  plan: { code: string; name: string; price: number; durationDays: number; familyMembers: number };
  status: 'pending' | 'active' | 'expired' | 'cancelled';
  startsAt?: string;
  validTill?: string;
  autoRenew: boolean;
  members: { name: string; relation?: string; age?: number }[];
};

export const membershipApi = {
  mine: () => api<{ data: { active: Membership | null; history: Membership[] } }>('GET', '/app/membership').then((r) => r.data),
  start: (plan: string, members: { name: string; relation?: string; age?: number }[], autoRenew = false) =>
    api<{ data: Membership }>('POST', '/app/membership', { plan, members, autoRenew }).then((r) => r.data),
  setAutoRenew: (autoRenew: boolean) => api<{ data: Membership }>('PATCH', '/app/membership/auto-renew', { autoRenew }).then((r) => r.data),
};
