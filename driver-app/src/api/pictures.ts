import type { ImageSourcePropType } from 'react-native';
import { fullUrl } from './appConfig';

/**
 * Pictures the admin panel can point at. A value is one of:
 *   builtin:driver/<file>     a picture shipped with the app
 *   /api/v1/public/media/<id>      uploaded in the admin panel
 *   https://…                      hosted elsewhere
 */
const BUILT_IN: Record<string, ImageSourcePropType> = {
  'logo-mark.png': require('../assets/images/logo-mark.png'),
  'driver-imran.jpg': require('../assets/images/driver-imran.jpg'),
};

/** The picture to draw for an admin value, or undefined when there is none. */
export function pictureSource(value?: unknown): ImageSourcePropType | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  if (value.startsWith('builtin:')) return BUILT_IN[value.slice(value.indexOf('/') + 1)];
  return { uri: fullUrl(value) };
}
