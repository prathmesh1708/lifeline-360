import type { PartnerState as ServerKyc } from '../api/partner';

export type PartnerRole = 'vendor' | 'caretaker';

export type KycStatus = 'missing' | 'pending' | 'approved' | 'rejected';

export interface PartnerSession {
  phone: string;
  isLoggedIn: boolean;
  role: PartnerRole | null;
  detailsDone: boolean;
  kycStatus: KycStatus;
}

export interface KycDocumentItem {
  id: string;
  title: string;
  description: string;
  numberLabel?: string;
  needsExpiry?: boolean;
  status: KycStatus;
  docNumber?: string;
  expiryDate?: string;
  uploadedAt?: number;
}

export interface BankAccount {
  bank: string;
  holder: string;
  last4: string;
  ifsc: string;
}

export interface VendorProfile {
  storeName: string;
  ownerName: string;
  pharmacistName: string;
  pharmacistReg: string;
  drugLicence: string;
  gstin: string;
  address: string;
  area: string;
  city: string;
  pincode: string;
  opensAt: string;
  closesAt: string;
  deliveryRadiusKm: number;
  rating: number;
  bank: BankAccount;
}

export interface CaretakerProfile {
  fullName: string;
  title: string;
  councilReg: string;
  experienceYears: number;
  languages: string[];
  skills: string[];
  bio: string;
  area: string;
  city: string;
  bank: BankAccount;
}

/* ------------------------------------------------------------ Vendor */

export interface Category {
  id: string;
  label: string;
  hidden: boolean;
}

export interface Medicine {
  id: string;
  name: string;
  maker: string;
  category: string;
  pack: string;
  mrp: number;
  price: number;
  stock: number;
  lowStockAt: number;
  rx: boolean;
  inStock: boolean;
  /** Added by this pharmacy; customers see it once Lifeline 360 approves it. */
  pending?: boolean;
  /** Lifeline (the admin) sets this price; the pharmacy only manages stock. */
  priceLocked?: boolean;
}

export interface OrderItem {
  medId: string;
  name: string;
  pack: string;
  qty: number;
  price: number;
  rx: boolean;
  packed: boolean;
  unavailable: boolean;
  substitute?: string;
}

/**
 * new → packing → ready → completed. Prescription orders go new → quote_sent → packing.
 * rejected covers both a vendor rejection and a missed acceptance window.
 */
export type OrderStatus = 'new' | 'quote_sent' | 'packing' | 'ready' | 'completed' | 'rejected';

export interface Rider {
  name: string;
  phone: string;
  vehicle: string;
}

export interface Prescription {
  doctor: string;
  clinic: string;
  date: string;
  lines: string[];
  /** Photo uploaded by the customer (server orders); needs the sign-in token. */
  imageUrl?: string;
  /** What the server read off the photo (AI): pending while reading, lines once done. */
  readStatus?: 'pending' | 'done' | 'failed' | 'off';
  read?: RxReadLine[];
}

/** One medicine read off a prescription and matched to the catalogue (a suggestion: the pharmacist confirms). */
export interface RxReadLine {
  text: string;
  dosage: string;
  days: number;
  qty: number;
  confidence: number;
  status: 'matched' | 'suggested' | 'unmatched';
  medicine?: string;
  name?: string;
  alternatives: string[];
}

export interface VendorOrder {
  id: string;
  code: string;
  customerName: string;
  customerArea: string;
  address: string;
  distanceKm: number;
  placedAt: number;
  acceptBy: number;
  status: OrderStatus;
  items: OrderItem[];
  prescription?: Prescription;
  payment: 'Paid online' | 'Cash on delivery';
  deliveryFee: number;
  seen: boolean;
  quoteSentAt?: number;
  readyAt?: number;
  rider?: Rider;
  /** A Lifeline rider has collected it: the counter has nothing left to do. */
  riderHasIt?: boolean;
  handoverOtp: string;
  completedAt?: number;
  rejectReason?: string;
  /** Set by the server on delivery. */
  serverCommission?: number;
  serverCommissionPercent?: number;
  /** What the pharmacy earns, from the server (excludes the delivery fee when a Lifeline rider delivered). */
  serverVendorShare?: number;
}

/* --------------------------------------------------------- Caretaker */

export type BookingStatus =
  | 'requested'
  | 'accepted'
  | 'on_the_way'
  | 'in_progress'
  | 'completed'
  | 'declined';

export interface CareTask {
  id: string;
  label: string;
  time: string;
  done: boolean;
  doneAt?: number;
}

export interface Review {
  id: string;
  name: string;
  stars: number;
  text: string;
  at: number;
  service: string;
}

export interface Booking {
  id: string;
  code: string;
  patientName: string;
  patientAge: number;
  patientGender: 'Male' | 'Female';
  condition: string;
  serviceId: string;
  serviceName: string;
  packageLabel: string;
  startAt: number;
  hours: number;
  address: string;
  area: string;
  distanceKm: number;
  familyName: string;
  familyRelation: string;
  careNotes: string[];
  tasks: CareTask[];
  /** What the family pays (the admin's price). */
  amount: number;
  /** What the caretaker takes home after the Lifeline fee. */
  payout: number;
  status: BookingStatus;
  requestedAt: number;
  respondBy: number;
  seen: boolean;
  checkInDistanceM?: number;
  startedAt?: number;
  completedAt?: number;
  notes: string;
  completionOtp: string;
  declineReason?: string;
  rating?: number;
  /** Server bookings (Phase 8). */
  ratingText?: string;
  location?: { lat: number; lng: number };
  paymentMethod?: 'cash' | 'online';
}

export type SlotKey = 'morning' | 'afternoon' | 'night';
export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type WeeklySchedule = Record<DayKey, SlotKey[]>;

export interface CareService {
  id: string;
  name: string;
  unit: string;
  /** What families pay: the admin's price. */
  rate: number;
  /** What the caretaker takes home from it. */
  share?: number;
  enabled: boolean;
}

/* ------------------------------------------------------------ Shared */

export interface LedgerEntry {
  id: string;
  ref: string;
  title: string;
  at: number;
  gross: number;
  commission: number;
  /** Positive for credits, negative for payouts and cash already collected. */
  net: number;
  kind: 'order' | 'booking' | 'incentive' | 'payout' | 'cash' | 'adjustment';
}

export interface AppNotification {
  id: string;
  title: string;
  text: string;
  at: number;
  read: boolean;
  role: PartnerRole | 'all';
}

export interface Settings {
  alertVibration: boolean;
  keepAwake: boolean;
  orderAcceptMinutes: number;
}

export interface PartnerState {
  session: PartnerSession;
  vendorProfile: VendorProfile;
  caretakerProfile: CaretakerProfile;
  documents: Record<PartnerRole, KycDocumentItem[]>;
  approvedAt?: number;
  /** Onboarding state from the server (Phase 4); the fields above are kept in step with it. */
  kyc?: ServerKyc | null;

  isStoreOpen: boolean;
  orders: VendorOrder[];
  catalogue: Medicine[];
  categories: Category[];

  isAvailable: boolean;
  bookings: Booking[];
  schedule: WeeklySchedule;
  leaveDates: string[];
  services: CareService[];
  reviews: Review[];

  /** Earnings as the server has them (GET /partner/earnings); empty until the first sync. */
  ledger: Record<PartnerRole, LedgerEntry[]>;
  /** What Lifeline owes this partner. Below zero: they hold more cash than they have earned. */
  balance: number;
  /** Payouts finance has started but not sent yet. */
  pendingPayouts: number;
  /** Lifeline's fee on the next job, set by the admin. Null until the first sync. */
  commissionPercent: number | null;
  notifications: AppNotification[];
  settings: Settings;

  /** When the simulator next creates an order or a booking request (0 = not scheduled). */
  nextArrivalAt: number;
  arrivals: number;
}
