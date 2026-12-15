import test from 'node:test'
import assert from 'node:assert/strict'
import { APP_ACCOUNT_ROLES, APP_ROLES, ACCOUNT_COLLECTIONS, ACCOUNT_MODEL_NAMES, PARTNER_ACCOUNT_ROLES, ROLE_APP, accountModel } from '../../src/models/auth/accounts.js'
import { PARTNER_ROLES } from '../../src/models/partners/index.js'
import { LedgerEntry } from '../../src/models/finance/index.js'

const ROLE = 'medicine_delivery'

test('the rider role is registered everywhere a role is enumerated', () => {
  assert.ok(APP_ROLES.includes(ROLE), 'APP_ROLES')
  assert.equal(ACCOUNT_COLLECTIONS[ROLE], 'medicine_delivery_logins')
  assert.equal(ACCOUNT_MODEL_NAMES[ROLE], 'MedicineDeliveryAccount')
  assert.deepEqual(APP_ACCOUNT_ROLES.driver, ['driver', ROLE])
  assert.equal(ROLE_APP[ROLE], 'driver')
  assert.ok(PARTNER_ACCOUNT_ROLES.includes(ROLE), 'PARTNER_ACCOUNT_ROLES')
  assert.ok(PARTNER_ROLES.includes(ROLE), 'PARTNER_ROLES')
  assert.ok(LedgerEntry.schema.path('role').enumValues.includes(ROLE), 'ledger role enum')
})

test('the rider login model is its own collection and carries no password', () => {
  const Model = accountModel(ROLE)
  assert.equal(Model.collection.collectionName, 'medicine_delivery_logins')
  assert.equal(Model.schema.path('password'), undefined)
  assert.equal(Model.schema.path('resetTokenHash'), undefined)
  assert.deepEqual(Model.schema.path('role').enumValues, [ROLE])
  assert.equal(Model.schema.path('role').options.immutable, true)
})

test('the rider login carries the shared account fields', () => {
  const Model = accountModel(ROLE)
  for (const f of ['phone', 'name', 'email', 'dob', 'status', 'profileCompleted', 'lastLoginAt', 'loginCount']) {
    assert.ok(Model.schema.path(f), `missing ${f}`)
  }
})
