import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import Geolocation from '@react-native-community/geolocation';

/**
 * The phone's location, and what to do when it is off. Same file in the User,
 * Driver and Partner apps.
 *
 *   denied   refused this time; asking again is allowed
 *   blocked  refused for good; only the phone's (or browser's) settings can undo it
 *   off      allowed, but location/GPS is switched off on the device
 */
export type Point = { lat: number; lng: number };
export type LocationStatus = 'ok' | 'denied' | 'blocked' | 'off';
export type LocationResult = { status: LocationStatus; point: Point | null };

/** Browser permission: 'granted' | 'denied' | 'prompt', or null where browsers don't say. */
const webPermission = async (): Promise<any> => {
  try {
    return await (globalThis as any).navigator.permissions.query({ name: 'geolocation' });
  } catch {
    return null;
  }
};

/** Precise and approximate are requested together: Android 12+ can ignore a request for precise alone. */
export async function askPermission(ask: boolean, why: string): Promise<'ok' | 'denied' | 'blocked'> {
  if (Platform.OS === 'web') {
    const p = await webPermission();
    if (p?.state === 'denied') return 'blocked';
    return p?.state === 'prompt' && !ask ? 'denied' : 'ok';
  }
  if (Platform.OS !== 'android') return 'ok'; // iOS asks on the first fix
  const { ACCESS_FINE_LOCATION: fine, ACCESS_COARSE_LOCATION: coarse } = PermissionsAndroid.PERMISSIONS;
  if ((await PermissionsAndroid.check(fine)) || (await PermissionsAndroid.check(coarse))) return 'ok';
  if (!ask) return 'denied';
  const r = await PermissionsAndroid.requestMultiple([fine, coarse]);
  const { GRANTED, NEVER_ASK_AGAIN } = PermissionsAndroid.RESULTS;
  if (r[fine] === GRANTED || r[coarse] === GRANTED) return 'ok';
  if (r[fine] === NEVER_ASK_AGAIN) return 'blocked';
  console.log(`[location] refused: ${why}`);
  return 'denied';
}

const fix = (precise: boolean, timeout: number, maximumAge: number) =>
  new Promise<{ point?: Point; code?: number }>((resolve) => {
    Geolocation.getCurrentPosition(
      (pos) => resolve({ point: { lat: pos.coords.latitude, lng: pos.coords.longitude } }),
      (err) => resolve({ code: err?.code ?? 2 }),
      { enableHighAccuracy: precise, timeout, maximumAge },
    );
  });

/**
 * One location fix. `precise` waits for GPS (a pickup point) and falls back to
 * the network position, which still works indoors; otherwise the quick network
 * position is enough (what is nearby).
 */
export async function getLocation({ precise = false, ask = true, why = 'to show what is near you' } = {}): Promise<LocationResult> {
  const allowed = await askPermission(ask, why);
  if (allowed !== 'ok') return { status: allowed, point: null };
  let r = await fix(precise, 10000, precise ? 60000 : 300000);
  if (!r.point && r.code !== 1) r = await fix(!precise, 8000, 300000);
  if (r.point) return { status: 'ok', point: r.point };
  if (r.code === 1) return { status: Platform.OS === 'web' && (await webPermission())?.state === 'prompt' ? 'denied' : 'blocked', point: null };
  return { status: 'off', point: null };
}

/** Opens the right settings page (browsers can't be opened there, so they get the steps). */
export function openLocationSettings(status: LocationStatus) {
  if (Platform.OS === 'web') {
    Alert.alert(
      'Turn on location',
      status === 'off'
        ? 'Switch on location in your phone or computer settings, then come back to this page.'
        : 'Tap the icon beside the web address, set Location to Allow, then come back to this page.',
    );
  } else if (Platform.OS === 'android' && status === 'off') {
    Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => Linking.openSettings());
  } else {
    Linking.openSettings();
  }
}

/** "Turn on your location" popup. `retry` runs when the app may simply ask again. */
export function alertLocationOff(status: LocationStatus, text: string, retry?: () => void) {
  if (status === 'ok') return;
  Alert.alert('Turn on your location', text, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Turn on', onPress: () => (status === 'denied' && retry ? retry() : openLocationSettings(status)) },
  ]);
}

let prompted = false;

/**
 * The user's location for a screen, kept up to date when they switch it on in
 * settings and come back. `popup` shows the "turn on" popup, once per app start.
 */
export function useMyLocation({ popup = '' } = {}) {
  const [state, setState] = useState<{ status: LocationStatus | 'loading'; point: Point | null }>({ status: 'loading', point: null });
  const status = useRef<LocationStatus | 'loading'>('loading');
  const live = useRef(true);
  const refresh = useCallback(async (ask = true) => {
    const r = await getLocation({ ask });
    status.current = r.status;
    if (live.current) setState(r);
    return r;
  }, []);
  const enable = useCallback(() => {
    if (status.current === 'denied') {
      refresh(true).then((r) => r.status !== 'ok' && r.status !== 'denied' && openLocationSettings(r.status));
    } else if (status.current !== 'loading' && status.current !== 'ok') openLocationSettings(status.current);
  }, [refresh]);

  useEffect(() => {
    live.current = true;
    refresh(true).then((r) => {
      if (!live.current || !popup || prompted || r.status === 'ok') return;
      prompted = true;
      alertLocationOff(r.status, popup, enable);
    });
    // A browser's permission bar can be left unanswered for ever: carry on without a position until it is.
    const waiting = setTimeout(() => {
      if (!live.current || status.current !== 'loading') return;
      status.current = 'denied';
      setState({ status: 'denied', point: null });
    }, 12000);
    // Back from settings: look again, without asking (the permission dialog itself also fires this).
    const recheck = () => {
      if (status.current !== 'ok' && status.current !== 'loading') refresh(false);
    };
    const sub = AppState.addEventListener('change', (s) => s === 'active' && recheck());
    let permission: any = null;
    if (Platform.OS === 'web') {
      webPermission().then((p) => {
        if (!p || !live.current) return;
        permission = p;
        p.onchange = recheck;
      });
    }
    return () => {
      live.current = false;
      clearTimeout(waiting);
      sub.remove();
      if (permission) permission.onchange = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { ...state, refresh, enable };
}
