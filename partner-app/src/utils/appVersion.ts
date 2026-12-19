/** Shown in the profile and compared with the versions in Admin → App settings. Raise it with every release (also android/app/build.gradle). */
export const APP_VERSION = '1.0.0';

/** True when version a is older than b: isOlder('1.2.9', '1.10.0'). */
export function isOlder(a: string, b: unknown): boolean {
  if (typeof b !== 'string' || !/^\d+\.\d+\.\d+$/.test(b)) return false;
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
}
