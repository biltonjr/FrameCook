import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaults,
  designs,
  frameAt,
  graphicPlan,
  layoutWords,
  readableOn,
} from '../src/graphics.ts'
import { cacheKey } from '../src/server/graphics.ts'
import { subtitles } from '../src/server/media.ts'
import { edit } from '../src/server/store.ts'
import type { Edit } from '../src/model.ts'

const c: Edit = {
  start: 5000000,
  end: 9000000,
  x: 50,
  title: 'Test',
  hook: '¿Hay demanda?\nPrueba primero',
  hookDuration: 2800000,
  hookStyle: 'split',
  graphics: defaults.marker,
  style: 'karaoke',
  position: 18,
}
test('use the phrase clock, color and word emphasis in a portable animation plan', () => {
  const plan = graphicPlan({ ...c, graphics: { ...defaults.marker, focus: 2 } })!
  assert.equal(plan.frames, 84)
  assert.equal(plan.phrases[1].from, 42)
  assert.equal(plan.phrases[0].focus, 1)
  assert.equal(plan.phrases[1].focus, 0)
  assert.equal(frameAt(1399999), 41)
  assert.equal(frameAt(1400000), 42)
  assert.equal(graphicPlan({ ...c, hookStyle: 'off' }), undefined)
  assert.equal(graphicPlan({ ...c, hook: '' }), undefined)
  assert.equal(graphicPlan({ ...c, end: 5500000 })!.frames, 15)
  assert.equal(graphicPlan({ ...c, graphics: undefined }), undefined)
  const ass = subtitles(c, [{ start: 0, end: 1e6, text: 'Hola' }])
  assert.match(ass, /1c&H64D3FF&/)
  assert.doesNotMatch(ass, /demanda/)
  assert.match(subtitles({ ...c, graphics: undefined }, []), /demanda/)
})
test('reuse strips across camera, position and sound changes, invalidate visual changes', () => {
  const key = (v: Partial<Edit>, revision = 'v1') =>
    cacheKey(graphicPlan({ ...c, ...v })!, revision)
  assert.equal(key({}), key({ x: 35, hookTop: 20, hookSound: 'air', hookLevel: -25 }))
  for (const v of [
    { hook: 'Other' },
    { hookDuration: 2000000 },
    { graphics: defaults.impact },
    { graphics: defaults.headline },
    { graphics: defaults.kinetic },
    { graphics: { ...defaults.marker, badge: 'TIBET 4600M' } },
    { graphics: { ...defaults.marker, pace: 1.4 } },
    { graphics: { ...defaults.marker, color: '#FF7700' } },
  ])
    assert.notEqual(key({}), key(v))
  assert.notEqual(key({}), key({}, 'v2'))
})
test('limit visual input, fit long accents and adapt foreground contrast', () => {
  for (const v of [
    { color: 'url(file)' },
    { pace: 0 },
    { template: 'missing' },
    { focus: -1 },
    { badge: 'x'.repeat(33) },
  ])
    assert(!edit.safeParse({ ...c, graphics: { ...defaults.marker, ...v } }).success)
  assert.equal(
    graphicPlan({ ...c, graphics: { ...defaults.headline, badge: '  1v4 CLUTCH  ' } })?.badge,
    '1v4 CLUTCH',
  )
  assert.equal(
    graphicPlan({ ...c, graphics: { ...defaults.kinetic, badge: '   ' } })?.badge,
    undefined,
  )
  assert.equal(readableOn('#ffffff'), '#10141a')
  assert.equal(readableOn('#111111'), '#ffffff')
  for (const design of designs) {
    for (const widths of [[5, 3, 3, 1, 2, 5, 2], [58], Array(40).fill(0.7)]) {
      const box = layoutWords(widths, design)
      assert(box.width <= 866)
      assert(box.height <= 244)
      assert.equal(box.lines.flatMap((l) => l.tokens).length, widths.length)
    }
  }
})
