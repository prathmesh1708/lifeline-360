import AsyncStorage from '@/modules/app-kit/native/async-storage';
import { API_URL } from './config';

/**
 * Minimal fetch client for the Lifeline 360 API.
 * - Keeps the session (access + refresh token) in AsyncStorage.
 * - On an expired access token it refreshes once (shared by parallel calls) and retries.
 * - Errors come back as ApiError with the server's message and field errors.
 *
 * Same file in the User, Driver and Partner apps; only config.ts and SESSION_KEY differ.
 */

// Each web app keeps its own session: one browser can be signed in to /app, /driver and /partner at
// once. In the two-login apps the storage shim files this under the login's own scope as well
// (app-kit/login-scope.ts), so both logins can be signed in side by side.
const SESSION_KEY = 'll.partner.session.v1';

export type Session = { accessToken: string; refreshToken: string };

export class ApiError extends Error {
  status: number;
  code?: string;
  fieldErrors?: Record<string, string>;
  constructor(message: string, status: number, code?: string, fieldErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

let session: Session | null = null;
let loaded = false;
let refreshing: Promise<boolean> | null = null;
let onExpired: () => void = () => {};

/** The store registers this so a dead session sends the person back to sign-in. */
export function setSessionExpiredHandler(fn: () => void) {
  onExpired = fn;
}

export async function loadSession(): Promise<Session | null> {
  if (!loaded) {
    try {
      const raw = await AsyncStorage.getItem(SESSION_KEY);
      session = raw ? JSON.parse(raw) : null;
    } catch {
      session = null;
    }
    loaded = true;
  }
  return session;
}

export async function saveSession(next: Session | null) {
  session = next;
  loaded = true;
  if (next) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(next));
  else await AsyncStorage.removeItem(SESSION_KEY);
}

/**
 * Which of this app's two logins the browser is on, set from the URL by
 * index.tsx. Sign-in sends it, so a phone number that already has one of the
 * two logins can still reach the other: without a role the server falls back
 * to the number's existing login, which is what made every sign-in land in the
 * same panel. Web only — the mobile app has one login per install.
 */
let loginRole: string | null = null;

export function setLoginRole(role: string | null) {
  loginRole = role;
}

async function send(method: string, path: string, body?: unknown, token?: string) {
  // The sign-in call carries the login the URL named, unless the caller chose one itself.
  const payload =
    path === '/auth/otp/verify' && loginRole && body && typeof body === 'object' && (body as any).role === undefined
      ? { ...(body as Record<string, unknown>), role: loginRole }
      : body;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach Lifeline 360. Check your internet connection and try again.', 0, 'NETWORK');
  }
  const data = await res.json().catch(() => null);
  // No JSON from a 5xx (or a 502/503/504) means the server itself couldn't be reached — down, restarting,
  // or behind a gateway — not that it rejected the request.
  if (res.status >= 502 || (!data && res.status >= 500)) {
    throw new ApiError('Lifeline 360 is not reachable right now. Please try again in a moment.', res.status, 'UNREACHABLE');
  }
  if (!res.ok || !data || data.success === false) {
    // In development the server adds its stack trace: show it so a real 500 can be traced.
    if (import.meta.env.DEV && data?.stack) console.error(`[api] ${method} ${path} → ${res.status}\n${data.stack}`);
    throw new ApiError(data?.message || 'Something went wrong. Please try again.', res.status, data?.code, data?.fieldErrors);
  }
  return data;
}

/** Seconds until the access token expires (from its JWT `exp`), or null if it can't be read. */
function secondsLeft(token: string): number | null {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')));
    return typeof exp === 'number' ? exp - Date.now() / 1000 : null;
  } catch {
    return null;
  }
}

/** One refresh at a time, shared by every call that needs it. */
function refreshOnce(): Promise<boolean> {
  refreshing ??= refreshSession().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function refreshSession(): Promise<boolean> {
  const current = await loadSession();
  if (!current?.refreshToken) return false;
  try {
    const { data } = await send('POST', '/auth/refresh', { refreshToken: current.refreshToken });
    await saveSession({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    return true;
  } catch (err) {
    // Only a definite "no" from the server ends the session; a network blip keeps it.
    if (err instanceof ApiError && err.status === 401) {
      await saveSession(null);
      onExpired();
    }
    return false;
  }
}

/** Call the API. `auth` adds the access token and handles silent refresh. */
export async function api<T = any>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
  if (!auth) return send(method, path, body);

  let current = await loadSession();
  if (!current) throw new ApiError('Please sign in again.', 401, 'NO_SESSION');
  // Refresh just before the access token runs out, so requests never go out with a dead token
  // (each of those shows up as a 401 in the browser console even though it recovers).
  const left = secondsLeft(current.accessToken);
  if (left !== null && left < 30) {
    await refreshOnce();
    current = await loadSession();
    if (!current) throw new ApiError('Please sign in again.', 401, 'NO_SESSION');
  }
  try {
    return await send(method, path, body, current.accessToken);
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401 || err.code !== 'TOKEN_EXPIRED') {
      if (
        err instanceof ApiError &&
        ((err.status === 401 && err.code !== 'NO_SESSION') || (err.status === 403 && err.code === 'ACCOUNT_BLOCKED'))
      ) {
        await saveSession(null);
        onExpired();
      }
      throw err;
    }
    if (!(await refreshOnce())) throw err;
    return send(method, path, body, session!.accessToken);
  }
}
