/**
 * Values from the app's .env file, inlined at build time by
 * react-native-dotenv (see babel.config.js). Keep this in step with
 * .env.example — the plugin fails the build on a name that isn't there.
 */
declare module '@env' {
  /** Full API base URL including /api/v1. Empty in development. */
  export const API_URL: string;
  /** Development backend host override (LAN IP for a real phone). */
  export const DEV_API_HOST: string;
  /** Development backend port. */
  export const DEV_API_PORT: string;
}
