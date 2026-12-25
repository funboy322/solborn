import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isHolidays } from '../src/lib/holidays'

test('the holidays run from Dec 20 to Jan 6, UTC', () => {
  assert.equal(isHolidays(Date.UTC(2026, 11, 19, 23, 59)), false)
  assert.equal(isHolidays(Date.UTC(2026, 11, 20, 0, 0)), true)
  assert.equal(isHolidays(Date.UTC(2026, 11, 25, 12)), true)
  assert.equal(isHolidays(Date.UTC(2027, 0, 6, 23, 59)), true)
  assert.equal(isHolidays(Date.UTC(2027, 0, 7, 0, 0)), false)
  assert.equal(isHolidays(Date.UTC(2027, 6, 1)), false)
})
