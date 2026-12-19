import Setting from '../models/content/Setting.js'
import { FIELD_BY_KEY, SETTINGS_FIELDS } from '../config/settingsRegistry.js'
import { ApiError } from '../utils/ApiError.js'

/**
 * Settings are read on almost every bootstrap call, so the full map is cached
 * in memory and rebuilt after any admin save. (Single server process for now;
 * a shared cache like Redis is needed once there are several.)
 */
let cache = null

export async function getAllSettings() {
  if (cache) return cache
  const stored = await Setting.find().lean()
  const byKey = new Map(stored.map((s) => [s.key, s.value]))
  const values = {}
  for (const field of SETTINGS_FIELDS) {
    values[field.key] = byKey.has(field.key) ? byKey.get(field.key) : field.default
  }
  cache = values
  return values
}

export const invalidateSettings = () => {
  cache = null
}

export async function getSetting(key) {
  return (await getAllSettings())[key]
}

/** Settings a given client may see: `public` ones whose `apps` include it. */
export async function getPublicSettings(app) {
  const all = await getAllSettings()
  const out = {}
  for (const field of SETTINGS_FIELDS) {
    if (!field.public) continue
    if (field.apps && !field.apps.includes(app)) continue
    out[field.key] = all[field.key]
  }
  return out
}

const PHONE = /^[+\d][\d\s()-]{2,19}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const VERSION = /^\d+\.\d+\.\d+$/

/** Coerces and checks one value against its registry field. Returns the clean value or throws a field error. */
function cleanValue(field, raw) {
  const fail = (msg) => {
    throw ApiError.validation('Please correct the highlighted fields.', { [field.key]: msg })
  }
  switch (field.type) {
    case 'boolean':
      if (typeof raw !== 'boolean') fail('Choose on or off')
      return raw
    case 'number': {
      const n = Number(raw)
      if (raw === '' || raw === null || !Number.isFinite(n)) fail('Enter a number')
      if (field.integer && !Number.isInteger(n)) fail('Whole rupees only')
      if (field.min !== undefined && n < field.min) fail(`Must be at least ${field.min}`)
      if (field.max !== undefined && n > field.max) fail(`Must be at most ${field.max}`)
      return n
    }
    case 'select':
      if (!field.options.some((o) => o.value === raw)) fail('Choose one of the options')
      return raw
    case 'multiselect':
      if (!Array.isArray(raw) || raw.some((v) => !field.options.some((o) => o.value === v))) fail('Choose from the options')
      if (!raw.length) fail('Choose at least one')
      return [...new Set(raw)]
    default: {
      const value = String(raw ?? '').trim()
      if (value.length > (field.type === 'textarea' ? 2000 : 300)) fail('Too long')
      if (!value) return ''
      if (field.type === 'email' && !EMAIL.test(value)) fail('Enter a valid email')
      if (field.type === 'phone' && !PHONE.test(value)) fail('Enter a valid phone number')
      if (field.type === 'url' && !/^https?:\/\/\S+$/i.test(value)) fail('Enter a full link starting with https://')
      if (field.key.endsWith('Version') && !VERSION.test(value)) fail('Use the form 1.2.3')
      return value
    }
  }
}

/** Saves a partial { key: value } map. Unknown keys are rejected. Returns { before, after } for the audit log. */
export async function updateSettings(patch, adminId) {
  const entries = Object.entries(patch || {})
  if (!entries.length) throw ApiError.badRequest('Nothing to save')

  const clean = {}
  for (const [key, raw] of entries) {
    const field = FIELD_BY_KEY.get(key)
    if (!field) throw ApiError.validation('Unknown setting', { [key]: 'Unknown setting' })
    clean[key] = cleanValue(field, raw)
  }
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
    Object.entries(clean).map(([key, value]) => ({
      updateOne: { filter: { key }, update: { $set: { value, updatedBy: adminId } }, upsert: true },
    }))
  )
  invalidateSettings()
  return { before, after: clean }
}
