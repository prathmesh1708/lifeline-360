/**
 * Push notifications over Firebase Cloud Messaging.
 *
 * initPush() runs once the person is signed in: it asks for notification
 * permission, sends this device's FCM token to the server (POST /me/devices)
 * and keeps it up to date. stopPush() drops the listeners on sign-out.
 *
 * None of this is required for a notification to reach someone: the server
 * always writes it to the in-app inbox too, so a device that refuses
 * permission - or a build without Firebase configured - still sees everything.
 *
 * The browser build goes through the same calls: the web kit maps
 * '@react-native-firebase/messaging' onto the Firebase JS SDK.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import {
  AuthorizationStatus,
  getMessaging,
  getToken,
  onMessage,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import { meApi } from './me';

type DevicePlatform = 'android' | 'ios' | 'web';

let listeners: (() => void)[] = [];
let token = '';

const devicePlatform = (): DevicePlatform => (Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web');

/** The token this device registered, so sign-out can tell the server to forget it. */
export const currentPushToken = () => token;

/** Android 13+ asks at runtime; older Android grants on install; iOS and the browser ask here. */
async function permitted(): Promise<boolean> {
  if (Platform.OS === 'android') {
    if (typeof Platform.Version === 'number' && Platform.Version < 33) return true;
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }
  const status = await requestPermission(getMessaging());
  return status === AuthorizationStatus.AUTHORIZED || status === AuthorizationStatus.PROVISIONAL;
}

async function send(next: string) {
  if (!next || next === token) return;
  await meApi.registerDevice(next, devicePlatform());
  token = next;
}

/**
 * Asks for permission, registers this device's token, and watches for a new one.
 * `onForegroundMessage` is called when a push arrives while the app is open (the
 * system does not show those) - a good moment to pull the inbox again.
 */
export async function initPush(onForegroundMessage?: () => void): Promise<void> {
  if (listeners.length) return;
  try {
    if (!(await permitted())) return;
    const messaging = getMessaging();
    await send(await getToken(messaging));
    listeners.push(onTokenRefresh(messaging, (next) => send(next).catch(() => undefined)));
    listeners.push(onMessage(messaging, () => onForegroundMessage?.()));
  } catch {
    /* No Firebase in this build, permission refused, or no network: the inbox still works. */
  }
}

/** Stops listening and forgets the token (sign-out). */
export function stopPush(): void {
  listeners.forEach((off) => off());
  listeners = [];
  token = '';
}
