/**
 * End-to-end API tests (Phase 11): seeds a brand-new database, starts the API,
 * and runs every suite in tests/api against it.
 *
 *   TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm run test:api
 *   npm run test:api -- p7 p8        # only suites whose file name contains p7 or p8
 *
 * Safety: the URI must point at a LOCAL MongoDB (localhost / 127.0.0.1). It
 * never touches the database in your .env. Each run uses a new database named
 * ll_test_<timestamp>_<pid>; delete old ones with `mongosh` when you like.
 */
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const base = process.env.TEST_MONGODB_URI
if (!base) {
  console.error('Set TEST_MONGODB_URI to a local MongoDB, e.g. mongodb://127.0.0.1:27017')
  process.exit(2)
}
const host = new URL(base.replace(/^mongodb(\+srv)?:/, 'http:')).hostname
if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error(`Refusing to run: TEST_MONGODB_URI must be a local MongoDB (got "${host}"). The tests create and change data.`)
  process.exit(2)
}
// The process id keeps runs started together (with different TEST_PORTs) in separate databases.
const dbName = `ll_test_${Date.now()}_${process.pid}`
// Keep the scheme, host and options; swap the database name.
const parts = base.match(/^(mongodb(?:\+srv)?:\/\/[^/?]+)(\/[^?]*)?(\?.*)?$/)
if (!parts) {
  console.error('TEST_MONGODB_URI is not a valid MongoDB address')
  process.exit(2)
}
const uri = `${parts[1]}/${dbName}${parts[3] || ''}`
const port = process.env.TEST_PORT || '5099'
const childEnv = {
  ...process.env,
  NODE_ENV: 'test',
  MONGODB_URI: uri,
  PORT: port,
  OTP_DEV_CODE: '123456',
  OTP_FIXED_FOR_ALL: 'false',
  // Never hit the real SMS gateway from a test run.
  SMS_PROVIDER: 'console',
  // Never ring a real phone from a test run. The token is only for signing fake callbacks.
  CALL_PROVIDER: 'console',
  TWILIO_AUTH_TOKEN: 'test_twilio_token',
  PUBLIC_API_URL: `http://localhost:${port}`,
  CLIENT_URL: 'http://localhost:5199',
  PAYMENT_PROVIDER: 'mock',
  PUSH_PROVIDER: 'none',
  OTP_RESEND_AFTER_SECONDS: '0',
  API_ORIGIN: `http://localhost:${port}`,
}

const run = (file, args = [], quiet = false) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [file, ...args], { cwd: root, env: childEnv, stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit' })
    let out = ''
    if (quiet) {
      child.stdout.on('data', (d) => (out += d))
      child.stderr.on('data', (d) => (out += d))
    }
    child.on('exit', (code) => resolve({ code, out }))
  })

console.log(`Test database: ${dbName}`)
async function setup(steps) {
  for (const step of steps) {
    const r = await run(step, [], true)
    if (r.code !== 0) {
      console.error(`Setup failed: ${step}\n${r.out}`)
      process.exit(1)
    }
  }
}
await setup(['src/scripts/seed.js'])

const server = spawn(process.execPath, ['src/server.js'], { cwd: root, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] })
let serverLog = ''
server.stdout.on('data', (d) => (serverLog += d))
server.stderr.on('data', (d) => (serverLog += d))
const stop = () => server.kill('SIGTERM')
process.on('exit', stop)

for (let i = 0; i < 60; i++) {
  const ok = await fetch(`http://localhost:${port}/api/v1/public/bootstrap`).then((r) => r.ok).catch(() => false)
  if (ok) break
  if (i === 59) {
    console.error('API did not start:\n' + serverLog.slice(-2000))
    process.exit(1)
  }
  await new Promise((r) => setTimeout(r, 500))
}

// Order matters a little: KYC needs an empty review queue; payments counts online payments (dispatch only adds cash ones)
// and leaves a driver online, so dispatch goes first.
const ORDER = ['p1', 'p4', 'p5', 'p5b', 'p6', 'p7', 'p7b', 'p8', 'p9a', 'p9b', 'p10', 'p12', 'p13', 'p14', 'p15', 'p16', 'p17', 'p18', 'p19']
const only = process.argv.slice(2)
const suites = readdirSync(path.join(here, 'api'))
  .filter((f) => f.endsWith('.test.mjs') && (!only.length || only.some((o) => f.includes(o))))
  .sort((a, b) => ORDER.indexOf(a.split('-')[0]) - ORDER.indexOf(b.split('-')[0]))

const results = []
let partnersReady = false
for (const f of suites) {
  // The KYC suite needs an empty review queue, so the sample partners are added after it.
  if (!partnersReady && !['p1', 'p4'].includes(f.split('-')[0])) {
    await setup(['tests/api/drivers.setup.mjs', 'tests/api/delivery-riders.setup.mjs', 'tests/api/vendors.setup.mjs', 'tests/api/caretakers.setup.mjs', 'tests/api/plans.setup.mjs'])
    partnersReady = true
  }
  console.log(`\n▶ ${f}`)
  const started = Date.now()
  const r = await run(path.join('tests/api', f))
  results.push({ f, ok: r.code === 0, s: Math.round((Date.now() - started) / 1000) })
}
stop()

console.log('\nSummary')
for (const r of results) console.log(`  ${r.ok ? '✓' : '✗'} ${r.f} (${r.s}s)`)
const failed = results.filter((r) => !r.ok).length
console.log(failed ? `\n${failed} suite(s) failed. Database kept for inspection: ${dbName}` : `\nAll ${results.length} suites passed.`)
process.exit(failed ? 1 : 0)
