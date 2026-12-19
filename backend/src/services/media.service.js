import Banner from '../models/content/Banner.js'
import Setting from '../models/content/Setting.js'
import { CATALOG } from '../config/catalogRegistry.js'
import { SETTINGS_GROUPS } from '../config/settingsRegistry.js'
import { escapeRegex } from '../utils/pagination.js'

export const mediaUrl = (id) => `/api/v1/public/media/${id}`

/** Catalogue lists whose items carry a picture (doctors, medicines, …). */
const CATALOG_IMAGES = Object.values(CATALOG).flatMap(({ Model, label }) =>
  ['photoUrl', 'imageUrl', 'iconUrl'].filter((f) => Model.schema.path(f)).map((field) => ({ Model, field, label }))
)

const APP_LABEL = { user: 'User app', driver: 'Driver app', partner: 'Partner app' }
/** "User app → Welcome slides", the place in the admin panel where a setting is edited. */
const placeOf = (key) => {
  const group = SETTINGS_GROUPS.find((g) => g.fields.some((f) => f.key === key))
  return group ? `${APP_LABEL[group.app] ?? 'Website'} → ${group.label}` : `Setting ${key}`
}

/**
 * Where an uploaded picture is used, as short names for the admin. Deleting a
 * picture that is still in use would leave a hole in the website or an app.
 */
export async function mediaUsage(id) {
  const url = mediaUrl(id)
  const rx = new RegExp(`${escapeRegex(url)}$`)
  const [banners, settings, ...lists] = await Promise.all([
    Banner.find({ imageUrl: rx }).select('title').lean(),
    // Values can be lists of items with pictures inside, so compare the text of the whole value.
    Setting.find().lean().then((all) => all.filter((s) => JSON.stringify(s.value ?? '').includes(url))),
    ...CATALOG_IMAGES.map(async ({ Model, field, label }) => ((await Model.exists({ [field]: rx })) ? label : null)),
  ])
  return [...banners.map((b) => `Banner “${b.title}”`), ...new Set(settings.map((s) => placeOf(s.key))), ...lists.filter(Boolean)]
}
