import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults } from '../src/graphics.ts'
import { lookOf, applyLook, starters, readLibrary, applyTemplate, presetOf } from '../src/looks.ts'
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
  graphics: { ...defaults.impact, focus: 1, badge: 'SERIES A' },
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
    graphics: { ...defaults.marker, focus: 2, badge: 'DAY 12' },
  }
  const result = applyLook(target, look)
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    ...target,
    style: 'karaoke',
    graphics: { ...defaults.impact, focus: 2, badge: 'DAY 12' },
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

test('full templates adapt to the target clip and preserve hand edits and source assets', () => {
  const cues = [{ start: 2e6, end: 3e6, text: 'Example' }]
  const gaming = applyTemplate(clip, starters[1], cues)
  assert.deepEqual(gaming.keywords, ['example'])
  assert.equal(gaming.zoomBeats?.[0].amount, 10)
  assert.equal(gaming.hookSound, 'air')
  assert.equal(gaming.wordSound, 'auto')
  assert.equal(gaming.title, clip.title)
  assert.equal(gaming.shots, clip.shots)
  const branded = applyTemplate({ ...clip, overlay: 'a'.repeat(64) }, starters[1], [
    { start: 1e6, end: 3e6, text: 'Normalmente el precio' },
  ])
  assert.equal(branded.position, clip.position)
  assert.deepEqual(branded.keywords, ['precio'])
  const saved = readLibrary(JSON.stringify([presetOf('My series', gaming)]))[0]
  assert.ok(!JSON.stringify(saved).includes('example'))
  const next = applyTemplate(clip, saved, [{ start: 4e6, end: 5e6, text: 'Coffee' }])
  assert.deepEqual(next.keywords, ['coffee'])
  assert.equal(next.zoomBeats?.[0].at, 3580000)
  const edited = applyTemplate({ ...gaming, keywords: ['other'] }, starters[2], cues)
  assert.deepEqual(edited.keywords, ['other'])
  assert.equal(edited.zoomBeats, gaming.zoomBeats)
  assert.equal(edited.wordSound, 'off')
  const covered = applyTemplate(
    { ...clip, inserts: [{ at: 2e6, duration: 1e6, asset: 'a'.repeat(64), offset: 0 }] },
    starters[0],
    cues,
  )
  assert.deepEqual(covered.zoomBeats, [])
  const later = applyTemplate(covered, starters[0], [
    ...cues,
    { start: 4e6, end: 5e6, text: 'Example' },
  ])
  assert.deepEqual(
    later.zoomBeats?.map((b) => b.at),
    [3580000],
  )
  const beforeImport = applyTemplate(clip, starters[0], [])
  assert.deepEqual(applyTemplate(beforeImport, starters[0], cues).keywords, ['example'])
  // Multi-niche playbooks (Finance, Sports, Comedy) apply captionTheme, progressBar and voice cleanly.
  assert.equal(starters.length, 6)
  const finance = applyTemplate(clip, starters[3], cues)
  assert.equal(finance.captionTheme, 'pill')
  assert.equal(finance.progressBar, true)
  assert.equal(finance.voice, 'clean')
  assert.equal(finance.hookSound, 'ding')
  const sports = applyTemplate(clip, starters[4], cues)
  assert.equal(sports.captionTheme, 'punch')
  assert.equal(sports.voice, 'punch')
  assert.equal(sports.hookSound, 'hit')
  assert.ok(edit.safeParse(finance).success)
  assert.ok(edit.safeParse(sports).success)
})
