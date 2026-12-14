import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { leadPlan, reorder } from '../src/lead.ts'
import { assemble } from '../src/server/lead.ts'
import { edit } from '../src/server/store.ts'
import type { Edit } from '../src/model.ts'
const clip: Edit = {
  title: 'Cut',
  start: 1e6,
  end: 5e6,
  position: 17,
  style: 'karaoke',
  x: 20,
  hook: 'Why?',
  shots: [{ at: 2e6, x: 80 }],
  zoomBeats: [{ at: 2e6, amount: 8, duration: 2e6 }],
}
const cues = ['A', 'B', 'C', 'D'].map((text, i) => ({
  text,
  start: (i + 1) * 1e6,
  end: (i + 2) * 1e6,
  wordStarts: [(i + 1) * 1e6],
}))
test('reorder complete phrases without doubling speech or losing word marks', () => {
  const parts = leadPlan(clip, cues, 2e6, 3e6)!
  const copy = reorder(clip, cues, parts)
  assert.equal(copy.cues.map((c) => c.text).join(''), 'BCAD')
  assert.deepEqual(
    copy.cues.map((c) => c.wordStarts),
    [[0], [1e6], [2e6], [3e6]],
  )
  assert.equal(copy.clip.x, 80)
  assert.deepEqual(copy.clip.shots, [
    { at: 2e6, x: 20 },
    { at: 3e6, x: 80 },
  ])
  assert.equal(copy.clip.zoomBeats![0].at, 0)
  assert.equal(copy.clip.hookStyle, 'off')
  assert.equal(edit.safeParse(copy.clip).success, true)
  assert.equal(clip.start, 1e6)
  for (const [a, b] of [
    [1e6, 1e6],
    [2e6, 4e6],
    [3e6, 2e6],
    [2.1e6, 3e6],
  ])
    assert.equal(leadPlan(clip, cues, a, b), undefined)
})
test('ffmpeg joins both streams in the new order, within one frame', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-lead-'))
  try {
    const source = join(dir, 'src.mp4'),
      output = join(dir, 'out.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      "color=black:size=160x90:rate=25:duration=5,drawbox=color=white:t=fill:enable='between(t,2,3.99)'",
      '-f',
      'lavfi',
      '-i',
      "sine=d=5,volume=0:enable='between(t,2,3.99)'",
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      source,
    ])
    const result = await assemble(source, output, leadPlan(clip, cues, 2e6, 3e6)!)
    assert.ok(Math.abs(result.duration - 4e6) < 34000)
    const bytes = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      output,
      '-vf',
      'fps=1,scale=1:1,format=gray',
      '-f',
      'rawvideo',
      '-',
    ])
    assert.deepEqual(
      [...bytes].map((n) => n > 127),
      [true, true, false, false],
    )
    const wave = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      output,
      '-ar',
      '8000',
      '-ac',
      '1',
      '-f',
      's16le',
      '-',
    ])
    assert.ok(Math.abs(wave.length - 64000) < 600)
    assert.ok(wave.subarray(8000, 16000).every((x) => x === 0))
    assert.ok(wave.subarray(38000, 46000).some((x) => x !== 0))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('spoken openings remap source anchors, paths and rates without restoring discarded footage', () => {
  const cut: Edit = {
    ...clip,
    segments: [
      { start: 1e6, end: 3e6, speed: 2 },
      { start: 4e6, end: 5e6, speed: 0.5 },
    ],
    layers: [
      {
        id: 'face',
        kind: 'mask',
        anchor: 'source',
        start: 1e6,
        end: 3e6,
        x: 50,
        y: 50,
        path: [
          { at: 1e6, x: 20, y: 50 },
          { at: 3e6, x: 80, y: 50 },
        ],
      },
    ],
    audioClips: [
      { id: 'ping', asset: 'a'.repeat(64), anchor: 'source', at: 2.1e6, duration: 1e5, offset: 0 },
      { id: 'intro', asset: 'b'.repeat(64), at: 0, duration: 1e5, offset: 0 },
    ],
  }
  const plan = leadPlan(cut, cues, 2e6, 2e6)!
  const result = reorder(cut, cues, plan)
  assert.equal(result.cues.map((c) => c.text).join(''), 'BAD')
  assert.deepEqual(
    result.clip.audioClips?.map((a) => a.at),
    [100000, 0],
  )
  assert.deepEqual(
    result.clip.segments?.map((s) => s.speed),
    [2, 2, 0.5],
  )
  assert.deepEqual(
    result.clip.layers?.map((l) => [l.start, l.end, l.path?.[0].x]),
    [
      [0, 1e6, 50],
      [1e6, 2e6, 20],
    ],
  )
  edit.parse(result.clip)
})
