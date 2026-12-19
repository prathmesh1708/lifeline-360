import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { api } from './client';
import { API_URL, CLIENT_APP } from './config';
import { setContent } from './content';

/**
 * What the admin panel decides about this app: support numbers, banners, texts
 * and pictures, versions and maintenance (GET /public/bootstrap).
 *
 * Shown first from the copy saved on the phone (instant, works offline), then
 * from the server. Until either has answered, the app uses what it ships with.
 */

const CACHE_KEY = `ll.${CLIENT_APP}.config.v1`;
const ORIGIN = API_URL.replace(/\/api\/v1$/, '');

/** A banner the admin set up in Admin → App settings → Posters & banners. */
export type AppBanner = {
  id: string;
  title: string;
  accent?: string;
  subtitle?: string;
  imageUrl?: string;
  /** photo = photo with text, poster = the picture alone */
  style?: 'photo' | 'poster';
  ctaLabel?: string;
  background?: string;
  placement?: string;
  linkType?: 'none' | 'service' | 'screen' | 'url';
  linkValue?: string;
  /** Who sees it; empty = every login. */
  logins?: string[];
};

type AppConfig = {
  settings: Record<string, unknown>;
  banners: AppBanner[];
  /** Texts and pictures an admin changed; read them with content() from ./content. */
  content: Record<string, any>;
};

export const appConfig: AppConfig = { settings: {}, banners: [], content: {} };

/** A setting as text, or what the app ships with. */
export const setting = (key: string, builtIn = '') => String(appConfig.settings[key] || builtIn);

export const fullUrl = (u?: string) => (!u ? '' : u.startsWith('/') ? `${ORIGIN}${u}` : u);

const listeners = new Set<() => void>();
let version = 0;

function apply(next: Partial<AppConfig>) {
  const before = JSON.stringify(appConfig);
  Object.assign(appConfig, next);
  if (JSON.stringify(appConfig) === before) return;
  setContent(appConfig.content);
  version++;
  listeners.forEach((fn) => fn());
}

let savedCopy: Promise<void> | null = null;
const readSavedCopy = () =>
  (savedCopy ??= AsyncStorage.getItem(CACHE_KEY)
    .then((raw) => raw && apply(JSON.parse(raw)))
    .catch(() => {}) as Promise<void>);

async function load() {
  await readSavedCopy();
  try {
    const { data } = await api<{ data: AppConfig }>('GET', `/public/bootstrap?app=${CLIENT_APP}`, undefined, false);
    const config = { settings: data.settings, banners: data.banners ?? [], content: data.content ?? {} };
    apply(config);
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(config));
  } catch (e) {
    console.warn('[config] using saved or built-in settings:', (e as Error).message);
  }
}

let loading: Promise<void> | null = null;
let lastLoad = 0;
/** Reads the settings again, unless that happened moments ago. */
export function refreshConfig(minGapMs = 10_000): Promise<void> {
  if (loading) return loading;
  if (Date.now() - lastLoad < minGapMs) return Promise.resolve();
  lastLoad = Date.now();
  loading = load().finally(() => {
    loading = null;
  });
  return loading;
}

/** Resolves when the settings are in, or after `timeoutMs`, whichever is first. */
export const configReady = (timeoutMs = 4000) => Promise.race([refreshConfig(), new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);

// Changes made while the app was in the background show up when it returns.
AppState?.addEventListener?.('change', (state) => {
  if (state === 'active') refreshConfig();
});

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** Redraws the component when the admin changes something. Use it wherever content() or appConfig is read. */
export const useAppConfig = () => useSyncExternalStore(subscribe, () => version);
