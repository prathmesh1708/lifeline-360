import type { ImageSourcePropType } from 'react-native';
import { images } from '../data/catalog';
import { fullUrl } from './catalog';

/**
 * Pictures the admin panel can point at. A value is one of:
 *   builtin:user/<file>            a photo shipped with the app (the default)
 *   /api/v1/public/media/<id>      uploaded in the admin panel
 *   https://…                      hosted elsewhere
 */
const BUILT_IN: Record<string, ImageSourcePropType> = {
  'logo-mark.png': images.logo,
  'hero-care.jpg': images.heroCare,
  'banner-family.jpg': images.bannerFamily,
  'banner-lab.jpg': images.bannerLab,
  'banner-nurse.jpg': images.bannerNurse,
  'banner-meds.jpg': images.bannerMeds,
  'svc-doctor.jpg': images.svcDoctor,
  'svc-meds.jpg': images.svcMeds,
  'svc-lab.jpg': images.svcLab,
  'svc-nurse.jpg': images.svcNurse,
  'svc-hospital.jpg': images.svcHospital,
};

/** The picture to draw for an admin value, or undefined when there is none. */
export function pictureSource(value?: unknown): ImageSourcePropType | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  if (value.startsWith('builtin:')) return BUILT_IN[value.slice(value.indexOf('/') + 1)];
  return { uri: fullUrl(value) };
}
