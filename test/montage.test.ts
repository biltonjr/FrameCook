import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { montagePlan, montageSchema, montageCues } from '../src/montage.ts'
const take = { project: randomUUID(), version: 1, start: 1e6, end: 2e6 }
const other = { ...take, project: randomUUID() }
const recipe = { name: 'Cut', picture: [take, other], voice: [{ ...other, at: 500000 }] }
test('detached dialogue crosses a shot boundary and resumes the matching original time', () => {
  const plan = montagePlan(recipe)
  assert.deepEqual(
    plan.audio.map((s) => [s.at, s.duration, s.source?.start]),
    [
      [0, 500000, 1e6],
      [500000, 1e6, 1e6],
      [1500000, 500000, 1500000],
    ],
  )
  const cues = montageCues(plan.audio, (id) =>
    id === other.project
      ? [{ start: 1e6, end: 1400000, text: 'two words', wordStarts: [1e6, 1200000] }]
      : [],
  )
  assert.deepEqual(cues, [
    { start: 500000, end: 900000, text: 'two words', wordStarts: [500000, 700000] },
  ])
})
test('disabled shots ripple, mute clears dialogue and fractional cuts round cumulatively', () => {
  const picture = Array.from({ length: 10 }, () => ({ ...take, end: 1110000, mute: true }))
  const plan = montagePlan({
    ...recipe,
    picture: [...picture, { ...other, disabled: true }],
    voice: [{ ...recipe.voice[0], disabled: true }],
  })
  assert.equal(plan.duration, 1100000)
  assert.equal(
    plan.picture.reduce((sum, t) => sum + t.frames, 0),
    33,
  )
  assert.ok(plan.audio.every((s) => !s.source))
})
test('reject unsafe sources, overlapping lines and short or unbounded plans', () => {
  assert.throws(() => montageSchema.parse({ ...recipe, picture: [{ ...take, project: '../bad' }] }))
  assert.throws(() => montagePlan({ ...recipe, voice: [...recipe.voice, ...recipe.voice] }))
  for (const end of [0, 1200000, 182e6])
    assert.throws(() => montagePlan({ ...recipe, picture: [{ ...take, end }], voice: [] }))
})

test('speed retimes linked words, resumes after a natural voice and counts output frames', () => {
  const plan = montagePlan({
    ...recipe,
    picture: [
      { ...take, speed: 0.5 },
      { ...other, speed: 2 },
    ],
  })
  assert.deepEqual(
    plan.picture.map((s) => [s.at, s.frames]),
    [
      [0, 60],
      [2000000, 15],
    ],
  )
  assert.deepEqual(
    plan.audio.map((s) => [s.source?.start, s.source?.end, s.source?.speed]),
    [
      [1e6, 1250000, 0.5],
      [1e6, 2e6, 1],
      [1750000, 2e6, 0.5],
      [1e6, 2e6, 2],
    ],
  )
  const cues = montageCues(plan.audio, () => [
    { start: 1e6, end: 1200000, text: 'a b', wordStarts: [1e6, 1100000] },
  ])
  assert.deepEqual(
    cues.map((c) => c.wordStarts),
    [
      [0, 200000],
      [500000, 600000],
      [2000000, 2050000],
    ],
  )
  for (const shot of [{ speed: 0 }, { speed: 2.1 }, { endX: 110 }, { y: -1 }])
    assert.throws(() => montageSchema.parse({ ...recipe, picture: [{ ...take, ...shot }] }))
})

test('forked shot clocks distinguish source anchors from reordered output', async () => {
  const { variantClock, retimeClip } = await import('../src/montage-variant.ts')
  const before = montagePlan(recipe)
  const after = montagePlan({ ...recipe, picture: [{ ...take, speed: 0.5 }, other] })
  const source = variantClock(before, after, 'shots')
  assert.equal(source(1e6), 2e6)
  assert.equal(variantClock(before, after, 'scale')(1e6), 1500000)
  const original = {
    start: 0,
    end: 2e6,
    title: 'Test',
    position: 22,
    style: 'off' as const,
    x: 50,
    hook: '',
    segments: [
      { start: 1e6, end: 2e6, speed: 2 },
      { start: 0, end: 1e6 },
    ],
    layers: [
      {
        id: 'label',
        kind: 'explanation' as const,
        title: 'Hi',
        x: 50,
        y: 50,
        start: 500000,
        end: 1500000,
        path: [
          { at: 500000, x: 0, y: 1 },
          { at: 1e6, x: 100, y: 1 },
        ],
      },
      {
        id: 'spot',
        kind: 'mask' as const,
        anchor: 'source' as const,
        x: 20,
        y: 10,
        start: 1e6,
        end: 2e6,
      },
    ],
  }
  const c = retimeClip(original, source)
  assert.deepEqual(
    c.layers?.map((l) => [l.start, l.end]),
    [
      [500000, 2500000],
      [2e6, 3e6],
    ],
  )
  assert.equal(c.layers?.[0].path?.[1].at, 1500000)
  assert.equal(original.layers[0].path?.[1].at, 1e6)
})
