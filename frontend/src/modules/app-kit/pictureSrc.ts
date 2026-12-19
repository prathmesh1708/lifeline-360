import type { ImageSourcePropType } from './rn'

/** The address of a picture from an app's api/pictures.ts, for a plain <img>. */
export const pictureSrc = (source?: ImageSourcePropType): string =>
  typeof source === 'string' ? source : ((source as { uri?: string } | undefined)?.uri ?? '')
