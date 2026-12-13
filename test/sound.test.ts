import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accentSamples, soundAt } from '../src/sound.ts'
import { edit } from '../src/server/store.ts'
import type { Edit } from '../src/model.ts'
const clip: Edit = {
  title: 'Cut',
  start: 1e6,
  end: 9e6,
  position: 17,
  style: 'off',
  x: 20,
  hook: 'Which choice?',
  hookStyle: 'split',
}
test('a single local accent follows the visible reveal and respects the configured peak', () => {
  assert.equal(soundAt(clip), undefined)
  for (const hookSound of ['air', 'tap'] as const) {
    const opts = { ...clip, hookSound, hookLevel: -20 }
    assert.equal(soundAt(opts), 1540000)
    const a = accentSamples(opts)!
    assert.equal(a.offset, 73920)
    assert.deepEqual(a.samples, accentSamples(opts)!.samples)
    assert.ok(Math.abs(Math.max(...a.samples.map(Math.abs)) - 0.1) < 1e-5)
    assert.equal(soundAt({ ...opts, hookStyle: 'off' }), undefined)
    assert.equal(soundAt({ ...opts, hook: '' }), undefined)
    assert.equal(soundAt({ ...opts, hookStyle: 'classic' }), 40000)
  }
  assert.equal(edit.safeParse({ ...clip, hookLevel: -5 }).success, false)
})
