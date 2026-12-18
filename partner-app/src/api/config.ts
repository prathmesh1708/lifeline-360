import { Platform } from 'react-native';
import { API_URL as ENV_API_URL, DEV_API_HOST, DEV_API_PORT } from '@env';

/**
 * Where the Lifeline 360 backend runs. Everything here comes from the app's
 * .env file (see .env.example), read at build time — after editing it restart
 * Metro with `npm start -- --reset-cache`.
 *
 * Set API_URL for any build that must reach a real server; a release bundle
 * picks it up from .env.production on its own. Leave it empty for local
 * development and the URL below is built for you:
 *
 * - Android emulator: 10.0.2.2 is the emulator's alias for this computer.
 * - iOS simulator: localhost works directly.
 * - A real phone on the same Wi-Fi: set DEV_API_HOST to this computer's LAN IP
 *   (macOS: `ipconfig getifaddr en0`), e.g. '192.168.1.20'.
 */
const host =
  DEV_API_HOST || (Platform.OS === 'android' ? '10.0.2.2' : 'localhost');
const port = DEV_API_PORT || '5000';

/** Local development server, used only while API_URL is empty. */
const LOCAL_API_URL = `http://${host}:${port}/api/v1`;

if (!__DEV__ && !ENV_API_URL) {
  // A release bundle pointed at a development host cannot work: the server is
  // this laptop, and Android release builds block plain http anyway. Say so
  // loudly rather than let it look like a network fault on a tester's phone.
  console.warn(
    '[config] API_URL is empty in a release build — falling back to ' +
      `${LOCAL_API_URL}, which will not reach a real server. Set API_URL in ` +
      '.env.production, which a release bundle picks up automatically.',
  );
}

export const API_URL = ENV_API_URL || LOCAL_API_URL;

/** Which app this is, so the backend gives the right role on sign-in. */
export const CLIENT_APP = 'partner' as const;
