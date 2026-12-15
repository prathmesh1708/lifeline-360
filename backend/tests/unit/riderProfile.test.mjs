import test from 'node:test'
import assert from 'node:assert/strict'
import { PROFILE_SCHEMAS } from '../../src/validation/partnerSchemas.js'

const schema = () => PROFILE_SCHEMAS.medicine_delivery
const valid = {
  displayName: 'Ravi Kumar',
  city: 'New Delhi',
  area: 'CP',
  details: { dob: '1995-04-02', vehicle: { kind: 'bike', plate: 'dl 05 rd 0099', model: 'Splendor' } },
}

test('a rider profile is accepted and the plate is normalised', () => {
  const r = schema().safeParse(valid)
  assert.equal(r.success, true, JSON.stringify(r.error?.issues))
  assert.equal(r.data.details.vehicle.plate, 'DL05RD0099')
})

test('a rider under 18 is rejected', () => {
  const dob = new Date(Date.now() - 17 * 365.25 * 86400000).toISOString().slice(0, 10)
  const r = schema().safeParse({ ...valid, details: { ...valid.details, dob } })
  assert.equal(r.success, false)
  assert.match(JSON.stringify(r.error.issues), /18/)
})

test('a missing date of birth is rejected', () => {
  const r = schema().safeParse({ ...valid, details: { vehicle: valid.details.vehicle } })
  assert.equal(r.success, false)
})

test('an ambulance type is not a rider vehicle kind', () => {
  const r = schema().safeParse({ ...valid, details: { ...valid.details, vehicle: { ...valid.details.vehicle, kind: 'als' } } })
  assert.equal(r.success, false)
})

test('a malformed plate is rejected', () => {
  const r = schema().safeParse({ ...valid, details: { ...valid.details, vehicle: { ...valid.details.vehicle, plate: 'XYZ' } } })
  assert.equal(r.success, false)
})
