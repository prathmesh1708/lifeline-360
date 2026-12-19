import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { ICON_SETS } from '../config/content/icons.js'
import { ApiError } from '../utils/ApiError.js'

/** Checks and tidies the value of one registry field (see config/settingsRegistry.js for the types). */

/** A picture value: shipped with the app, uploaded here, or hosted elsewhere over https. */
export const IMAGE_VALUE = /^(?:builtin:(?:web|user|driver|partner)\/[\w-]+\.(?:png|jpe?g|webp|gif)|\/api\/v1\/public\/media\/[a-f\d]{24}|https:\/\/[^\s"'<>()\\]+)$/i

const PHONE = /^[+\d][\d\s()-]{2,19}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const VERSION = /^\d+\.\d+\.\d+$/
const COLOR = /^#[\da-f]{6}$/i
/** A page of the site, a section, or a full address. Never //other.site or javascript:. */
const LINK = /^(?:\/(?![/\\])[^\s\\]*|#[\w-]+|https?:\/\/[^\s"'<>\\]+|tel:[+\d][\d-]*|mailto:[^\s@]+@[^\s@]+)$/i
const MAX_ITEMS = 30

const blank = (sub) => (sub.type === 'lines' || sub.type === 'list' ? [] : sub.type === 'boolean' ? false : '')

/** Text-like values share the same empty / length rules. */
function cleanText(field, raw, fail) {
  if (raw !== null && raw !== undefined && typeof raw === 'object') fail('Enter some text')
  const value = String(raw ?? '').trim()
  if (value.length > (field.maxLength ?? (field.type === 'textarea' ? 2000 : 300))) fail('Too long')
  if (!value && field.required) fail('This can’t be empty')
  if (!value) return ''
  const format = field.format ?? field.type
  if (format === 'email' && !EMAIL.test(value)) fail('Enter a valid email')
  if (format === 'phone' && !PHONE.test(value)) fail('Enter a valid phone number')
  if (format === 'url' && !/^https?:\/\/\S+$/i.test(value)) fail('Enter a full link starting with https://')
  if (format === 'link' && !LINK.test(value)) fail('Use a page like /services, or a full link starting with https://')
  if (format === 'color' && !COLOR.test(value)) fail('Choose a colour')
  if (format === 'image' && !IMAGE_VALUE.test(value)) fail('Upload a picture, or use a link starting with https://')
  if (format === 'icon' && !IMAGE_VALUE.test(value) && !ICON_SETS[field.set]?.includes(value)) fail('Choose an icon')
  if (field.key.endsWith('Version') && !VERSION.test(value)) fail('Use the form 1.2.3')
  return value
}

function cleanList(field, raw, path, errors) {
  if (!Array.isArray(raw)) return errors.set(path, 'Enter a list')
  const fixedIds = field.fixed ? field.default.map((item) => item.id) : null
  if (fixedIds && (raw.length !== fixedIds.length || new Set(raw.map((i) => i?.id)).size !== raw.length || raw.some((i) => !fixedIds.includes(i?.id)))) {
    return errors.set(path, 'These items can be changed and reordered, but not added or removed')
  }
  const name = field.itemName ?? 'item'
  if (raw.length < (field.min ?? 0)) return errors.set(path, `Keep at least ${field.min} ${name}${field.min > 1 ? 's' : ''}`)
  if (raw.length > (field.max ?? MAX_ITEMS)) return errors.set(path, `Use at most ${field.max ?? MAX_ITEMS}`)
  const used = new Set()
  return raw.map((item, i) => {
    let id = String(item?.id ?? '')
    // New items arrive without an id; a copied one must not share it.
    if (!/^[\w-]{1,40}$/.test(id) || used.has(id)) id = randomUUID().slice(0, 8)
    used.add(id)
    const out = { id }
    if (field.hideable) out.on = item?.on !== false
    for (const sub of field.item) out[sub.key] = collect(sub, item?.[sub.key] ?? blank(sub), `${path}.${i}.${sub.key}`, errors)
    return out
  })
}

function collect(field, raw, path, errors) {
  const fail = (message) => {
    throw Object.assign(new Error(message), { field: true })
  }
  try {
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
      case 'lines': {
        if (!Array.isArray(raw)) fail('Enter one per line')
        const out = raw.map((line) => cleanText({ ...field, type: 'text', required: false }, line, fail)).filter(Boolean)
        if (out.length > (field.max ?? MAX_ITEMS)) fail(`Use at most ${field.max ?? MAX_ITEMS} lines`)
        return out
      }
      case 'list':
        return cleanList(field, raw, path, errors)
      default:
        return cleanText(field, raw, fail)
    }
  } catch (err) {
    if (!err.field) throw err
    errors.set(path, err.message)
    return undefined
  }
}

/** Cleans several values at once, so the admin sees every mistake together. Returns { key: value }. */
export function cleanValues(entries, fieldOf) {
  const errors = new Map()
  const clean = {}
  for (const [key, raw] of entries) clean[key] = collect(fieldOf(key), raw, key, errors)
  if (errors.size) throw ApiError.validation('Please correct the highlighted fields.', Object.fromEntries(errors))
  return clean
}

/**
 * A stored value as the clients get it. Lists are brought up to date with the
 * registry: fixed items added in a later release appear, removed ones go, and
 * a field added to every item starts with its default.
 */
export function currentValue(field, stored) {
  if (field.type !== 'list' || !Array.isArray(stored)) return stored
  if (!field.fixed) return stored.map((item) => ({ ...Object.fromEntries(field.item.map((s) => [s.key, blank(s)])), ...item }))
  const defaults = new Map(field.default.map((item) => [item.id, item]))
  const kept = stored.filter((item) => defaults.has(item.id)).map((item) => ({ ...defaults.get(item.id), ...item }))
  return [...kept, ...field.default.filter((item) => !kept.some((k) => k.id === item.id))]
}

export const sameValue = isDeepStrictEqual
