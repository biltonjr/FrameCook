import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults } from '../src/graphics.ts'
import { lookOf, applyLook, starters, readLibrary } from '../src/looks.ts'
import type { Edit } from '../src/model.ts'
import { edit } from '../src/server/store.ts'

const clip: Edit = {
  title: 'A',
  start: 0,
  end: 9000000,
  x: 30,
  style: 'karaoke',
  position: 15,
  wordWindow: 2,
  hook: 'First words',
  hookStyle: 'split',
  graphics: { ...defaults.impact, focus: 1 },
  hookLevel: -23,
  hookSound: 'tap',
  captionBand: true,
  zoom: 115,
  shots: [{ at: 100000, x: 50 }],
  post: { title: 'Test', description: 'Local', hashtags: '' },
}
test('a saved look strips all source-specific fields and emphasis', () => {
  const look = lookOf(clip)
  assert.deepEqual(look, {
    style: 'karaoke',
    position: 15,
    wordWindow: 2,
    hookStyle: 'split',
    graphics: defaults.impact,
  })
  const target = {
    ...clip,
    x: 80,
    title: 'B',
    hook: 'A different opening',
    captionBand: false,
    hookSound: 'off' as const,
    style: 'white' as const,
    graphics: { ...defaults.marker, focus: 2 },
  }
  const result = applyLook(target, look)
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    ...target,
    style: 'karaoke',
    graphics: { ...defaults.impact, focus: 2 },
  })
  assert.equal(target.graphics.template, 'marker')
})
test('legacy looks clear optional values after JSON roundtrip and never enable a hidden layer', () => {
  const [{ look }] = readLibrary(
    '[{"name":"Light","look":{"position":22,"style":"gold","start":2000000,"overlay":"a"}}]',
  )
  const result = applyLook({ ...clip, hookStyle: 'off', style: 'off', hookTop: 25 }, look)
  assert.equal(result.hookStyle, 'off')
  assert.equal(result.style, 'off')
  assert.equal(result.start, 0)
  assert.equal(result.overlay, undefined)
  assert.equal(result.graphics, undefined)
  assert.equal(result.hookTop, undefined)
  assert.equal(result.wordWindow, undefined)
})
test('validate stored input with the same constraints as saved clips', () => {
  for (const { look } of starters) assert.ok(edit.safeParse(applyLook(clip, look)).success)
  assert.deepEqual(readLibrary('['), [])
  assert.deepEqual(
    readLibrary(JSON.stringify([{ name: 'x', look: { ...lookOf(clip), position: 99 } }])),
    [],
  )
  assert.deepEqual(
    readLibrary(
      JSON.stringify([
        { name: 'x', look: { ...lookOf(clip), graphics: { ...defaults.marker, color: 'url()' } } },
      ]),
    ),
    [],
  )
})
