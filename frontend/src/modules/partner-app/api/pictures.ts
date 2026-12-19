import type { ImageSourcePropType } from '@/modules/app-kit/rn';
import { fullUrl } from './appConfig';

import imgLogoMark from '../assets/images/logo-mark.png';
import imgBannerMeds from '../assets/images/banner-meds.jpg';
import imgCtSunita from '../assets/images/ct-sunita.jpg';
/**
 * Pictures the admin panel can point at. A value is one of:
 *   builtin:partner/<file>    a picture shipped with the app
 *   /api/v1/public/media/<id>      uploaded in the admin panel
 *   https://…                      hosted elsewhere
 */
const BUILT_IN: Record<string, ImageSourcePropType> = {
  'logo-mark.png': imgLogoMark,
  'banner-meds.jpg': imgBannerMeds,
  'ct-sunita.jpg': imgCtSunita,
};

/** The picture to draw for an admin value, or undefined when there is none. */
export function pictureSource(value?: unknown): ImageSourcePropType | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  if (value.startsWith('builtin:')) return BUILT_IN[value.slice(value.indexOf('/') + 1)];
  return { uri: fullUrl(value) };
}
