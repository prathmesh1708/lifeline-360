import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authApi, localPhone, type DriverRole } from '../api/auth';
import { deliveryApi } from '../api/delivery';
import { DeliveryStoreProvider } from './DeliveryStore';
import { loadSession, setSessionExpiredHandler } from '../api/client';
import { initPush, stopPush } from '../api/push';
import { isoToDmy, partnerApi, type PartnerState } from '../api/partner';
import { connectLive, disconnectLive, driverApi, onOwnLocation, startLocation, stopLocation, STAGE_FOR_STATUS, toEmergencyRequest, toTripRecord, type OwnPosition, type ServerTrip, type TripProgress } from '../api/dispatch';
import { errorText } from '../api/partner';
import {
  DriverProfile,
  EmergencyRequest,
  INITIAL_DOCUMENTS,
  INITIAL_DRIVER,
  KycDocument,
  SAMPLE_PAST_TRIPS,
  SAMPLE_TRANSACTIONS,
  TransactionRecord,
  TripRecord,
} from '../data/sampleData';

export type TripStage =
  | 'IDLE'
  | 'OFFERED'
  | 'ACCEPTED'
  | 'TO_PICKUP'
  | 'ARRIVED'
  | 'PATIENT_ON_BOARD'
  | 'TO_HOSPITAL'
  | 'REACHED'
  | 'COMPLETED';

/** The trip state machine: what each swipe moves the trip to. */
export function nextStage(stage: TripStage): TripStage {
  switch (stage) {
    case 'ACCEPTED':
      return 'TO_PICKUP';
    case 'TO_PICKUP':
      return 'ARRIVED';
    case 'ARRIVED':
      // "Patient on board" starts the drive to hospital straight away.
      return 'TO_HOSPITAL';
    case 'PATIENT_ON_BOARD':
      return 'TO_HOSPITAL';
    case 'TO_HOSPITAL':
      return 'REACHED';
    case 'REACHED':
      return 'COMPLETED';
    default:
      return stage;
  }
}

/** Driver keeps 80% of the fare; the rest is the platform commission (placeholder rate). */
export const DRIVER_SHARE = 0.8;
export const driverShareOf = (fare: number) => Math.round(fare * DRIVER_SHARE);

/** Splits a fare into base + distance for the trip summary (the server's split once the trip is complete). */
export function fareBreakdown(fare: number, server?: { base: number; distance: number }) {
  if (server) return server;
  const base = Math.min(600, fare);
  return { base, distance: fare - base };
}

interface ActiveTripState {
  stage: TripStage;
  request: EmergencyRequest | null;
  /** Share of the current leg driven (0–1), from the server's live-route ETA. */
  progress: number;
  paymentCollected: boolean;
  patientRating: number;
  startedAt?: number;
  /** The driver's own GPS position, for the trip map. */
  me?: OwnPosition | null;
  /** Server ETA / distance left to the current target (road route). */
  etaMinutes?: number | null;
  kmLeft?: number | null;
}

/** Share of the leg done, from the km left on the live route. */
const legProgress = (kmLeft: number | null | undefined, legKm: number | null | undefined) =>
  kmLeft != null && legKm ? Math.max(0, Math.min(1, 1 - kmLeft / legKm)) : 0;

interface DriverSession {
  phone: string;
  isLoggedIn: boolean;
  isOnboarded: boolean;
  kycStatus: 'pending' | 'approved';
  /** Ambulance driver or medicine delivery rider. Unset in sessions saved before riders existed (= driver). */
  role?: DriverRole | null;
}

interface ShiftState {
  /** When the driver last went online; null while offline. */
  onlineSince: number | null;
  /** Online time banked from earlier stretches today. */
  bankedMs: number;
  day: string;
  offered: number;
  accepted: number;
}

interface DriverStoreContextType {
  hydrated: boolean;
  session: DriverSession;
  profile: DriverProfile;
  documents: KycDocument[];
  isOnline: boolean;
  incomingRequest: EmergencyRequest | null;
  activeTrip: ActiveTripState;
  trips: TripRecord[];
  transactions: TransactionRecord[];
  todayStats: {
    tripsCount: number;
    hoursOnline: string;
    earningsTotal: number;
    acceptanceRate: number;
  };
  loginPhone: (phone: string) => void;
  /** `role` answers ROLE_REQUIRED for a number with no Driver-app login yet. */
  verifyOtp: (phone: string, otp: string, role?: DriverRole) => Promise<{ isOnboarded: boolean; kycStatus: 'pending' | 'approved'; state: PartnerState }>;
  /** True for a medicine delivery rider (their console replaces the ambulance one). */
  isRider: boolean;
  updateProfile: (details: Partial<DriverProfile>) => void;
  /** Server-side onboarding state (Phase 4): profile, document checklist, review status. */
  kyc: PartnerState | null;
  /** Re-reads KYC from the server; returns null if it couldn't. */
  refreshKyc: () => Promise<PartnerState | null>;
  /** Stores a KYC response from any partner API call. */
  applyKyc: (state: PartnerState) => void;
  /** Sends the application to the admin KYC queue. Throws ApiError if something is missing. */
  submitKyc: () => Promise<void>;
  /** Goes online/offline on the server (and starts/stops GPS). */
  toggleOnline: () => Promise<void>;
  acceptRequest: () => Promise<boolean>;
  declineRequest: (reason?: string) => void;
  advanceTripStage: () => Promise<void>;
  completeTrip: (cashCollected: boolean, rating: number) => Promise<boolean>;
  /** Re-reads online status, any offer and the active trip from the server. */
  syncDispatch: () => Promise<void>;
  logout: () => void;
}

const STORAGE_KEY = '@lifeline360_driver_store_v2';

const IDLE_TRIP: ActiveTripState = { stage: 'IDLE', request: null, progress: 0, paymentCollected: false, patientRating: 5 };
const FIRST_RUN_SESSION: DriverSession = { phone: '', isLoggedIn: false, isOnboarded: false, kycStatus: 'pending', role: null };
const today = () => new Date().toDateString();
const freshShift = (): ShiftState => ({ onlineSince: null, bankedMs: 0, day: today(), offered: 0, accepted: 0 });

const DriverContext = createContext<DriverStoreContextType | null>(null);

export function DriverStoreProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [session, setSession] = useState<DriverSession>(FIRST_RUN_SESSION);
  const [profile, setProfile] = useState<DriverProfile>(INITIAL_DRIVER);
  const [documents, setDocuments] = useState<KycDocument[]>(INITIAL_DOCUMENTS);
  const [kyc, setKyc] = useState<PartnerState | null>(null);
  const [shift, setShift] = useState<ShiftState>(freshShift);
  const [incomingRequest, setIncomingRequest] = useState<EmergencyRequest | null>(null);
  const [activeTrip, setActiveTrip] = useState<ActiveTripState>(IDLE_TRIP);
  const [trips, setTrips] = useState<TripRecord[]>(SAMPLE_PAST_TRIPS);
  const [transactions, setTransactions] = useState<TransactionRecord[]>(SAMPLE_TRANSACTIONS);
  const [, setTick] = useState(0);
  /** A swipe is being sent: a poll answered just before it must not put the old step back. */
  const advancing = useRef(false);
  const isOnline = shift.onlineSince != null;

  // Load once; nothing is saved until this finishes, so defaults never overwrite stored data.
  useEffect(() => {
    Promise.all([AsyncStorage.getItem(STORAGE_KEY), loadSession()])
      .then(([raw, apiSession]) => {
        if (!raw) return;
        const p = JSON.parse(raw);
        // Signed in only while the server session exists.
        if (p.session) setSession(apiSession ? p.session : { ...p.session, isLoggedIn: false });
        if (p.profile) setProfile(p.profile);
        if (p.documents) setDocuments(p.documents);
        if (p.trips) setTrips(p.trips);
        if (p.transactions) setTransactions(p.transactions);
        if (p.activeTrip) setActiveTrip(p.activeTrip.stage === 'ACCEPTED' ? { ...p.activeTrip, stage: 'TO_PICKUP', progress: 0.05 } : p.activeTrip);
        if (p.shift) setShift(p.shift.day === today() ? p.shift : { ...freshShift(), onlineSince: p.shift.onlineSince ? Date.now() : null });
      })
      .catch(() => {})
      .finally(() => setHydrated(true));
  }, []);

  // Saved without the live GPS/ETA fields, so a position fix every few seconds doesn't rewrite storage.
  const { me: _me, etaMinutes: _eta, kmLeft: _km, ...savedTrip } = activeTrip;
  const savedTripKey = JSON.stringify(savedTrip);
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ session, profile, documents, trips, transactions, activeTrip: JSON.parse(savedTripKey), shift })).catch(() => {});
  }, [hydrated, session, profile, documents, trips, transactions, savedTripKey, shift]);

  // Refresh the online-hours figure every minute while online.
  useEffect(() => {
    if (!isOnline) return;
    const t = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, [isOnline]);

  // Own GPS position on the trip map while a trip is active.
  const onTrip = activeTrip.stage !== 'IDLE';
  useEffect(() => {
    if (!onTrip) return;
    return onOwnLocation((me) => setActiveTrip((prev) => (prev.stage === 'IDLE' ? prev : { ...prev, me })));
  }, [onTrip]);

  /** Server trip → the active-trip state the trip screens render. */
  const showTrip = useCallback((t: ServerTrip | null) => {
    if (!t || !(t.status in STAGE_FOR_STATUS)) {
      setActiveTrip((prev) => (prev.stage === 'IDLE' ? prev : IDLE_TRIP));
      return;
    }
    const stage = STAGE_FOR_STATUS[t.status as keyof typeof STAGE_FOR_STATUS];
    const request = toEmergencyRequest(t);
    setActiveTrip((prev) => {
      const same = prev.request?.id === t.id;
      const etaMinutes = t.eta?.minutes ?? (same && prev.stage === stage ? prev.etaMinutes : null);
      const kmLeft = t.eta?.distanceKm ?? (same && prev.stage === stage ? prev.kmLeft : null);
      return {
        ...IDLE_TRIP,
        stage,
        request,
        progress: stage === 'REACHED' || stage === 'ARRIVED' ? 1 : legProgress(kmLeft, request.liveRoute?.distanceKm),
        startedAt: same ? prev.startedAt : Date.now(),
        me: prev.me,
        etaMinutes,
        kmLeft,
      };
    });
  }, []);

  const loadTrips = useCallback(() => {
    driverApi.trips().then((list) => setTrips(list.map(toTripRecord))).catch(() => {});
  }, []);

  /** Server is the source of truth for online status, offers and the active trip (Phase 5). */
  const syncDispatch = useCallback(async () => {
    try {
      const s = await driverApi.state();
      setShift((sh) => {
        const base = sh.day === today() ? sh : freshShift();
        if (s.presence.online && !base.onlineSince) return { ...base, onlineSince: Date.parse(s.presence.onlineSince || '') || Date.now() };
        if (!s.presence.online && base.onlineSince) return { ...base, bankedMs: base.bankedMs + (Date.now() - base.onlineSince), onlineSince: null };
        return base;
      });
      setIncomingRequest(s.offer ? toEmergencyRequest(s.offer) : null);
      if (!advancing.current) showTrip(s.trip);
      if (s.presence.online || s.trip) startLocation();
    } catch {
      // Offline or not approved yet — keep what we have.
    }
  }, [showTrip]);

  // Live connection while signed in and approved: offers arrive instantly.
  // Medicine delivery riders get theirs from DeliveryStore instead.
  const isRider = session.role === 'medicine_delivery';
  const live = hydrated && session.isLoggedIn && session.kycStatus === 'approved' && !isRider;
  useEffect(() => {
    if (!live) return;
    connectLive({
      connect: () => syncDispatch(),
      'offer:new': (o: ServerTrip) => {
        setIncomingRequest(toEmergencyRequest(o));
        setShift((s) => ({ ...s, offered: s.offered + 1 }));
      },
      'offer:expired': (o: { id: string }) => setIncomingRequest((r) => (r?.id === String(o.id) ? null : r)),
      'offer:withdrawn': (o: { id: string }) => setIncomingRequest((r) => (r?.id === String(o.id) ? null : r)),
      'trip:assigned': (t: ServerTrip) => {
        setIncomingRequest(null);
        showTrip(t);
      },
      'trip:update': (t: ServerTrip) => {
        showTrip(t);
      },
      // The customer paid a finished trip in their app.
      'trip:paid': (p: { id: string; code: string; method: 'online' | 'cash'; amount: number }) => {
        setTrips((prev) => prev.map((t) => (t.id === String(p.id) ? { ...t, paymentStatus: 'paid', paymentMode: p.method === 'cash' ? 'Cash' : 'Online' } : t)));
        if (p.method === 'online') Alert.alert('Payment received', `${p.code}: the customer paid ₹${Number(p.amount).toLocaleString('en-IN')} online.`);
      },
      // ETA along the road route after each GPS fix.
      'trip:progress': (p: TripProgress) =>
        setActiveTrip((prev) =>
          prev.request?.id !== String(p.id)
            ? prev
            : { ...prev, etaMinutes: p.etaMinutes, kmLeft: p.distanceKm, progress: legProgress(p.distanceKm, prev.request.liveRoute?.distanceKm) },
        ),
      'trip:cancelled': (o: { id: string; reason?: string }) => {
        setActiveTrip((prev) => {
          if (prev.request?.id !== String(o.id)) return prev;
          Alert.alert('Trip cancelled', o.reason ? `Cancelled: ${o.reason}` : 'This trip was cancelled by dispatch.');
          return IDLE_TRIP;
        });
        loadTrips();
      },
      notification: () => syncDispatch(),
    });
    syncDispatch();
    loadTrips();
    return () => {
      disconnectLive();
      stopLocation();
    };
  }, [live, syncDispatch, showTrip, loadTrips]);

  // Safety-net polling while online or mid-trip in case a socket message is missed.
  useEffect(() => {
    if (!live || (!isOnline && activeTrip.stage === 'IDLE')) return;
    const t = setInterval(() => {
      syncDispatch();
    }, 5000);
    return () => clearInterval(t);
  }, [live, isOnline, activeTrip.stage, syncDispatch]);

  const todayTrips = trips.filter((t) => t.date.startsWith('Today'));
  const onlineMs = shift.bankedMs + (shift.onlineSince ? Date.now() - shift.onlineSince : 0);
  const mins = Math.floor(onlineMs / 60000);
  const todayStats = {
    tripsCount: todayTrips.length,
    hoursOnline: `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`,
    earningsTotal: todayTrips.reduce((acc, t) => acc + t.driverShare, 0),
    acceptanceRate: shift.offered ? Math.round((shift.accepted / shift.offered) * 100) : 100,
  };

  const loginPhone = (phone: string) => setSession((s) => ({ ...s, phone }));

  /**
   * Server KYC → the fields the rest of the app already reads: session.kycStatus
   * (approved or not), isOnboarded (application sent), documents, and profile.
   */
  const applyKyc = useCallback((state: PartnerState) => {
    const p = state.partner;
    const v = p.details?.vehicle || {};
    setKyc(state);
    setSession((s) => ({ ...s, role: p.role === 'medicine_delivery' ? 'medicine_delivery' : 'driver', isOnboarded: p.status !== 'draft', kycStatus: p.status === 'approved' ? 'approved' : 'pending' }));
    setDocuments(
      state.documents.map((d) => ({
        id: d.type,
        title: d.title,
        description: d.description,
        status: d.state === 'expired' ? 'missing' : d.state,
        expiryDate: isoToDmy(d.document?.expiryDate) || undefined,
        rejectionReason: d.state === 'expired' ? 'Expired — upload a valid one' : d.document?.rejectionReason || undefined,
      })),
    );
    setProfile((pr) => ({
      ...pr,
      ...(p.displayName ? { name: p.displayName } : {}),
      ...(p.details?.email !== undefined ? { email: p.details.email } : {}),
      ...(p.details?.experienceYears !== undefined ? { experienceYears: p.details.experienceYears } : {}),
      ...(v.type ? { vehicleType: String(v.type).toUpperCase() as DriverProfile['vehicleType'] } : {}),
      ...(v.plate ? { vehiclePlate: v.plate } : {}),
      ...(v.model ? { vehicleModel: v.model } : {}),
      ...(v.equipment ? { equipment: v.equipment } : {}),
    }));
  }, []);

  const refreshKyc = useCallback(async () => {
    try {
      const state = await partnerApi.me();
      applyKyc(state);
      return state;
    } catch {
      return null;
    }
  }, [applyKyc]);

  // Keep KYC in step with the server whenever the app opens signed in.
  useEffect(() => {
    if (hydrated && session.isLoggedIn) refreshKyc();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, session.isLoggedIn]);

  // Push notifications: this device registers with the server while signed in.
  useEffect(() => {
    if (!hydrated || !session.isLoggedIn) return;
    initPush();
    return stopPush;
  }, [hydrated, session.isLoggedIn]);

  /** Checks the code with the server, then signs in. Throws ApiError on a wrong/expired code. */
  const verifyOtp = async (phone: string, otp: string, role?: DriverRole) => {
    const { user } = await authApi.verifyOtp(phone, otp, role);
    const samePerson = session.phone === localPhone(user.phone) && (session.role ?? 'driver') === user.role;
    // A different person (or the same number's other login) on this phone starts fresh.
    setSession((s) => (samePerson ? { ...s, isLoggedIn: true, role: user.role } : { ...FIRST_RUN_SESSION, phone: localPhone(user.phone), isLoggedIn: true, role: user.role }));
    setProfile((p) => ({ ...(samePerson ? p : INITIAL_DRIVER), phone: localPhone(user.phone), ...(user.name ? { name: user.name } : {}) }));
    if (!samePerson) setDocuments(INITIAL_DOCUMENTS);
    // Where to go next comes from the server (KYC is reviewed in the admin panel).
    const state = await partnerApi.me();
    applyKyc(state);
    return { isOnboarded: state.partner.status !== 'draft', kycStatus: state.partner.status === 'approved' ? ('approved' as const) : ('pending' as const), state };
  };

  // Session revoked on the server (blocked, signed out everywhere).
  useEffect(() => setSessionExpiredHandler(() => setSession((s) => ({ ...s, isLoggedIn: false }))), []);

  const updateProfile = (details: Partial<DriverProfile>) => setProfile((p) => ({ ...p, ...details }));

  const submitKyc = async () => {
    applyKyc(await partnerApi.submit());
  };

  const toggleOnline = async () => {
    if (activeTrip.stage !== 'IDLE') return; // cannot go offline during an emergency trip
    const goingOnline = !isOnline;
    try {
      if (goingOnline && !(await startLocation())) {
        Alert.alert('Location needed', 'Allow location access so emergencies near you can reach you.');
        return;
      }
      await driverApi.setOnline(goingOnline);
      if (!goingOnline) stopLocation();
      setShift((s) => {
        const base = s.day === today() ? s : freshShift();
        return goingOnline
          ? { ...base, onlineSince: base.onlineSince ?? Date.now() }
          : base.onlineSince
            ? { ...base, bankedMs: base.bankedMs + (Date.now() - base.onlineSince), onlineSince: null }
            : base;
      });
      if (!goingOnline) setIncomingRequest(null);
    } catch (e) {
      if (goingOnline) stopLocation();
      Alert.alert(goingOnline ? 'Could not go online' : 'Could not go offline', errorText(e));
    }
  };

  const acceptRequest = async (): Promise<boolean> => {
    if (!incomingRequest) return false;
    const id = incomingRequest.id;
    try {
      const trip = await driverApi.accept(id);
      setIncomingRequest(null);
      showTrip(trip);
      setShift((s) => ({ ...s, accepted: s.accepted + 1 }));
      return true;
    } catch (e) {
      setIncomingRequest(null);
      Alert.alert('Request no longer available', errorText(e));
      return false;
    }
  };

  const declineRequest = (reason?: string) => {
    const id = incomingRequest?.id;
    setIncomingRequest(null);
    // The server also times offers out on its own, so a failure here is harmless.
    if (id) driverApi.decline(id, reason).catch(() => {});
  };

  const advanceTripStage = async () => {
    const id = activeTrip.request?.id;
    if (!id || activeTrip.stage === 'REACHED') return; // REACHED → COMPLETED goes through completeTrip
    // Show the next step straight away; the server's answer confirms it, or puts the trip back.
    const from = activeTrip.stage;
    const to = nextStage(from);
    setActiveTrip((prev) =>
      prev.request?.id !== id ? prev : { ...prev, stage: to, progress: to === 'ARRIVED' || to === 'REACHED' ? 1 : 0.05, etaMinutes: null, kmLeft: null },
    );
    advancing.current = true;
    try {
      const trip = await driverApi.advance(id);
      advancing.current = false;
      showTrip(trip);
    } catch (e) {
      advancing.current = false;
      setActiveTrip((prev) => (prev.request?.id === id && prev.stage === to ? { ...prev, stage: from } : prev));
      Alert.alert('Could not update the trip', errorText(e));
      syncDispatch();
    }
  };

  const completeTrip = async (cashCollected: boolean, rating: number): Promise<boolean> => {
    const req = activeTrip.request;
    if (!req) return false;
    let done: ServerTrip;
    try {
      done = await driverApi.advance(req.id, cashCollected);
    } catch (e) {
      Alert.alert('Could not close the trip', errorText(e));
      return false;
    }
    setTrips((prev) => [toTripRecord(done), ...prev.filter((t) => t.id !== done.id)]);
    // Earnings now live on the server ledger (Earnings screen reads /driver/earnings).
    setActiveTrip({ ...IDLE_TRIP, patientRating: rating });
    loadTrips();
    return true;
  };

  const logout = () => {
    if (isOnline) driverApi.setOnline(false).catch(() => {});
    if (isRider) deliveryApi.setOnline(false).catch(() => {});
    disconnectLive();
    stopLocation();
    authApi.logout();
    setSession(FIRST_RUN_SESSION);
    setShift(freshShift());
    setIncomingRequest(null);
    setActiveTrip(IDLE_TRIP);
    setProfile(INITIAL_DRIVER);
    setDocuments(INITIAL_DOCUMENTS);
    setKyc(null);
    setTrips(SAMPLE_PAST_TRIPS);
    setTransactions(SAMPLE_TRANSACTIONS);
  };

  const value: DriverStoreContextType = {
    hydrated,
    session,
    profile,
    documents,
    isOnline,
    incomingRequest,
    activeTrip,
    trips,
    transactions,
    todayStats,
    loginPhone,
    verifyOtp,
    isRider,
    updateProfile,
    kyc,
    refreshKyc,
    applyKyc,
    submitKyc,
    toggleOnline,
    syncDispatch,
    acceptRequest,
    declineRequest,
    advanceTripStage,
    completeTrip,
    logout,
  };

  const riderActive = hydrated && session.isLoggedIn && session.kycStatus === 'approved' && isRider;
  return (
    <DriverContext.Provider value={value}>
      <DeliveryStoreProvider active={riderActive}>{children}</DeliveryStoreProvider>
    </DriverContext.Provider>
  );
}

export function useDriverStore() {
  const ctx = useContext(DriverContext);
  if (!ctx) throw new Error('useDriverStore must be used within DriverStoreProvider');
  return ctx;
}
