import { FIELD_BY_KEY, SETTINGS_GROUPS } from '../../config/settingsRegistry.js'
import { getAllSettings, updateSettings } from '../../services/settings.service.js'
import { ICON_SETS } from '../../config/content/icons.js'
import { audit } from '../../services/audit.service.js'
import { hasPermission } from '../../middleware/authMiddleware.js'
import { ApiError } from '../../utils/ApiError.js'

const valuesOf = (groups, all) => Object.fromEntries(groups.flatMap((g) => g.fields.map((f) => [f.key, all[f.key]])))
const groupsOf = (module) => SETTINGS_GROUPS.filter((g) => g.module === module)

async function save(req, groups) {
  const { before, after } = await updateSettings(req.body?.values, req.admin._id)
  await audit(req, { action: 'settings.update', entity: 'Setting', entityId: Object.keys(after).join(','), before, after })
  return valuesOf(groups, await getAllSettings())
}

/** GET /api/v1/admin/settings — the platform's working rules (to draw the forms) plus current values. */
export async function get(req, res) {
  res.json({ success: true, data: { groups: groupsOf('system'), values: await getAllSettings() } })
}

/** PATCH /api/v1/admin/settings  { values: { key: value } } */
export async function update(req, res) {
  await save(req, [])
  res.json({ success: true, message: 'Settings saved', data: { values: await getAllSettings() } })
}

/** Groups such as version & maintenance also need the matching Settings permission. */
const may = (req, group, action) => !group.permission || hasPermission(req.admin, `${group.permission}.${action}`)
const MODULES = ['web', 'apps']

/** GET /api/v1/admin/content?module=web|apps — everything Web settings or App settings can change. */
export async function getContent(req, res) {
  const module = String(req.query.module || '')
  if (!MODULES.includes(module)) throw ApiError.validation('Unknown module', { module: 'Use web or apps' })
  const groups = groupsOf(module)
    .filter((g) => may(req, g, 'view'))
    .map((g) => ({ ...g, readOnly: !may(req, g, 'write') }))
  res.json({ success: true, data: { groups, icons: ICON_SETS, values: valuesOf(groups, await getAllSettings()) } })
}

const GROUP_BY_KEY = new Map(SETTINGS_GROUPS.flatMap((g) => g.fields.map((f) => [f.key, g])))

/** PATCH /api/v1/admin/content  { values: { key: value } } — `null` puts the original back. */
export async function updateContent(req, res) {
  const keys = Object.keys(req.body?.values || {})
  for (const key of keys) {
    const group = GROUP_BY_KEY.get(key)
    if (!FIELD_BY_KEY.has(key) || !MODULES.includes(group.module)) throw ApiError.validation('Unknown setting', { [key]: 'Unknown setting' })
    if (!may(req, group, 'write')) throw new ApiError(403, `You can’t change ${group.label.toLowerCase()}. Ask an admin who can change Settings.`)
  }
  const groups = [...new Set(keys.map((key) => GROUP_BY_KEY.get(key)))]
  res.json({ success: true, message: 'Saved', data: { values: await save(req, groups) } })
}
