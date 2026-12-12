import test from 'node:test'
import assert from 'node:assert/strict'
import { clock, SECOND } from '../src/time.ts'

test('format microseconds without wrapping hours', () => {
  assert.equal(clock(3723 * SECOND + 4000, true), '01:02:03.004')
  assert.equal(clock(59_999_900, true), '01:00.000')
})
