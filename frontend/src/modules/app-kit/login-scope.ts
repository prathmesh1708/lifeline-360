/**
 * The two-login web apps: which login a URL is for, and keeping each login's
 * stored data apart.
 *
 * The Driver app serves ambulance drivers and medicine delivery riders; the
 * Partner app serves pharmacies and nurses/caretakers. On the server these are
 * separate accounts in separate collections (see backend accounts.js), and the
 * sign-in call takes the role, so the only thing missing on the web was a way
 * to say which login a visit is for. That is the URL:
 *
 *   /driver/ambulance   /driver/rider      /partner/pharmacy   /partner/nursing
 *
 * Each login also gets its own slot in localStorage, so one browser can hold
 * both at once and a pasted link opens the login it names rather than
 * whichever one signed in last.
 *
 * Web only: the mobile apps have one login per install and no URL.
 */
import { setStorageScope } from './native/async-storage'

export type AppName = 'driver' | 'partner'
export type DriverLoginRole = 'driver' | 'medicine_delivery'
export type PartnerLoginRole = 'vendor' | 'caretaker'
export type LoginRole = DriverLoginRole | PartnerLoginRole

type LoginEntry = {
  /** URL segment under /driver or /partner. */
  slug: string
  /** The role the server knows this login by. */
  role: LoginRole
  title: string
  desc: string
}

/** The logins each app offers, in the order the chooser lists them. */
export const APP_LOGINS: Record<AppName, LoginEntry[]> = {
  driver: [
    {
      slug: 'ambulance',
      role: 'driver',
      title: 'Ambulance driver',
      desc: 'Emergency trips and patient transport in your ambulance.',
    },
    {
      slug: 'rider',
      role: 'medicine_delivery',
      title: 'Medicine delivery',
      desc: 'Pick up medicines from partner pharmacies and deliver them nearby.',
    },
  ],
  partner: [
    {
      slug: 'pharmacy',
      role: 'vendor',
      title: 'Medicine vendor',
      desc: 'Run your pharmacy: orders, catalogue and payouts.',
    },
    {
      slug: 'nursing',
      role: 'caretaker',
      title: 'Nurse / caretaker',
      desc: 'Take home-care bookings for patients near you.',
    },
  ],
}

/** The login an app's URL segment names, or null when the segment is not one. */
export function loginForSlug(app: AppName, slug: string | undefined): LoginEntry | null {
  return APP_LOGINS[app].find((l) => l.slug === slug) ?? null
}

/** The login an app's role names. Falls back to the app's first login. */
export function loginForRole(app: AppName, role: string | null | undefined): LoginEntry {
  return APP_LOGINS[app].find((l) => l.role === role) ?? APP_LOGINS[app][0]
}

/** The localStorage scope for one login, e.g. "driver/medicine_delivery". */
export const scopeFor = (app: AppName, role: LoginRole) => `${app}/${role}`

/**
 * Points storage at one login's slot. Called from the app's entry file before
 * the store provider renders, so the api client and the store both read and
 * write that login's data and never another's.
 */
export function applyLoginScope(app: AppName, role: LoginRole) {
  // Set during render, not in an effect: the store provider below this reads
  // storage while it first renders, which happens before any effect runs.
  setStorageScope(scopeFor(app, role))
  migrateUnscopedSlot(app)
}

/** The keys each app kept before logins had their own slot. */
const LEGACY_KEYS: Record<AppName, { session: string; store: string }> = {
  driver: { session: 'll.driver.session.v1', store: '@lifeline360_driver_store_v2' },
  partner: { session: 'll.partner.session.v1', store: '@lifeline360_partner_store_v2' },
}

let migrated: Partial<Record<AppName, true>> = {}

/**
 * Moves a session saved before this change into the slot of the login it was
 * for, so nobody is signed out by the upgrade. The role comes from the stored
 * session; an older blob without one is the app's first login (ambulance
 * driver / pharmacy), which is how the stores already read a missing role.
 */
export function migrateUnscopedSlot(app: AppName) {
  if (migrated[app] || typeof window === 'undefined') return
  migrated[app] = true
  const { session, store } = LEGACY_KEYS[app]
  try {
    const ls = window.localStorage
    const rawStore = ls.getItem(store)
    const rawSession = ls.getItem(session)
    if (!rawStore && !rawSession) return
    let role: LoginRole = APP_LOGINS[app][0].role
    if (rawStore) {
      const parsed = JSON.parse(rawStore)
      role = loginForRole(app, parsed?.session?.role).role
    }
    const prefix = `${scopeFor(app, role)}/`
    // Never overwrite a slot that already holds a newer sign-in.
    if (rawStore && !ls.getItem(prefix + store)) ls.setItem(prefix + store, rawStore)
    if (rawSession && !ls.getItem(prefix + session))
      ls.setItem(prefix + session, rawSession)
    ls.removeItem(store)
    ls.removeItem(session)
  } catch {
    /* storage blocked, or a blob we cannot read: start fresh in the new slot */
  }
}

/** Test seam: lets a test run the migration again. */
export function resetMigrationForTests() {
  migrated = {}
}
