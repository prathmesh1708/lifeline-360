import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { deliveryApi, type DeliveryJob, type DeliveryOffer } from '../api/delivery';
import { connectLive, disconnectLive, driverApi, setLocationSender, startLocation, stopLocation } from '../api/dispatch';
import { ApiError } from '../api/client';

/**
 * The medicine delivery rider's live state: online switch, the offer on
 * screen, the delivery in hand and finished deliveries. Kept apart from the
 * ambulance driver's store — the two logins never share offers or trips.
 * Rendered inside DriverStoreProvider, which says when it is `active`.
 */
type DeliveryStoreValue = {
  /** True when the signed-in login is an approved medicine delivery rider. */
  active: boolean;
  online: boolean;
  offer: DeliveryOffer | null;
  job: DeliveryJob | null;
  history: DeliveryJob[];
  busy: boolean;
  sync: () => Promise<void>;
  toggleOnline: () => Promise<void>;
  accept: () => Promise<boolean>;
  decline: (reason?: string) => Promise<void>;
  pickup: () => Promise<void>;
  /** Throws ApiError (fieldErrors.otp) when the code is wrong. */
  deliver: (otp: string, cashCollected: boolean) => Promise<void>;
  loadHistory: () => Promise<void>;
};

const Ctx = createContext<DeliveryStoreValue | null>(null);

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

export function DeliveryStoreProvider({ active, children }: { active: boolean; children: React.ReactNode }) {
  const [online, setOnline] = useState(false);
  const [offer, setOffer] = useState<DeliveryOffer | null>(null);
  const [job, setJob] = useState<DeliveryJob | null>(null);
  const [history, setHistory] = useState<DeliveryJob[]>([]);
  const [busy, setBusy] = useState(false);
  const acting = useRef(false);

  const sync = useCallback(async () => {
    try {
      const s = await deliveryApi.state();
      setOnline(s.presence.online);
      if (!acting.current) {
        setOffer(s.offer);
        setJob(s.job);
      }
      if (s.presence.online || s.job) startLocation();
    } catch {
      // Offline or not approved yet — keep what we have.
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await deliveryApi.jobs());
    } catch {
      // keep the last list
    }
  }, []);

  // Live connection while an approved rider is signed in: offers arrive instantly.
  useEffect(() => {
    if (!active) return;
    setLocationSender((loc) => deliveryApi.sendLocation(loc));
    connectLive({
      connect: () => sync(),
      'delivery:offer': (o: DeliveryOffer) => setOffer(o),
      'delivery:expired': (o: { id: string }) => setOffer((cur) => (cur?.id === String(o.id) ? null : cur)),
      'delivery:cancelled': (o: { id: string; code: string; reason?: string }) => {
        setOffer((cur) => (cur?.id === String(o.id) ? null : cur));
        setJob((cur) => {
          if (cur?.id !== String(o.id)) return cur;
          Alert.alert('Delivery called off', o.reason ? `${o.code}: ${o.reason}` : `${o.code} no longer needs you. You are free for the next one.`);
          return null;
        });
      },
      notification: () => sync(),
    });
    sync();
    loadHistory();
    return () => {
      disconnectLive();
      stopLocation();
      setLocationSender((loc) => driverApi.sendLocation(loc));
      setOnline(false);
      setOffer(null);
      setJob(null);
      setHistory([]);
    };
  }, [active, sync, loadHistory]);

  // Safety-net polling while online or carrying something, in case a socket message is missed.
  useEffect(() => {
    if (!active || (!online && !job)) return;
    const t = setInterval(() => {
      sync();
    }, 5000);
    return () => clearInterval(t);
  }, [active, online, job, sync]);

  const run = async <T,>(fn: () => Promise<T>) => {
    acting.current = true;
    setBusy(true);
    try {
      return await fn();
    } finally {
      acting.current = false;
      setBusy(false);
    }
  };

  const toggleOnline = async () => {
    const goingOnline = !online;
    try {
      if (goingOnline && !(await startLocation())) {
        Alert.alert('Location needed', 'Allow location access so pharmacies near you can send you deliveries.');
        return;
      }
      await run(() => deliveryApi.setOnline(goingOnline));
      setOnline(goingOnline);
      if (!goingOnline) {
        if (!job) stopLocation();
        setOffer(null);
      }
    } catch (e) {
      if (goingOnline) stopLocation();
      Alert.alert(goingOnline ? 'Could not go online' : 'Could not go offline', errorText(e));
    }
  };

  const accept = async () => {
    if (!offer) return false;
    try {
      const taken = await run(() => deliveryApi.accept(offer.id));
      setOffer(null);
      setJob(taken);
      return true;
    } catch (e) {
      setOffer(null);
      Alert.alert('Not available', errorText(e));
      return false;
    }
  };

  const decline = async (reason = '') => {
    const id = offer?.id;
    setOffer(null);
    if (id) await deliveryApi.decline(id, reason).catch(() => {});
  };

  const pickup = async () => {
    if (!job) return;
    try {
      setJob(await run(() => deliveryApi.pickup(job.id)));
    } catch (e) {
      Alert.alert('Could not update', errorText(e));
      sync();
    }
  };

  const deliver = async (otp: string, cashCollected: boolean) => {
    if (!job) return;
    await run(() => deliveryApi.delivered(job.id, { otp, cashCollected }));
    setJob(null);
    loadHistory();
  };

  const value: DeliveryStoreValue = { active, online, offer, job, history, busy, sync, toggleOnline, accept, decline, pickup, deliver, loadHistory };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDeliveryStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useDeliveryStore must be used within DeliveryStoreProvider');
  return ctx;
}
