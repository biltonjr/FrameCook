import { panAt } from '../src/model.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, type Scan } from '../src/analysis.ts'

const clip = {
  start: 1e6,
  end: 4e6,
  style: 'white' as const,
  title: 'A',
  position: 18,
  x: 40,
  shots: [{ at: 3e6, x: 94 }],
  hook: '',
}
const scan: Scan = {
  samples: Array.from({ length: 15 }, () => [[0.35, 0.08, 0.25, 0.18]]),
  step: 200000,
  cuts: [],
  pauses: [],
}
test('use stable face positions and avoid touching an ambiguous wide shot', () => {
  const result = analyze(
    {
      ...scan,
      cuts: [3e6],
      samples: scan.samples.map((s, i) => (i < 10 ? s : [...s, [0.8, 0.11, 0.2, 0.1]])),
    },
    clip,
    1280,
    720,
  )
  assert.deepEqual(
    result.views.map((v) => v.reason),
    ['single', 'group'],
  )
  assert.equal(result.framing.x, 28)
  assert.deepEqual(result.framing.shots, clip.shots)
  assert.equal(result.zoom, 100)
  assert.equal(analyze(scan, clip, 1280, 720).zoom, 115)
})
test('hold manual framing without faces and trim only edges with padding', () => {
  const result = analyze(
    {
      ...scan,
      samples: [],
      pauses: [
        [1e6, 1.5e6],
        [2e6, 2.7e6],
        [3.4e6, 4e6],
      ],
    },
    clip,
    1280,
    720,
  )
  assert.deepEqual(result.framing, { x: 40, shots: clip.shots })
  assert.deepEqual(result.trim, { start: 1.36e6, end: 3.6e6 })
  assert.equal(result.pauses.length, 3)
  assert.equal(analyze({ ...scan, pauses: [[1e6, 4e6]] }, clip, 1280, 720).trim, null)
})

test('follow a continuous single face with smooth anchors but reject a sudden switch', () => {
  const moving: Scan = {
    ...scan,
    samples: scan.samples.map((_, i) => [[0.25 + 0.035 * i, 0.08, 0.25, 0.18]]),
  }
  const plan = analyze(moving, clip, 1280, 720)
  assert.equal(plan.views[0].reason, 'tracking')
  assert.equal(plan.framing.shots.length, 1)
  const track = { ...clip, ...plan.framing }
  assert.equal(panAt(track, 2.4e6), (track.x + track.shots[0].x) / 2)
  assert.equal(panAt(clip, 2.99e6), 40)
  assert.equal(panAt(clip, 3e6), 94)
  moving.samples[7][0][0] = 0.86
  assert.equal(analyze(moving, clip, 1280, 720).views[0].reason, 'motion')
})
