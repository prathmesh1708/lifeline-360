/**
 * Short helpers for writing editable content fields (see web.js and apps.js).
 *
 * Every field made here is marked `content: true`: the website and apps carry
 * the same defaults themselves (npm run content:export), and the server sends
 * only what an admin has changed. Types beyond the plain settings ones:
 *
 *   image  '' | builtin:<app>/<file> | /api/v1/public/media/<id> | https://…
 *   icon   a name from icons.js, or an image value
 *   color  #RRGGBB
 *   link   https://… | tel: | mailto: | /page | #section
 *   lines  a list of short texts, edited one per line
 *   list   items with their own fields (`item`). `fixed` items can be restyled and
 *          reordered but not added or removed; `hideable` gives each an on/off switch.
 *
 * Texts may use {emergency} (the emergency number), {name} (the brand) and,
 * on service pages, {service}.
 */
const field = (type) => (key, label, value, extra = {}) => ({ key, label, type, default: value, public: true, content: true, ...extra })

export const text = field('text')
export const area = field('textarea')
export const image = field('image')
export const icon = field('icon')
export const color = field('color')
export const link = field('link')
export const lines = field('lines')
export const toggle = field('boolean')
export const select = field('select')
/** Items of a hideable list start switched on. */
export const list = (key, label, items, extra = {}) =>
  field('list')(key, label, extra.hideable ? items.map(({ id, ...item }) => ({ id, on: true, ...item })) : items, extra)

/**
 * The fields of one list item, e.g. sub('text', 'title', 'Title', { required: true }).
 * `notFor` names items (by id) whose form leaves the field out.
 */
export const sub = (type, key, label, extra = {}) => ({ key, label, type, ...extra })

/** Small heading, heading and text above a section: <key>.eyebrow, .title, .text */
export const heading = (key, eyebrow, title, description) => [
  text(`${key}.eyebrow`, 'Small heading', eyebrow),
  text(`${key}.title`, 'Heading', title, { required: true }),
  ...(description === undefined ? [] : [area(`${key}.text`, 'Text', description)]),
]

/** A photo with the description screen readers and search engines use: <key>, <key>Alt */
export const photo = (key, label, value, alt, extra = {}) => [
  image(key, label, value, extra),
  text(`${key}Alt`, `${label}: describe it`, alt, { help: 'Read aloud to people who cannot see the photo.' }),
]

/** A button: <key>, <key>Link. Empty text hides it. */
export const button = (key, label, value, href) => [
  text(key, `${label}: text`, value, { help: 'Leave empty to hide the button.' }),
  link(`${key}Link`, `${label}: opens`, href),
]

/** Puts fields under one sub-heading of the form. */
export const block = (label, ...fields) => fields.flat(Infinity).map((f) => ({ ...f, block: label }))

/** Icon, title and text: the item of most lists. */
export const ICON_ITEM = [
  sub('icon', 'icon', 'Icon', { set: 'web', required: true }),
  sub('text', 'title', 'Title', { required: true }),
  sub('textarea', 'text', 'Text'),
]
