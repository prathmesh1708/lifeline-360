import { env } from '@/config/env'

/**
 * Pictures the admin panel can point at. A value is one of:
 *   builtin:<app>/<file>           a photo shipped with the website or an app (the default)
 *   /api/v1/public/media/<id>      uploaded in the admin panel
 *   https://…                      hosted elsewhere
 *
 * The admin panel lives in the same project as the website and the web apps, so
 * it can show the real photo behind every builtin: value.
 */
const files = {
  web: import.meta.glob('../modules/landing-page/assets/images/*', { eager: true, query: '?url', import: 'default' }),
  user: import.meta.glob('../modules/user-app/assets/images/*', { eager: true, query: '?url', import: 'default' }),
  driver: import.meta.glob('../modules/driver-app/assets/images/*', { eager: true, query: '?url', import: 'default' }),
  partner: import.meta.glob('../modules/partner-app/assets/images/*', { eager: true, query: '?url', import: 'default' }),
}

const URLS = Object.fromEntries(
  Object.entries(files).flatMap(([app, found]) => Object.entries(found).map(([path, url]) => [`builtin:${app}/${path.split('/').pop()}`, url]))
)

/** Empty while the site and the API share one address. */
const API_ORIGIN = /^https?:/i.test(env.apiUrl) ? new URL(env.apiUrl).origin : ''

/** The address to load a picture value from, or '' when there is none. */
export function pictureUrl(value) {
  if (typeof value !== 'string' || !value) return ''
  if (value.startsWith('builtin:')) return URLS[value] || ''
  return value.startsWith('/api/') ? API_ORIGIN + value : value
}

/** Every shipped photo of one app: [{ value, url, name }] */
export const builtInPictures = (app) =>
  Object.entries(URLS)
    .filter(([value]) => value.startsWith(`builtin:${app}/`))
    .map(([value, url]) => ({ value, url, name: value.split('/').pop() }))
