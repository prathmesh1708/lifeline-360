import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadSession, setSessionExpiredHandler } from '../api/client';
import { errorText, isoToDmy, type PartnerState as ServerKyc } from '../api/partner';
import { mergeCategories, vendorApi, type ItemEdit } from '../api/vendor';
import { caretakerApi } from '../api/caretaker';
import { earningsApi, ledgerFromServer, type ServerEarnings } from '../api/earnings';
import { meApi } from '../api/me';
import { initPush, stopPush } from '../api/push';
import {
  CARE_SERVICES,
  CARETAKER_PROFILE,
  CATALOGUE,
  CATEGORIES,
  DOCUMENTS,
  RIDERS,
  SCHEDULE,
  SLOTS,
  VENDOR_PROFILE,
  makeOrder,
  makeRequest,
} from '../data/seed';
import { isoDate, startOfDay } from '../ui/utils/format';
import {
  AppNotification,
  BankAccount,
  Booking,
  CaretakerProfile,
  DayKey,
  KycDocumentItem,
  LedgerEntry,
  Medicine,
  OrderItem,
  PartnerRole,
  PartnerSession,
  PartnerState,
  Settings,
  SlotKey,
  VendorOrder,
  VendorProfile,
  WeeklySchedule,
} from './types';

export const PARTNER_STORAGE_KEY = '@lifeline360_partner_store_v2';

const SEC = 1000;
/** Demo timings. */
export const DEMO = {
  firstArrival: 8 * SEC,
  arrivalGap: 45 * SEC,
  quoteConfirm: 8 * SEC,
  riderAssign: 5 * SEC,
  ratingAfter: 20 * SEC,
};

const DAY_KEYS: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const dayKeyOf = (at: number): DayKey => DAY_KEYS[new Date(at).getDay()];

export function initialState(now: number): PartnerState {
  return {
    session: { phone: '', isLoggedIn: false, role: null, detailsDone: false, kycStatus: 'missing' },
    vendorProfile: VENDOR_PROFILE,
    caretakerProfile: CARETAKER_PROFILE,
    documents: DOCUMENTS,
    isStoreOpen: true,
    orders: [],
    catalogue: CATALOGUE,
    categories: CATEGORIES,
    isAvailable: true,
    bookings: [],
    schedule: SCHEDULE,
    leaveDates: [],
    services: CARE_SERVICES,
    reviews: [],
    ledger: { vendor: [], caretaker: [] },
    balance: 0,
    pendingPayouts: 0,
    commissionPercent: null,
    notifications: [],
    settings: { alertVibration: true, keepAwake: true, orderAcceptMinutes: 3 },
    nextArrivalAt: 0,
    arrivals: 0,
  };
}

/* ----------------------------------------------------------- Derived values */

export const orderTotal = (o: Pick<VendorOrder, 'items' | 'deliveryFee'>) =>
  o.items.filter((i) => !i.unavailable).reduce((s, i) => s + i.qty * i.price, 0) + o.deliveryFee;

export const isLowStock = (m: Medicine) => m.inStock && m.stock <= m.lowStockAt;

/** Work done (a sale or a shift), as opposed to money moving: payouts, cash already in hand, adjustments. */
export const isEarning = (e: LedgerEntry) => e.kind === 'order' || e.kind === 'booking' || e.kind === 'incentive';

/** "HDFC Bank ••4012", or what to say when no account is on file. */
export const bankLabel = (b: BankAccount) => (b.last4 ? `${b.bank} ••${b.last4}` : 'your bank account');

export function earningsSummary(ledger: LedgerEntry[], now: number) {
  const today = startOfDay(now);
  const weekStart = today - 6 * 86400000;
  const credits = ledger.filter(isEarning);
  const sum = (list: LedgerEntry[], k: 'gross' | 'net' | 'commission') => list.reduce((s, e) => s + e[k], 0);
  const todays = credits.filter((e) => e.at >= today);
  const week = credits.filter((e) => e.at >= weekStart);
  const days = Array.from({ length: 7 }, (_, i) => {
    const from = weekStart + i * 86400000;
    const list = credits.filter((e) => e.at >= from && e.at < from + 86400000);
    return { label: DAY_KEYS[new Date(from).getDay()].replace(/^./, (c) => c.toUpperCase()), amount: sum(list, 'net'), active: i === 6 };
  });
  return {
    todayGross: sum(todays, 'gross'),
    todayNet: sum(todays, 'net'),
    todayJobs: todays.filter((e) => e.kind === 'order' || e.kind === 'booking').length,
    weekGross: sum(week, 'gross'),
    weekCommission: sum(week, 'commission'),
    weekNet: sum(week, 'net'),
    days,
  };
}

/** The first slot in the next 7 days that is open, not on leave, and at least 2 hours away. */
export function nextOpenSlot(state: Pick<PartnerState, 'schedule' | 'leaveDates'>, now: number): number | null {
  const today = startOfDay(now);
  for (let d = 0; d < 8; d++) {
    const date = today + d * 86400000;
    if (state.leaveDates.includes(isoDate(date))) continue;
    const open = state.schedule[dayKeyOf(date)];
    for (const slot of SLOTS) {
      if (!open.includes(slot.key)) continue;
      const startAt = date + slot.startHour * 3600000;
      if (startAt > now + 2 * 3600000) return startAt;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ Actions */

export type Action =
  | { type: 'HYDRATE'; state: PartnerState }
  | { type: 'LOGIN_PHONE'; phone: string }
  | { type: 'VERIFY_OTP'; role: PartnerRole }
  | { type: 'SESSION_ENDED' }
  | { type: 'SELECT_ROLE'; role: PartnerRole }
  | { type: 'SAVE_VENDOR_PROFILE'; patch: Partial<VendorProfile>; details?: boolean }
  | { type: 'SAVE_CARETAKER_PROFILE'; patch: Partial<CaretakerProfile>; details?: boolean }
  | { type: 'UPLOAD_DOC'; docId: string; docNumber?: string; expiryDate?: string; now: number }
  | { type: 'SUBMIT_KYC' }
  | { type: 'APPROVE_KYC'; now: number }
  /** Server onboarding state → session, profile and documents (see kycFromServer). */
  | { type: 'KYC_SYNC'; kyc: ServerKyc; now: number }
  | { type: 'LOGOUT'; now: number }
  | { type: 'SET_OPEN'; open: boolean; now: number }
  | { type: 'SET_AVAILABLE'; available: boolean; now: number }
  | { type: 'MARK_SEEN'; id: string }
  | { type: 'ACCEPT_ORDER'; id: string }
  | { type: 'REJECT_ORDER'; id: string; reason: string; now: number }
  | { type: 'SEND_QUOTE'; id: string; items: OrderItem[]; now: number }
  | { type: 'TOGGLE_PACKED'; id: string; medId: string }
  | { type: 'SET_UNAVAILABLE'; id: string; medId: string; unavailable: boolean; substitute?: string }
  | { type: 'MARK_READY'; id: string; now: number }
  | { type: 'HANDOVER'; id: string; now: number; otp?: string }
  /** Pharmacy data from the server (Phase 7). */
  | { type: 'VENDOR_SYNC'; orders?: VendorOrder[]; catalogue?: Medicine[]; categories?: { id: string; label: string }[]; open?: boolean }
  | { type: 'VENDOR_ORDER'; order: VendorOrder }
  | { type: 'UPSERT_MEDICINE'; medicine: Medicine }
  | { type: 'SET_IN_STOCK'; id: string; inStock: boolean }
  | { type: 'ADD_CATEGORY'; label: string; now: number }
  | { type: 'RENAME_CATEGORY'; id: string; label: string }
  | { type: 'TOGGLE_CATEGORY'; id: string }
  | { type: 'MOVE_CATEGORY'; id: string; dir: -1 | 1 }
  | { type: 'ACCEPT_BOOKING'; id: string }
  | { type: 'DECLINE_BOOKING'; id: string; reason: string }
  | { type: 'START_TRAVEL'; id: string }
  | { type: 'CHECK_IN'; id: string; distanceM: number; now: number; location?: { lat: number; lng: number } | null }
  | { type: 'TOGGLE_TASK'; id: string; taskId: string; now: number }
  | { type: 'SET_NOTES'; id: string; notes: string }
  | { type: 'COMPLETE_BOOKING'; id: string; now: number; otp?: string; cashCollected?: boolean }
  /** Caretaker data from the server (Phase 8). */
  | { type: 'CARETAKER_SYNC'; bookings?: Booking[]; available?: boolean; schedule?: Partial<WeeklySchedule>; leaveDates?: string[]; services?: string[]; catalog?: { id: string; name: string; unit: string; rate: number; share?: number }[] }
  | { type: 'CARETAKER_BOOKING'; booking: Booking }
  /** Balance, fee and transactions from the server; the only source of money figures. */
  | { type: 'EARNINGS_SYNC'; earnings: ServerEarnings }
  /** The server inbox (Phase 10) replaces the phone's list. */
  | { type: 'NOTIFICATIONS_SYNC'; items: AppNotification[] }
  | { type: 'TOGGLE_SLOT'; day: DayKey; slot: SlotKey }
  | { type: 'TOGGLE_LEAVE'; date: string }
  | { type: 'UPDATE_SERVICE'; id: string; enabled?: boolean }
  | { type: 'READ_NOTIFICATIONS' }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<Settings> }
  | { type: 'TICK'; now: number; rand: number };

const notify = (s: PartnerState, n: Omit<AppNotification, 'id' | 'read'>): AppNotification[] =>
  [{ ...n, id: `n-${n.at}-${s.notifications.length}`, read: false }, ...s.notifications].slice(0, 40);

const mapOrder = (s: PartnerState, id: string, fn: (o: VendorOrder) => VendorOrder): PartnerState => ({
  ...s,
  orders: s.orders.map((o) => (o.id === id ? fn(o) : o)),
});

const mapBooking = (s: PartnerState, id: string, fn: (b: Booking) => Booking): PartnerState => ({
  ...s,
  bookings: s.bookings.map((b) => (b.id === id ? fn(b) : b)),
});

const KYC_STATUS: Record<ServerKyc['partner']['status'], PartnerSession['kycStatus']> = {
  draft: 'missing',
  pending: 'pending',
  approved: 'approved',
  rejected: 'rejected',
  suspended: 'rejected',
};

/**
 * Applies the server's onboarding state. The server is the source of truth for
 * role, profile, documents and approval; the first approval also runs the
 * existing APPROVE_KYC step (welcome notification, first demo arrival).
 */
/** The session as the server sees it (used by the reducer and to route on launch). */
export function sessionFromServer(session: PartnerSession, kyc: ServerKyc): PartnerSession {
  const p = kyc.partner;
  if (p.role !== 'vendor' && p.role !== 'caretaker') return session;
  return {
    ...session,
    role: p.role,
    detailsDone: p.profileCompleted,
    kycStatus: session.kycStatus === 'approved' && p.status === 'approved' ? 'approved' : KYC_STATUS[p.status],
  };
}

export function kycFromServer(s: PartnerState, kyc: ServerKyc, now: number): PartnerState {
  const p = kyc.partner;
  if (p.role !== 'vendor' && p.role !== 'caretaker') return s;
  const role = p.role;
  const d = p.details || {};
  const documents: KycDocumentItem[] = kyc.documents.map((c) => ({
    id: c.type,
    title: c.title,
    description: c.description,
    numberLabel: c.numberLabel || undefined,
    needsExpiry: c.needsExpiry || undefined,
    status: c.state === 'expired' ? 'rejected' : c.state,
    docNumber: c.document?.number || undefined,
    expiryDate: isoToDmy(c.document?.expiryDate) || undefined,
    uploadedAt: c.document ? Date.parse(c.document.uploadedAt) : undefined,
  }));
  let next: PartnerState = {
    ...s,
    kyc,
    session: sessionFromServer(s.session, kyc),
    documents: { ...s.documents, [role]: documents },
  };
  // The payout account on file, never the sample one.
  const bank: BankAccount = { bank: p.bank?.bankName ?? '', holder: p.bank?.holder ?? '', last4: p.bank?.last4 ?? '', ifsc: p.bank?.ifsc ?? '' };
  next = role === 'vendor' ? { ...next, vendorProfile: { ...next.vendorProfile, bank } } : { ...next, caretakerProfile: { ...next.caretakerProfile, bank } };
  if (p.profileCompleted) {
    next =
      role === 'vendor'
        ? {
            ...next,
            vendorProfile: {
              ...next.vendorProfile,
              storeName: p.displayName,
              ownerName: d.ownerName ?? '',
              pharmacistName: d.pharmacistName ?? '',
              pharmacistReg: d.pharmacistReg ?? '',
              drugLicence: d.drugLicence ?? '',
              gstin: d.gstin ?? '',
              address: d.address ?? '',
              area: p.area,
              city: p.city,
              pincode: d.pincode ?? '',
              opensAt: d.opensAt ?? next.vendorProfile.opensAt,
              closesAt: d.closesAt ?? next.vendorProfile.closesAt,
              deliveryRadiusKm: d.deliveryRadiusKm ?? next.vendorProfile.deliveryRadiusKm,
            },
          }
        : {
            ...next,
            caretakerProfile: {
              ...next.caretakerProfile,
              fullName: p.displayName,
              title: d.title ?? '',
              councilReg: d.councilReg ?? '',
              experienceYears: d.experienceYears ?? 0,
              languages: d.languages ?? [],
              skills: d.skills ?? next.caretakerProfile.skills,
              bio: d.bio ?? next.caretakerProfile.bio,
              area: p.area,
              city: p.city,
            },
          };
  }
  if (p.status === 'approved' && s.session.kycStatus !== 'approved') {
    next = reducer({ ...next, session: { ...next.session, kycStatus: 'pending' } }, { type: 'APPROVE_KYC', now });
  }
  return next;
}

export function reducer(s: PartnerState, a: Action): PartnerState {
  const role = s.session.role;
  switch (a.type) {
    case 'HYDRATE':
      return a.state;
    case 'LOGIN_PHONE':
      return { ...s, session: { ...s.session, phone: a.phone } };
    case 'VERIFY_OTP':
      // The server decides the role (one account, one role).
      return { ...s, session: { ...s.session, isLoggedIn: true, role: a.role } };
    case 'SESSION_ENDED':
      return { ...s, session: { ...s.session, isLoggedIn: false } };
    case 'SELECT_ROLE':
      return { ...s, session: { ...s.session, role: a.role } };
    case 'SAVE_VENDOR_PROFILE':
      return { ...s, vendorProfile: { ...s.vendorProfile, ...a.patch }, session: a.details ? { ...s.session, detailsDone: true } : s.session };
    case 'SAVE_CARETAKER_PROFILE':
      return { ...s, caretakerProfile: { ...s.caretakerProfile, ...a.patch }, session: a.details ? { ...s.session, detailsDone: true } : s.session };
    case 'UPLOAD_DOC': {
      if (!role) return s;
      const docs = s.documents[role].map((d) =>
        d.id === a.docId ? { ...d, status: 'pending' as const, docNumber: a.docNumber, expiryDate: a.expiryDate, uploadedAt: a.now } : d,
      );
      return { ...s, documents: { ...s.documents, [role]: docs } };
    }
    case 'KYC_SYNC':
      return kycFromServer(s, a.kyc, a.now);
    case 'SUBMIT_KYC':
      return { ...s, session: { ...s.session, kycStatus: 'pending' } };
    case 'APPROVE_KYC': {
      if (!role || s.session.kycStatus === 'approved') return s;
      return {
        ...s,
        session: { ...s.session, kycStatus: 'approved' },
        documents: { ...s.documents, [role]: s.documents[role].map((d) => ({ ...d, status: 'approved' as const })) },
        approvedAt: a.now,
        nextArrivalAt: a.now + DEMO.firstArrival + 4 * SEC,
        notifications: notify(s, {
          title: 'Account verified',
          text: role === 'vendor' ? 'Your pharmacy is live on Lifeline 360. Keep the store open to receive orders.' : 'Your profile is live. Stay available to receive booking requests.',
          at: a.now,
          role,
        }),
      };
    }
    case 'LOGOUT':
      return initialState(a.now);

    case 'SET_OPEN':
      return { ...s, isStoreOpen: a.open, nextArrivalAt: a.open ? a.now + DEMO.firstArrival : 0 };
    case 'SET_AVAILABLE':
      return { ...s, isAvailable: a.available, nextArrivalAt: a.available ? a.now + DEMO.firstArrival : 0 };

    case 'MARK_SEEN':
      return {
        ...s,
        orders: s.orders.map((o) => (o.id === a.id ? { ...o, seen: true } : o)),
        bookings: s.bookings.map((b) => (b.id === a.id ? { ...b, seen: true } : b)),
      };

    case 'NOTIFICATIONS_SYNC':
      return { ...s, notifications: a.items.slice(0, 60) };
    /* --------------------------------------------------------- Caretaker sync */
    case 'CARETAKER_SYNC': {
      let next = s;
      if (a.bookings) {
        const server = a.bookings.map((b) => ({ ...b, seen: b.seen || Boolean(s.bookings.find((x) => x.id === b.id)?.seen) }));
        const history = s.bookings.filter((b) => /^[a-f\d]{24}$/i.test(b.id) && !server.some((x) => x.id === b.id)).map((b) => (b.status === 'completed' || b.status === 'declined' ? b : { ...b, status: 'declined' as const, declineReason: b.declineReason || 'Passed to another caretaker', seen: true }));
        const bookings = [...server, ...history].slice(0, 150);
        const reviews = bookings
          .filter((b) => b.rating)
          .map((b) => ({ id: `r-${b.id}`, name: b.familyName, stars: b.rating!, text: b.ratingText || '', at: b.completedAt ?? b.startAt, service: b.serviceName }));
        next = { ...next, bookings, reviews };
      }
      if (a.available != null) next = { ...next, isAvailable: a.available };
      if (a.schedule) next = { ...next, schedule: { ...next.schedule, ...a.schedule } };
      if (a.leaveDates) next = { ...next, leaveDates: a.leaveDates };
      // The admin catalogue decides which services exist and what they cost; only the switch is the caretaker's.
      if (a.catalog && a.catalog.length) {
        next = {
          ...next,
          services: a.catalog.map((c) => {
            const mine = next.services.find((x) => x.id === c.id);
            return { id: c.id, name: c.name, unit: c.unit || mine?.unit || '', rate: c.rate, share: c.share, enabled: mine?.enabled ?? false };
          }),
        };
      }
      if (a.services && a.services.length) next = { ...next, services: next.services.map((x) => ({ ...x, enabled: a.services!.includes(x.id) })) };
      return next;
    }
    case 'EARNINGS_SYNC': {
      if (!role) return s;
      const e = a.earnings;
      return {
        ...s,
        ledger: { ...s.ledger, [role]: e.entries.map((x) => ledgerFromServer(x, role)) },
        balance: e.balance,
        pendingPayouts: e.pendingPayouts,
        commissionPercent: e.commissionPercent,
      };
    }
    case 'CARETAKER_BOOKING':
      return s.bookings.some((b) => b.id === a.booking.id)
        ? mapBooking(s, a.booking.id, (b) => ({ ...a.booking, seen: true, notes: b.status === 'in_progress' && a.booking.status === 'in_progress' ? b.notes : a.booking.notes }))
        : { ...s, bookings: [a.booking, ...s.bookings] };
    /* ------------------------------------------------------------ Vendor */
    case 'VENDOR_SYNC': {
      let next = s;
      if (a.orders) {
        const server = a.orders.map((o) => keepLocal(s.orders.find((x) => x.id === o.id), o));
        // Keep our own rejected/missed history (the server stops listing orders passed on).
        const history = s.orders.filter((o) => /^[a-f\d]{24}$/i.test(o.id) && !server.some((x) => x.id === o.id)).map((o) => (o.status === 'rejected' || o.status === 'completed' ? o : { ...o, status: 'rejected' as const, rejectReason: o.rejectReason || 'Passed to another pharmacy', seen: true }));
        next = { ...next, orders: [...server, ...history].slice(0, 150) };
      }
      if (a.catalogue) next = { ...next, catalogue: a.catalogue };
      if (a.categories) next = { ...next, categories: mergeCategories(s.categories, a.categories) };
      if (a.open != null) next = { ...next, isStoreOpen: a.open };
      return next;
    }
    case 'VENDOR_ORDER':
      return s.orders.some((o) => o.id === a.order.id)
        ? mapOrder(s, a.order.id, (o) => keepLocal(o, a.order))
        : { ...s, orders: [a.order, ...s.orders] };
    case 'ACCEPT_ORDER':
      return mapOrder(s, a.id, (o) => (o.status === 'new' && !o.prescription ? { ...o, status: 'packing', seen: true } : o));
    case 'REJECT_ORDER':
      return mapOrder(s, a.id, (o) =>
        o.status === 'new' || o.status === 'quote_sent' ? { ...o, status: 'rejected', rejectReason: a.reason, seen: true, completedAt: a.now } : o,
      );
    case 'SEND_QUOTE':
      return mapOrder(s, a.id, (o) => (o.status === 'new' ? { ...o, items: a.items, status: 'quote_sent', quoteSentAt: a.now, seen: true } : o));
    case 'TOGGLE_PACKED':
      return mapOrder(s, a.id, (o) => ({ ...o, items: o.items.map((i) => (i.medId === a.medId ? { ...i, packed: !i.packed } : i)) }));
    case 'SET_UNAVAILABLE':
      return mapOrder(s, a.id, (o) => ({
        ...o,
        items: o.items.map((i) =>
          i.medId === a.medId ? { ...i, unavailable: a.unavailable, substitute: a.unavailable ? a.substitute : undefined, packed: a.unavailable ? false : i.packed } : i,
        ),
      }));
    case 'MARK_READY': {
      const order = s.orders.find((o) => o.id === a.id);
      if (!order || order.status !== 'packing') return s;
      const used = new Map(order.items.filter((i) => !i.unavailable).map((i) => [i.medId, i.qty]));
      return {
        ...mapOrder(s, a.id, (o) => ({ ...o, status: 'ready', readyAt: a.now })),
        catalogue: s.catalogue.map((m) => {
          const q = used.get(m.id);
          if (!q) return m;
          const stock = Math.max(0, m.stock - q);
          return { ...m, stock, inStock: stock > 0 && m.inStock };
        }),
      };
    }
    case 'HANDOVER': {
      const order = s.orders.find((o) => o.id === a.id);
      if (!order || order.status !== 'ready' || !order.rider || /^[a-f\d]{24}$/i.test(order.id)) return s;
      return mapOrder(s, a.id, (o) => ({ ...o, status: 'completed', completedAt: a.now }));
    }
    case 'UPSERT_MEDICINE': {
      const exists = s.catalogue.some((m) => m.id === a.medicine.id);
      return { ...s, catalogue: exists ? s.catalogue.map((m) => (m.id === a.medicine.id ? a.medicine : m)) : [a.medicine, ...s.catalogue] };
    }
    case 'SET_IN_STOCK':
      return { ...s, catalogue: s.catalogue.map((m) => (m.id === a.id ? { ...m, inStock: a.inStock } : m)) };
    case 'ADD_CATEGORY':
      return { ...s, categories: [...s.categories, { id: `cat-${a.now}`, label: a.label, hidden: false }] };
    case 'RENAME_CATEGORY':
      return { ...s, categories: s.categories.map((c) => (c.id === a.id ? { ...c, label: a.label } : c)) };
    case 'TOGGLE_CATEGORY':
      return { ...s, categories: s.categories.map((c) => (c.id === a.id ? { ...c, hidden: !c.hidden } : c)) };
    case 'MOVE_CATEGORY': {
      const i = s.categories.findIndex((c) => c.id === a.id);
      const j = i + a.dir;
      if (i < 0 || j < 0 || j >= s.categories.length) return s;
      const list = [...s.categories];
      [list[i], list[j]] = [list[j], list[i]];
      return { ...s, categories: list };
    }

    /* --------------------------------------------------------- Caretaker */
    case 'ACCEPT_BOOKING':
      return mapBooking(s, a.id, (b) => (b.status === 'requested' ? { ...b, status: 'accepted', seen: true } : b));
    case 'DECLINE_BOOKING':
      return mapBooking(s, a.id, (b) => (b.status === 'requested' ? { ...b, status: 'declined', declineReason: a.reason, seen: true } : b));
    case 'START_TRAVEL':
      return mapBooking(s, a.id, (b) => (b.status === 'accepted' ? { ...b, status: 'on_the_way' } : b));
    case 'CHECK_IN':
      return mapBooking(s, a.id, (b) =>
        b.status === 'on_the_way' || b.status === 'accepted' ? { ...b, status: 'in_progress', startedAt: a.now, checkInDistanceM: a.distanceM } : b,
      );
    case 'TOGGLE_TASK':
      return mapBooking(s, a.id, (b) => ({
        ...b,
        tasks: b.tasks.map((t) => (t.id === a.taskId ? { ...t, done: !t.done, doneAt: t.done ? undefined : a.now } : t)),
      }));
    case 'SET_NOTES':
      return mapBooking(s, a.id, (b) => ({ ...b, notes: a.notes }));
    case 'COMPLETE_BOOKING': {
      const b = s.bookings.find((x) => x.id === a.id);
      if (!b || b.status !== 'in_progress' || /^[a-f\d]{24}$/i.test(b.id)) return s;
      return mapBooking(s, a.id, (x) => ({ ...x, status: 'completed', completedAt: a.now }));
    }
    case 'TOGGLE_SLOT': {
      const cur = s.schedule[a.day];
      const next = cur.includes(a.slot) ? cur.filter((x) => x !== a.slot) : [...cur, a.slot];
      return { ...s, schedule: { ...s.schedule, [a.day]: next } };
    }
    case 'TOGGLE_LEAVE':
      return { ...s, leaveDates: s.leaveDates.includes(a.date) ? s.leaveDates.filter((d) => d !== a.date) : [...s.leaveDates, a.date].sort() };
    case 'UPDATE_SERVICE':
      return {
        ...s,
        services: s.services.map((x) =>
          x.id === a.id ? { ...x, enabled: a.enabled ?? x.enabled } : x,
        ),
      };

    /* ------------------------------------------------------------ Shared */
    case 'READ_NOTIFICATIONS':
      return s.notifications.some((n) => !n.read) ? { ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) } : s;
    case 'UPDATE_SETTINGS':
      return { ...s, settings: { ...s.settings, ...a.patch } };

    case 'TICK':
      return tick(s, a.now, a.rand);
  }
  return s;
}

/** Time-driven demo behaviour. Returns the same object when nothing changed. */
export function tick(s: PartnerState, now: number, rand: number): PartnerState {
  let next = s;
  const edit = (fn: (x: PartnerState) => PartnerState) => {
    next = fn(next);
  };

  for (const o of s.session.role === 'vendor' ? [] : s.orders) {
    if (o.status === 'new' && now > o.acceptBy) {
      edit((x) => ({
        ...mapOrder(x, o.id, (y) => ({ ...y, status: 'rejected', rejectReason: 'Not accepted in time', seen: true, completedAt: now })),
        notifications: notify(x, { title: 'Order missed', text: `${o.code} was passed to another pharmacy because it was not accepted in time.`, at: now, role: 'vendor' }),
      }));
    } else if (o.status === 'quote_sent' && o.quoteSentAt && now >= o.quoteSentAt + DEMO.quoteConfirm) {
      edit((x) => ({
        ...mapOrder(x, o.id, (y) => ({ ...y, status: 'packing' })),
        notifications: notify(x, { title: 'Quote confirmed', text: `${o.customerName} confirmed and paid ₹${orderTotal(o).toLocaleString('en-IN')} for ${o.code}. Start packing.`, at: now, role: 'vendor' }),
      }));
    } else if (o.status === 'ready' && !o.rider && o.readyAt && now >= o.readyAt + DEMO.riderAssign) {
      const rider = RIDERS[Math.floor(rand * RIDERS.length) % RIDERS.length];
      edit((x) => ({
        ...mapOrder(x, o.id, (y) => ({ ...y, rider })),
        notifications: notify(x, { title: 'Rider assigned', text: `${rider.name} is coming to pick up ${o.code}.`, at: now, role: 'vendor' }),
      }));
    }
  }

  for (const b of s.session.role === 'caretaker' ? [] : s.bookings) {
    if (b.status === 'requested' && now > b.respondBy) {
      edit((x) => mapBooking(x, b.id, (y) => ({ ...y, status: 'declined', declineReason: 'Request expired', seen: true })));
    } else if (b.status === 'completed' && b.rating == null && b.completedAt && now >= b.completedAt + DEMO.ratingAfter) {
      const stars = 5;
      edit((x) => ({
        ...mapBooking(x, b.id, (y) => ({ ...y, rating: stars })),
        reviews: [
          { id: `r-${b.id}`, name: b.familyName, stars, text: `Thank you for taking such good care of ${b.patientName.split(' ')[0]}. Very professional and kind.`, at: now, service: b.serviceName },
          ...x.reviews,
        ],
        notifications: notify(x, { title: 'New 5-star rating', text: `${b.familyName} rated your ${b.serviceName.toLowerCase()} for ${b.patientName}.`, at: now, role: 'caretaker' }),
      }));
    }
  }

  // New arrivals: one pending order or request at a time, only while open/available.
  const { role, kycStatus } = s.session;
  // Pharmacy orders come from the server (Phase 7); only caretaker requests are still simulated.
  if (kycStatus === 'approved' && role && simulatedRole(role)) {
    const live = role === 'vendor' ? s.isStoreOpen : s.isAvailable;
    const pending = role === 'vendor' ? next.orders.some((o) => o.status === 'new') : next.bookings.some((b) => b.status === 'requested');
    if (live && !pending) {
      if (!next.nextArrivalAt) {
        edit((x) => ({ ...x, nextArrivalAt: now + DEMO.arrivalGap }));
      } else if (now >= next.nextArrivalAt) {
        const gap = DEMO.arrivalGap + Math.floor(rand * 30) * SEC;
        if (role === 'vendor') {
          const order = makeOrder(s.arrivals, now, rand, s.settings.orderAcceptMinutes);
          edit((x) => ({
            ...x,
            orders: [order, ...x.orders],
            arrivals: x.arrivals + 1,
            nextArrivalAt: now + gap,
            notifications: notify(x, { title: order.prescription ? 'New prescription order' : 'New order', text: `${order.code} from ${order.customerArea}. Accept within ${s.settings.orderAcceptMinutes} minutes.`, at: now, role: 'vendor' }),
          }));
        } else {
          const startAt = nextOpenSlot(next, now);
          const req = startAt ? makeRequest(s.arrivals, now, startAt, s.services, rand) : null;
          edit((x) =>
            req
              ? {
                  ...x,
                  bookings: [req, ...x.bookings],
                  arrivals: x.arrivals + 1,
                  nextArrivalAt: now + gap,
                  notifications: notify(x, { title: 'New booking request', text: `${req.serviceName} for ${req.patientName} in ${req.area}.`, at: now, role: 'caretaker' }),
                }
              : { ...x, nextArrivalAt: now + gap },
          );
        }
      }
    }
  }
  return next;
}

/* ------------------------------------------------------------------ Provider */

type Ctx = PartnerState & {
  hydrated: boolean;
  dispatch: React.Dispatch<Action>;
  /** Same as dispatch, but returns the server call so a screen can await it and show errors. */
  run: (a: Action) => Promise<void>;
};

/** Both roles now get real work from the server (Phases 7–8); nothing is simulated. */
const simulatedRole = (_r: PartnerRole): boolean => false;

const PartnerContext = createContext<Ctx | null>(null);

/** Server order, keeping what the pharmacy is doing on this phone (packing ticks, items marked missing). */
function keepLocal(local: VendorOrder | undefined, server: VendorOrder): VendorOrder {
  if (!local) return server;
  const packing = local.status === 'packing' && server.status === 'packing';
  return {
    ...server,
    seen: local.seen || server.seen,
    items: packing
      ? server.items.map((i) => {
          const l = local.items.find((x) => x.medId === i.medId);
          return l ? { ...i, packed: l.packed, unavailable: l.unavailable || i.unavailable, substitute: l.substitute ?? i.substitute } : i;
        })
      : server.items,
  };
}

/** What changed between the order the customer placed and the pharmacy's version of it. */
function itemEdits(before: OrderItem[], after: OrderItem[]): ItemEdit[] {
  const edits: ItemEdit[] = [];
  for (const b of before) {
    const a = after.find((x) => x.medId === b.medId);
    if (!a || a.unavailable) edits.push({ medicine: b.medId, unavailable: true, substitute: a?.substitute });
    else if (a.qty !== b.qty || a.price !== b.price) edits.push({ medicine: b.medId, qty: a.qty, price: a.price });
  }
  for (const a of after) if (!a.unavailable && !before.some((b) => b.medId === a.medId)) edits.push({ medicine: a.medId, qty: a.qty, price: a.price });
  return edits;
}

export function PartnerStoreProvider({ children }: { children: React.ReactNode }) {
  const [state, localDispatch] = useReducer(reducer, undefined, () => initialState(Date.now()));
  const stateRef = useRef(state);
  stateRef.current = state;
  const dispatch = localDispatch;
  const [hydrated, setHydrated] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(PARTNER_STORAGE_KEY), loadSession()])
      .then(([raw, apiSession]) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as Partial<PartnerState>;
        // Money always comes fresh from the server; older versions saved sample figures here.
        const merged = { ...initialState(Date.now()), ...saved, ledger: { vendor: [], caretaker: [] }, balance: 0, pendingPayouts: 0, commissionPercent: null };
        // Signed in only while the server session exists.
        dispatch({ type: 'HYDRATE', state: apiSession ? merged : { ...merged, session: { ...merged.session, isLoggedIn: false } } });
      })
      .catch(() => undefined)
      .finally(() => setHydrated(true));
  }, []);

  // Session revoked on the server (blocked, signed out everywhere).
  useEffect(() => setSessionExpiredHandler(() => dispatch({ type: 'SESSION_ENDED' })), []);

  // Save after hydration, batched so the 1-second tick does not write on every change.
  useEffect(() => {
    if (!hydrated) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      AsyncStorage.setItem(PARTNER_STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
    }, 400);
  }, [hydrated, state]);

  useEffect(() => {
    if (!hydrated) return;
    const id = setInterval(() => dispatch({ type: 'TICK', now: Date.now(), rand: Math.random() }), 1000);
    return () => clearInterval(id);
  }, [hydrated]);

  const isVendor = state.session.isLoggedIn && state.session.role === 'vendor';
  const vendorLive = isVendor && state.session.kycStatus === 'approved';

  const isCaretaker = state.session.isLoggedIn && state.session.role === 'caretaker';
  const caretakerLive = isCaretaker && state.session.kycStatus === 'approved';
  const syncBookings = useCallback(() => caretakerApi.bookings().then((bookings) => localDispatch({ type: 'CARETAKER_SYNC', bookings })).catch(() => undefined), []);

  /** Jobs finished on this phone; each one changes the balance. */
  const jobsDone = state.orders.filter((o) => o.status === 'completed').length + state.bookings.filter((b) => b.status === 'completed').length;
  const workingRole = state.session.isLoggedIn ? state.session.role : null;
  // Earnings: when a job finishes, and every 30 s so payouts and fee changes made by the admin show up.
  useEffect(() => {
    if (!hydrated || !workingRole) return;
    const pull = () => earningsApi.get().then((earnings) => localDispatch({ type: 'EARNINGS_SYNC', earnings })).catch(() => undefined);
    pull();
    const id = setInterval(pull, 30000);
    return () => clearInterval(id);
  }, [hydrated, workingRole, jobsDone]);

  // Caretaker: switch, schedule, leave and services once, their prices every 30 s (the admin sets them); bookings every 5 s.
  useEffect(() => {
    if (!hydrated || !isCaretaker) return;
    caretakerApi
      .state()
      .then((st) => localDispatch({ type: 'CARETAKER_SYNC', available: st.available, schedule: st.schedule, leaveDates: st.leaveDates, services: st.services, catalog: st.catalog }))
      .catch(() => undefined);
    // Only the prices on repeat, so a switch being changed right now isn't put back.
    const prices = setInterval(() => caretakerApi.state().then((st) => localDispatch({ type: 'CARETAKER_SYNC', catalog: st.catalog })).catch(() => undefined), 30000);
    if (!caretakerLive) return () => clearInterval(prices);
    syncBookings();
    const id = setInterval(syncBookings, 5000);
    return () => {
      clearInterval(id);
      clearInterval(prices);
    };
  }, [hydrated, isCaretaker, caretakerLive, syncBookings]);

  // Inbox: every minute while signed in. Push notifications land here too, and
  // a push that arrives with the app open pulls the inbox straight away.
  const signedIn = state.session.isLoggedIn;
  const pullInbox = useCallback(
    () =>
      meApi
        .notifications()
        .then((r) => localDispatch({ type: 'NOTIFICATIONS_SYNC', items: r.data.map((n) => ({ id: n.id, title: n.title, text: n.body, at: Date.parse(n.createdAt), read: n.read, role: 'all' as const })) }))
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    if (!hydrated || !signedIn) return;
    pullInbox();
    const id = setInterval(pullInbox, 60000);
    initPush(pullInbox);
    return () => {
      clearInterval(id);
      stopPush();
    };
  }, [hydrated, signedIn, pullInbox]);

  const syncOrders = useCallback(() => vendorApi.orders().then((orders) => localDispatch({ type: 'VENDOR_SYNC', orders })).catch(() => undefined), []);

  // Pharmacy: catalogue every 30 s (so admin approvals and catalogue edits show up), store status once, orders every 5 s.
  useEffect(() => {
    if (!hydrated || !isVendor) return;
    const pullCatalogue = () => vendorApi.catalogue().then((c) => localDispatch({ type: 'VENDOR_SYNC', catalogue: c.items, categories: c.categories })).catch(() => undefined);
    pullCatalogue();
    const catalogueTimer = setInterval(pullCatalogue, 30000);
    if (!vendorLive) return () => clearInterval(catalogueTimer);
    vendorApi.store().then((st) => localDispatch({ type: 'VENDOR_SYNC', open: st.open })).catch(() => undefined);
    syncOrders();
    const id = setInterval(syncOrders, 5000);
    return () => {
      clearInterval(id);
      clearInterval(catalogueTimer);
    };
  }, [hydrated, isVendor, vendorLive, syncOrders]);

  /** Caretaker actions go to the server; COMPLETE_BOOKING and CHECK_IN rethrow so the screen can show the error. */
  const caretakerAction = useCallback(
    async (a: Action): Promise<void> => {
      const s = stateRef.current;
      const put = (b: Booking) => localDispatch({ type: 'CARETAKER_BOOKING', booking: b });
      try {
        switch (a.type) {
          case 'SET_AVAILABLE':
            localDispatch(a);
            localDispatch({ type: 'CARETAKER_SYNC', available: (await caretakerApi.setAvailable(a.available)).available });
            return;
          case 'ACCEPT_BOOKING':
            put(await caretakerApi.accept(a.id));
            return;
          case 'DECLINE_BOOKING':
            localDispatch(a);
            await caretakerApi.decline(a.id, a.reason);
            return;
          case 'START_TRAVEL':
            put(await caretakerApi.travel(a.id));
            return;
          case 'CHECK_IN':
            put(await caretakerApi.checkIn(a.id, a.location));
            return;
          case 'TOGGLE_TASK': {
            const t = s.bookings.find((b) => b.id === a.id)?.tasks.find((x) => x.id === a.taskId);
            localDispatch(a);
            put(await caretakerApi.shift(a.id, { taskId: a.taskId, done: !t?.done }));
            return;
          }
          case 'SET_NOTES':
            localDispatch(a);
            await caretakerApi.shift(a.id, { notes: a.notes });
            return;
          case 'COMPLETE_BOOKING':
            put(await caretakerApi.complete(a.id, a.otp ?? '', a.cashCollected));
            return;
          case 'TOGGLE_SLOT':
          case 'TOGGLE_LEAVE': {
            const next = reducer(s, a);
            localDispatch(a);
            await caretakerApi.setAvailability(a.type === 'TOGGLE_SLOT' ? { schedule: next.schedule } : { leaveDates: next.leaveDates });
            return;
          }
          case 'UPDATE_SERVICE': {
            const next = reducer(s, a);
            localDispatch(a);
            if (a.enabled != null) await caretakerApi.setAvailability({ services: next.services.filter((x) => x.enabled).map((x) => x.id) });
            return;
          }
          default:
            localDispatch(a);
        }
      } catch (e) {
        if (a.type === 'COMPLETE_BOOKING' || a.type === 'CHECK_IN') throw e;
        Alert.alert('Couldn’t update', errorText(e));
        syncBookings();
        caretakerApi
          .state()
          .then((st) => localDispatch({ type: 'CARETAKER_SYNC', available: st.available, schedule: st.schedule, leaveDates: st.leaveDates, services: st.services, catalog: st.catalog }))
          .catch(() => undefined);
      }
    },
    [syncBookings],
  );

  /**
   * Pharmacy actions go to the server; the local reducer updates the screen at once
   * and the server's answer replaces it. HANDOVER rethrows so the screen can show the error.
   */
  const serverDispatch = useCallback(
    async (a: Action): Promise<void> => {
      const s = stateRef.current;
      const vendor = s.session.isLoggedIn && s.session.role === 'vendor';
      if (a.type === 'READ_NOTIFICATIONS' && s.session.isLoggedIn) meApi.markRead().catch(() => undefined);
      if (s.session.isLoggedIn && s.session.role === 'caretaker') return caretakerAction(a);
      if (!vendor) return localDispatch(a);
      const order = 'id' in a ? s.orders.find((o) => o.id === a.id) : undefined;
      const put = (o: VendorOrder) => localDispatch({ type: 'VENDOR_ORDER', order: o });
      try {
        switch (a.type) {
          case 'SET_OPEN':
            localDispatch(a);
            localDispatch({ type: 'VENDOR_SYNC', open: (await vendorApi.setStore(a.open)).open });
            return;
          case 'ACCEPT_ORDER':
            put(await vendorApi.accept(a.id));
            return;
          case 'SEND_QUOTE':
            if (!order) return;
            put(await vendorApi.accept(a.id, itemEdits(order.items, a.items)));
            return;
          case 'REJECT_ORDER':
            localDispatch(a);
            await vendorApi.reject(a.id, a.reason);
            return;
          case 'MARK_READY': {
            if (!order) return;
            const missing = order.items.filter((i) => i.unavailable).map((i) => ({ medicine: i.medId, unavailable: true, substitute: i.substitute }));
            if (missing.length) {
              const o = await vendorApi.requote(a.id, missing);
              put(o);
              if (o.status === 'quote_sent') {
                Alert.alert('Sent to the customer', 'Some items are missing, so the customer has to approve the new total before you hand it over.');
                return;
              }
            }
            put(await vendorApi.ready(a.id));
            return;
          }
          case 'HANDOVER':
            put(await vendorApi.delivered(a.id, a.otp ?? ''));
            return;
          case 'UPSERT_MEDICINE': {
            const m = a.medicine;
            const stockFields = { price: m.price, stock: m.stock, lowStockAt: m.lowStockAt, inStock: m.inStock };
            const details = { name: m.name, maker: m.maker, pack: m.pack, category: m.category, mrp: m.mrp, rx: m.rx };
            const existing = s.catalogue.find((x) => x.id === m.id);
            if (!existing) {
              // A new medicine gets its code from the server and waits for Lifeline 360's approval.
              const added = await vendorApi.addMedicine({ ...details, ...stockFields });
              localDispatch({ type: 'UPSERT_MEDICINE', medicine: added });
              Alert.alert('Sent for approval', `${added.name} is in your catalogue. Customers can order it once Lifeline 360 approves it.`);
              return;
            }
            localDispatch(a);
            const saved = await vendorApi.updateItem(m.id, existing.pending ? { ...stockFields, ...details } : stockFields);
            localDispatch({ type: 'UPSERT_MEDICINE', medicine: { ...m, ...saved } });
            return;
          }
          case 'SET_IN_STOCK': {
            const m = s.catalogue.find((x) => x.id === a.id);
            localDispatch(a);
            if (m) await vendorApi.updateItem(m.id, { price: m.price, stock: m.stock, lowStockAt: m.lowStockAt, inStock: a.inStock });
            return;
          }
          default:
            localDispatch(a);
        }
      } catch (e) {
        if (a.type === 'HANDOVER' || a.type === 'ACCEPT_ORDER' || a.type === 'MARK_READY') throw e;
        Alert.alert('Couldn’t update', errorText(e));
        syncOrders();
        if (a.type === 'UPSERT_MEDICINE' || a.type === 'SET_IN_STOCK') {
          vendorApi.catalogue().then((c) => localDispatch({ type: 'VENDOR_SYNC', catalogue: c.items })).catch(() => undefined);
        }
      }
    },
    [syncOrders, caretakerAction],
  );

  const value = useMemo(() => ({ ...state, hydrated, dispatch: serverDispatch as unknown as React.Dispatch<Action>, run: serverDispatch }), [state, hydrated, serverDispatch]);
  return <PartnerContext.Provider value={value}>{children}</PartnerContext.Provider>;
}

export function usePartnerStore(): Ctx {
  const ctx = useContext(PartnerContext);
  if (!ctx) throw new Error('usePartnerStore must be used inside PartnerStoreProvider');
  return ctx;
}

/** Re-renders the caller every `ms` so countdowns and timers stay live. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
