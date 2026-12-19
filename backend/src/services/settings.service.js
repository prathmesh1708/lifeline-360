import Setting from '../models/content/Setting.js'
import { FIELD_BY_KEY, SETTINGS_FIELDS } from '../config/settingsRegistry.js'
import { ApiError } from '../utils/ApiError.js'
import { cleanValues, currentValue, sameValue } from './settingValues.js'

/**
 * Settings are read on almost every bootstrap call, so the full map is cached
 * in memory and rebuilt after any admin save. Other copies of the server don't
 * hear about that save, so every copy also re-reads after CACHE_MS.
 */
const CACHE_MS = 15_000
let cache = null
let cachedAt = 0

export async function getAllSettings() {
  if (cache && Date.now() - cachedAt < CACHE_MS) return cache
  const stored = await Setting.find().lean()
  const byKey = new Map(stored.map((s) => [s.key, s.value]))
  const values = {}
  for (const field of SETTINGS_FIELDS) {
    values[field.key] = byKey.has(field.key) ? currentValue(field, byKey.get(field.key)) : field.default
  }
  cache = values
  cachedAt = Date.now()
  return values
}

export const invalidateSettings = () => {
  cache = null
}

export async function getSetting(key) {
  return (await getAllSettings())[key]
}

const visibleTo = (field, app) => field.public && (!field.apps || field.apps.includes(app))

/** Settings a given client may see: `public` ones whose `apps` include it. */
export async function getPublicSettings(app) {
  const all = await getAllSettings()
  const out = {}
  for (const field of SETTINGS_FIELDS) {
    if (!field.content && visibleTo(field, app)) out[field.key] = all[field.key]
  }
  return out
}

/**
 * Texts and pictures an admin has changed for this client. The client carries
 * the defaults itself (npm run content:export), so an untouched one isn't sent.
 */
export async function getPublicContent(app) {
  const all = await getAllSettings()
  const out = {}
  for (const field of SETTINGS_FIELDS) {
    if (field.content && visibleTo(field, app) && !sameValue(all[field.key], field.default)) out[field.key] = all[field.key]
  }
  return out
}

/**
 * Saves a partial { key: value } map. Unknown keys are rejected. `null` puts a
 * website or app text back to the original. Returns { before, after } for the audit log.
 */
export async function updateSettings(patch, adminId) {
  const entries = Object.entries(patch || {})
  if (!entries.length) throw ApiError.badRequest('Nothing to save')

  for (const [key] of entries) {
    if (!FIELD_BY_KEY.has(key)) throw ApiError.validation('Unknown setting', { [key]: 'Unknown setting' })
  }
  const clean = cleanValues(
    entries.map(([key, raw]) => [key, raw === null && FIELD_BY_KEY.get(key).content ? FIELD_BY_KEY.get(key).default : raw]),
    (key) => FIELD_BY_KEY.get(key)
  )
  if (clean['lang.default'] || clean['lang.enabled']) {
    const all = await getAllSettings()
    const enabled = clean['lang.enabled'] ?? all['lang.enabled']
    const def = clean['lang.default'] ?? all['lang.default']
    if (!enabled.includes(def)) {
      throw ApiError.validation('Please correct the highlighted fields.', { 'lang.default': 'The default language must be enabled' })
    }
  }

  const before = {}
  const all = await getAllSettings()
  for (const key of Object.keys(clean)) before[key] = all[key]

  await Setting.bulkWrite(
    Object.entries(clean).map(([key, value]) => {
      const field = FIELD_BY_KEY.get(key)
      // Back to the original: nothing stored, so a better original in a later release shows up.
      if (field.content && sameValue(value, field.default)) return { deleteOne: { filter: { key } } }
      return { updateOne: { filter: { key }, update: { $set: { value, updatedBy: adminId } }, upsert: true } }
    })
  )
  invalidateSettings()
  return { before, after: clean }
}
