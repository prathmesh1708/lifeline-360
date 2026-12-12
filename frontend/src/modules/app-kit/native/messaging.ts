/**
 * '@react-native-firebase/messaging' for the web: the few calls that each app's
 * api/push.ts makes, over the Firebase JS SDK (same project, same tokens).
 *
 * Two deliberate differences from the phone apps:
 *  - requestPermission() never opens the browser's permission prompt. It only
 *    reports what this browser already decided, so signing in cannot trigger an
 *    unasked-for prompt. Wire askWebPushPermission() to a visible control
 *    ("Turn on notifications") when the product wants to ask.
 *  - onTokenRefresh() does nothing: the JS SDK has no such event. A new token is
 *    picked up the next time the page registers one (i.e. the next sign-in).
 *
 * The SDK is imported only when a token is actually wanted, so browsers that
 * never grant permission never download it.
 */
import { env, isWebPushConfigured } from '@/config/env'

export const AuthorizationStatus = {
  NOT_DETERMINED: -1,
  DENIED: 0,
  AUTHORIZED: 1,
  PROVISIONAL: 2,
} as const

export type Messaging = { web: true }

/** Matches the native call shape; the web SDK is looked up when it is needed. */
export function getMessaging(): Messaging {
  return { web: true }
}

const usable = () =>
  isWebPushConfigured &&
  typeof window !== 'undefined' &&
  'Notification' in window &&
  'serviceWorker' in navigator

/** What this browser has already decided — never a prompt. */
export async function requestPermission(_messaging?: Messaging): Promise<number> {
  if (!usable()) return AuthorizationStatus.DENIED
  return Notification.permission === 'granted'
    ? AuthorizationStatus.AUTHORIZED
    : AuthorizationStatus.DENIED
}

/**
 * Opens the browser's prompt. Call it from a control the person tapped, never
 * on page load: browsers hold unprompted requests against the whole site.
 */
export async function askWebPushPermission(): Promise<boolean> {
  if (!usable()) return false
  if (Notification.permission === 'granted') return true
  return (await Notification.requestPermission()) === 'granted'
}

/** The worker that shows notifications while the tab is closed (public/firebase-messaging-sw.js). */
function worker(): Promise<ServiceWorkerRegistration> {
  const { apiKey, projectId, messagingSenderId, appId } = env.firebase
  // The worker is a plain file, so it reads the (public) config from its URL.
  const query = new URLSearchParams({ apiKey, projectId, messagingSenderId, appId })
  return navigator.serviceWorker.register(`/firebase-messaging-sw.js?${query}`, {
    scope: '/',
  })
}

type Sdk = {
  messaging: import('firebase/messaging').Messaging
  mod: typeof import('firebase/messaging')
}
let sdkPromise: Promise<Sdk> | null = null

function sdk(): Promise<Sdk> {
  if (!sdkPromise)
    sdkPromise = (async () => {
      const [{ getApps, initializeApp }, mod] = await Promise.all([
        import('firebase/app'),
        import('firebase/messaging'),
      ])
      if (!(await mod.isSupported()))
        throw new Error('This browser cannot take web push.')
      const app = getApps()[0] ?? initializeApp(env.firebase)
      return { messaging: mod.getMessaging(app), mod }
    })().catch((e) => {
      sdkPromise = null // let a later attempt try again
      throw e
    })
  return sdkPromise
}

/** '' while the browser has not granted permission — api/push.ts then registers nothing. */
export async function getToken(_messaging?: Messaging): Promise<string> {
  if (!usable() || Notification.permission !== 'granted') return ''
  const { messaging, mod } = await sdk()
  return mod.getToken(messaging, {
    vapidKey: env.firebaseVapidKey,
    serviceWorkerRegistration: await worker(),
  })
}

/** A push that arrives while the tab is open: the worker does not show those. */
export function onMessage(
  _messaging: Messaging,
  listener: (message: unknown) => void
): () => void {
  let off: (() => void) | null = null
  let cancelled = false
  if (usable() && Notification.permission === 'granted')
    sdk()
      .then(({ messaging, mod }) => {
        if (!cancelled) off = mod.onMessage(messaging, (payload) => listener(payload))
      })
      .catch(() => undefined)
  return () => {
    cancelled = true
    off?.()
  }
}

/** No such event in the JS SDK; kept so api/push.ts reads the same on both. */
export function onTokenRefresh(
  _messaging: Messaging,
  _listener: (token: string) => void
): () => void {
  return () => {}
}
