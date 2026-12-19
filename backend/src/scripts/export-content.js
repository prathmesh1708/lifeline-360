import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SETTINGS_FIELDS } from '../config/settingsRegistry.js'

/**
 * Writes the original texts and pictures (config/content/) into the website and
 * the apps, which show them before the server has answered, offline, and for
 * everything an admin hasn't changed.
 *
 *   npm run content:export     after editing anything in config/content/
 *
 * p19-content.test.mjs fails when these files are out of date.
 */
const root = new URL('../../../', import.meta.url)

/** The phone apps keep Windows line endings. */
const TARGETS = [
  { app: 'web', file: 'frontend/src/config/content-defaults.json' },
  ...['user', 'driver', 'partner'].flatMap((app) => [
    { app, file: `${app}-app/src/data/contentDefaults.json`, crlf: true },
    { app, file: `frontend/src/modules/${app}-app/data/contentDefaults.json` },
  ]),
]

const textFor = ({ app, crlf }) => {
  const values = Object.fromEntries(SETTINGS_FIELDS.filter((f) => f.content && f.public && f.apps.includes(app)).map((f) => [f.key, f.default]))
  const json = `${JSON.stringify(values, null, 2)}\n`
  return crlf ? json.replace(/\n/g, '\r\n') : json
}

/** Files whose content no longer matches the registry. */
export const staleExports = () =>
  TARGETS.filter((t) => {
    const path = new URL(t.file, root)
    return !existsSync(path) || readFileSync(path, 'utf8') !== textFor(t)
  }).map((t) => t.file)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stale = new Set(staleExports())
  for (const target of TARGETS.filter((t) => stale.has(t.file))) {
    const path = fileURLToPath(new URL(target.file, root))
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, textFor(target))
    console.log(`✅ ${target.file}`)
  }
  if (!stale.size) console.log('Everything is up to date.')
}
