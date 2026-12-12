// Prescription reading: the pure matching helpers (no database, no API calls).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { perDay, score, suggestQty } from '../../src/services/rxRead.service.js'

test('perDay reads dashed and Latin dosages', () => {
  assert.equal(perDay('1-0-1'), 2)
  assert.equal(perDay('1-1-1-1'), 4)
  assert.equal(perDay('0.5-0-0.5'), 1)
  assert.equal(perDay('BD'), 2)
  assert.equal(perDay('tds after food'), 3)
  assert.equal(perDay('SOS'), null)
  assert.equal(perDay(''), null)
})

test('suggestQty turns doses × days into packs, within the cap', () => {
  assert.equal(
    suggestQty({ dosage: '1-0-1', days: 5, quantity: 0 }, 'Strip of 15 tablets'),
    1
  )
  assert.equal(
    suggestQty({ dosage: '1-1-1', days: 10, quantity: 0 }, 'Strip of 10 tablets'),
    3
  )
  assert.equal(
    suggestQty({ dosage: '', days: 0, quantity: 30 }, 'Strip of 10 tablets'),
    3
  )
  assert.equal(suggestQty({ dosage: 'BD', days: 5, quantity: 0 }, '100 ml syrup'), 1)
  assert.equal(
    suggestQty({ dosage: '1-1-1-1', days: 365, quantity: 0 }, 'Strip of 10 tablets'),
    20
  )
})

test('score prefers the same brand and strength', () => {
  const dolo650 = { name: 'Dolo 650 Tablet', pack: 'Strip of 15 tablets' }
  const right = score({ name: 'Dolo', strength: '650 mg', form: 'tablet' }, dolo650)
  const wrongStrength = score(
    { name: 'Dolo', strength: '500 mg', form: 'tablet' },
    dolo650
  )
  const otherBrand = score({ name: 'Azithral', strength: '500 mg' }, dolo650)
  assert.ok(right >= 0.75, `exact match should be confident (${right})`)
  assert.ok(wrongStrength < right)
  assert.ok(otherBrand < 0.4)
  assert.ok(score({ name: 'Dolo', strength: '650', legible: false }, dolo650) < right)
})

test('parseOcrLine reads printed prescription lines and skips headings', async () => {
  const { parseOcrLine } = await import('../../src/services/rxRead.service.js')
  const dolo = parseOcrLine('1. Tab. Dolo 650 mg 1-0-1 x 5 days')
  assert.deepEqual(
    [dolo.name, dolo.strength, dolo.form, dolo.dosage, dolo.days, dolo.likely],
    ['Dolo', '650 mg', 'tablet', '1-0-1', 5, true]
  )
  const amox = parseOcrLine('Cap Amoxyclav 625 mg BD for 1 week')
  assert.deepEqual(
    [amox.name, amox.form, amox.dosage, amox.days],
    ['Amoxyclav', 'capsule', 'BD', 7]
  )
  assert.equal(parseOcrLine('Dr. Ramesh Sharma MBBS'), null)
  assert.equal(parseOcrLine('Patient: Ravi Age 34'), null)
  assert.equal(parseOcrLine('Advice: drink plenty of water'), null)
  assert.equal(parseOcrLine('Tab Dolo 650', 40).legible, false)
})
