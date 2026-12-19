import AsyncStorage from '@/modules/app-kit/native/async-storage';
import { AppState } from '@/modules/app-kit/rn';
import { useEffect, useState } from 'react';
import * as C from '../data/catalog';
import { api } from './client';
import { API_URL } from './config';
import { setContent } from './content';

/**
 * Loads the catalogue (doctors, medicines, lab tests, nursing, ambulance types,
 * hospitals, blood banks, membership) and the app's start-up settings from the
 * backend, which the admin panel manages.
 *
 * Screens read the lists exported by data/catalog.ts. Rather than change every
 * screen, this fills those same lists in place: first from the copy saved on the
 * phone (instant), then from the server. The splash screen waits for this
 * (see `catalogReady`) so screens draw with live data. If the server can't be
 * reached, the built-in demo data in data/catalog.ts stays.
 */

const CACHE_KEY = 'll.catalog.v1';
const ORIGIN = API_URL.replace(/\/api\/v1$/, '');

type Snapshot = Record<string, any[]> & { version: string };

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
};

/** Start-up settings from /public/bootstrap (service on/off, banners etc.). */
export const appConfig: {
  services: Record<string, boolean>;
  settings: Record<string, unknown>;
  banners: AppBanner[];
  /** Show the banners built into the app: the server hasn't answered yet, or has never had any. */
  builtInBanners: boolean;
  /** Texts and pictures an admin changed; read them with content() from ./content. */
  content: Record<string, any>;
} = { services: {}, settings: {}, banners: [], builtInBanners: true, content: {} };

const applyConfig = (config: Partial<typeof appConfig>) => {
  Object.assign(appConfig, config);
  setContent(appConfig.content);
};

/** India's emergency number, from Admin → Web settings → Contact & address. */
export const emergencyNumber = () => String(appConfig.settings['emergency.number'] || '112');

/** True unless the admin switched this service off (Admin → Settings → Services on / off). */
export const serviceOn = (key: string) => appConfig.services[key] !== false;

export const fullUrl = (u?: string) =>
  !u ? '' : u.startsWith('/') ? `${ORIGIN}${u}` : u;
// Every list the server fills. The database is the only source: an empty list
// from the server means empty, and the built-in demo entries are never shown.
let everApplied = false;
const replace = <T>(target: T[], next: T[]) => {
  target.splice(0, target.length, ...next);
};
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/**
 * Ambulance price before the trip distance is known, from the admin's prices:
 * "₹1,200 – 1,500" with a maximum, "From ₹500 + ₹20/km" without one.
 */
export function fareText(x: { fareMin?: number; fareMax?: number; baseFare?: number; perKm?: number }): string {
  const from = Math.max(x.fareMin || 0, x.baseFare || 0);
  if (x.fareMax && x.fareMax > from) return `${rupees(from)} – ${x.fareMax.toLocaleString('en-IN')}`;
  if (x.perKm && !x.fareMax) return from ? `From ${rupees(from)} + ${rupees(x.perKm)}/km` : `${rupees(x.perKm)}/km`;
  return rupees(from);
}

/** The admin's delivery charge for this many rupees of medicines, and how much more makes delivery free. */
export function deliveryFor(goods: number): { fee: number; toFree: number } {
  const fee = Number(appConfig.settings['medicine.deliveryFee'] ?? 0) || 0;
  const freeAbove = Number(appConfig.settings['medicine.freeDeliveryAbove'] ?? 0) || 0; // 0 = never free
  if (!goods || !fee || (freeAbove && goods >= freeAbove)) return { fee: 0, toFree: 0 };
  return { fee, toFree: freeAbove ? freeAbove - goods : 0 };
}

// The built-in lists, kept so local photos, distances and ETAs can be reused for known ids.
const BUILT_IN = {
  doctors: new Map(C.doctors.map(d => [d.id, d])),
  ambulanceTypes: new Map(C.ambulanceTypes.map(a => [a.id, a])),
  hospitals: new Map(C.hospitals.map(h => [h.id, h])),
  bloodBanks: new Map(C.bloodBanks.map(b => [b.id, b])),
};

/** Server shapes → the shapes the screens already use. */
function apply(s: Snapshot) {
  replace(
    C.specialties,
    s.specialties.map(x => ({ id: x.id, label: x.label, role: x.role })),
  );
  replace(
    C.doctors,
    s.doctors.map((x): C.Doctor => {
      const known = BUILT_IN.doctors.get(x.id);
      return {
        id: x.id,
        name: x.name,
        photo: x.photoUrl ? { uri: fullUrl(x.photoUrl) } : known?.photo,
        specialty: x.specialty,
        role: x.role,
        degree: x.degree,
        exp: x.experienceYears,
        rating: Number(x.rating).toFixed(1),
        reviews: x.reviews,
        feeClinic: x.feeClinic,
        feeVideo: x.feeVideo,
        clinic: x.clinic,
        area: x.area,
        distance: known?.distance ?? x.city ?? '',
        languages: (x.languages || []).join(', '),
        about: x.about,
        next: x.availability,
      };
    }),
  );
  replace(
    C.medCategories,
    s['medicine-categories'].map(x => ({
      id: x.id,
      label: x.label,
      tint: { bg: x.tintBg, fg: x.tintFg },
    })),
  );
  replace(
    C.medicines,
    s.medicines.map(x => ({
      id: x.id,
      name: x.name,
      pack: x.pack,
      mrp: x.mrp,
      price: x.price,
      rx: x.rx,
      category: x.category,
      maker: x.maker,
      about: x.about,
      image: x.imageUrl ? fullUrl(x.imageUrl) : '',
    })),
  );
  replace(
    C.labItems,
    s['lab-tests'].map(x => ({
      id: x.id,
      name: x.name,
      kind: x.kind,
      tests: x.testsCount,
      price: x.price,
      mrp: x.mrp,
      tat: x.turnaround,
      sample: x.sample,
      prep: x.preparation,
      includes: x.includes,
      labId: x.labId || '',
      labName: x.labName || '',
    })),
  );
  replace(
    C.labSlots,
    s['lab-slots'].map(x => x.label),
  );
  replace(
    C.nursingServices,
    s['nursing-services'].map(x => ({
      id: x.id,
      name: x.name,
      short: x.short,
      about: x.about,
      packages: x.packages.map((p: any) => ({
        id: p.code,
        label: p.label,
        price: p.price,
        note: p.note,
      })),
    })),
  );
  replace(
    C.ambulanceTypes,
    s['ambulance-types'].map(x => ({
      id: x.id,
      name: x.name,
      short: x.short,
      note: x.note,
      eta: BUILT_IN.ambulanceTypes.get(x.id)?.eta ?? '—',
      fare: fareText(x),
    })),
  );
  replace(
    C.hospitals,
    s.hospitals.map(x => ({
      id: x.id,
      name: x.name,
      area: x.area || x.city,
      distance: BUILT_IN.hospitals.get(x.id)?.distance ?? x.city,
      ayushman: x.ayushman,
      emergency: x.emergency24x7,
      location: x.location?.lat != null ? { lat: x.location.lat, lng: x.location.lng } : undefined,
    })),
  );
  replace(
    C.bloodBanks,
    s['blood-banks'].map(x => ({
      id: x.id,
      name: x.name,
      area: x.area || x.city,
      distance: BUILT_IN.bloodBanks.get(x.id)?.distance ?? x.city,
      open: x.hours,
      // Which groups the bank holds, never how many units: the server stops
      // sending the counts at all (see public/catalog.controller.js).
      groups: (x.groups || []) as string[],
    })),
  );
  replace(
    C.membershipPlans,
    s['membership-plans'].map(x => ({
      id: x.id,
      name: x.name,
      note: x.description,
      price: x.price,
      familyMembers: x.familyMembers ?? 1,
      featured: x.featured,
    })),
  );
  replace(
    C.membershipBenefits,
    s['membership-benefits'].map(x => ({
      id: x.id,
      title: x.title,
      text: x.text,
    })),
  );
}

/** Screens subscribe so they re-render when a fresh catalogue arrives. */
const listeners = new Set<() => void>();
let catalogVersion = 0;

function applySafely(s: Snapshot) {
  try {
    apply(s);
    everApplied = true;
    catalogVersion++;
    listeners.forEach(fn => fn());
    return true;
  } catch (e) {
    console.warn('[catalog] could not apply catalogue', e);
    return false;
  }
}

async function load() {
  // 1. Last saved copy — instant, works offline.
  let cachedVersion = '';
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw) {
      const cached = JSON.parse(raw);
      if (applySafely(cached.catalog)) cachedVersion = cached.catalog.version;
      applyConfig(cached.config ?? {});
    }
  } catch {}

  // 2. Fresh copy from the server.
  try {
    const [catalog, boot] = await Promise.all([
      api<{ data: Snapshot }>('GET', '/public/catalog', undefined, false),
      api<{
        data: {
          services: Record<string, boolean>;
          settings: Record<string, unknown>;
          banners?: AppBanner[];
          builtInBanners?: boolean;
          content?: Record<string, any>;
        };
      }>('GET', '/public/bootstrap?app=user', undefined, false),
    ]);
    const config = {
      services: boot.data.services,
      settings: boot.data.settings,
      banners: boot.data.banners ?? [],
      builtInBanners: boot.data.builtInBanners ?? !boot.data.banners?.length,
      content: boot.data.content ?? {},
    };
    const configChanged = JSON.stringify(config) !== JSON.stringify(appConfig);
    applyConfig(config);
    if (catalog.data.version !== cachedVersion) applySafely(catalog.data);
    else if (configChanged) {
      // Banners or service switches changed: redraw screens that read appConfig.
      catalogVersion++;
      listeners.forEach(fn => fn());
    }
    await AsyncStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ catalog: catalog.data, config }),
    );
  } catch (e) {
    console.warn('[catalog] server unreachable, using saved catalogue:', (e as Error).message);
    if (!everApplied) {
      // Never loaded from the server: show empty lists rather than demo data.
      for (const list of [C.specialties, C.doctors, C.medCategories, C.medicines, C.labItems, C.nursingServices, C.caretakers, C.ambulanceTypes, C.hospitals, C.bloodBanks, C.membershipPlans, C.membershipBenefits, C.labSlots] as any[][]) list.splice(0, list.length);
      catalogVersion++;
      listeners.forEach(fn => fn());
    }
  }
}

let loading: Promise<void> | null = null;
const runLoad = () => {
  const p = load().finally(() => {
    if (loading === p) loading = null;
  });
  loading = p;
  return p;
};

/** Starts loading once; resolves when done or after `timeoutMs`, whichever is first. */
export function catalogReady(timeoutMs = 4000): Promise<void> {
  const active = loading ?? runLoad();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  return Promise.race([active, timeout]).finally(() => clearTimeout(timer));
}

/** Re-fetch the catalogue when the app returns to the foreground, so admin edits show up without a restart. */
let lastRefresh = Date.now();
export function refreshCatalog(minGapMs = 10_000) {
  if (loading || Date.now() - lastRefresh < minGapMs) return;
  lastRefresh = Date.now();
  runLoad();
}
AppState?.addEventListener?.('change', (state) => {
  if (state === 'active') refreshCatalog();
});

/**
 * Re-fetches on mount and every 30 s while the screen is open, so a price the
 * admin changes reaches it. Returns a number that changes whenever the
 * catalogue or the settings do.
 */
export function useCatalogVersion(): number {
  const [v, setV] = useState(catalogVersion);
  useEffect(() => {
    const fn = () => setV(catalogVersion);
    listeners.add(fn);
    refreshCatalog();
    const timer = setInterval(() => refreshCatalog(), 30_000);
    return () => {
      clearInterval(timer);
      listeners.delete(fn);
    };
  }, []);
  return v;
}
