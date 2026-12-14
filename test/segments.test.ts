import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { link, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  addSegment,
  clipCues,
  clipDuration,
  clipSegments,
  joinEffectAt,
  moveSegment,
  outputToSource,
  removeSegment,
  segmentJoins,
  setSegmentJoin,
  sourceToOutput,
  splitSegment,
  tightenPauses,
  updateSegment,
  validSegments,
} from '../src/segments.ts'
import { joinSoundEvents, mixAccents } from '../src/sound.ts'
import { edit } from '../src/server/store.ts'
import { review } from '../src/review.ts'
import { previews } from '../src/server/preview.ts'
import { Store } from '../src/server/store.ts'
import { detectSilences, probe, render } from '../src/server/media.ts'
import type { Edit, Project } from '../src/model.ts'

const base: Edit = {
  title: 'Non-linear',
  start: 0,
  end: 4e6,
  x: 50,
  style: 'karaoke',
  wordWindow: 2,
  position: 20,
  hook: '',
}

test('segments map source and output clocks cleanly and prevent overlapping duplicates', () => {
  const segments = [
    { start: 2e6, end: 3e6 },
    { start: 0, end: 1e6 },
    { start: 3e6, end: 4e6 },
  ]
  assert.equal(validSegments(segments, 4e6), true)
  // Reject overlapping/duplicated source ranges.
  assert.equal(
    validSegments(
      [
        { start: 0, end: 2e6 },
        { start: 1.5e6, end: 3e6 },
      ],
      4e6,
    ),
    false,
  )
  // Reject tiny segments under 200 ms.
  assert.equal(
    validSegments(
      [
        { start: 0, end: 1e5 },
        { start: 1e6, end: 2e6 },
      ],
      4e6,
    ),
    false,
  )
  const clip: Edit = { ...base, segments }
  const placed = clipSegments(clip)
  assert.deepEqual(
    placed.map((s) => [s.start, s.end, s.outStart, s.outEnd]),
    [
      [2e6, 3e6, 0, 1e6],
      [0, 1e6, 1e6, 2e6],
      [3e6, 4e6, 2e6, 3e6],
    ],
  )
  assert.equal(clipDuration(clip), 3e6)
  assert.equal(sourceToOutput(clip, 2.5e6), 500000)
  assert.equal(sourceToOutput(clip, 0.25e6), 1250000)
  assert.equal(sourceToOutput(clip, 1.5e6), undefined) // skipped middle
  assert.equal(outputToSource(clip, 500000)?.source, 2.5e6)
  assert.equal(outputToSource(clip, 1250000)?.source, 250000)
  assert.equal(outputToSource(clip, 2750000)?.source, 3.75e6)
  // Project cues with word timings into reordered output time.
  const cues = [
    { start: 100000, end: 900000, text: 'First part', wordStarts: [100000, 500000] },
    { start: 1100000, end: 1900000, text: 'Skipped middle' },
    { start: 2100000, end: 2900000, text: 'Cold open', wordStarts: [2100000, 2500000] },
    { start: 3100000, end: 3900000, text: 'Payoff line' },
  ]
  const out = clipCues(clip, cues)
  assert.deepEqual(
    out.map((c) => [c.text, c.start, c.end, c.wordStarts]),
    [
      ['Cold open', 100000, 900000, [100000, 500000]],
      ['First part', 1100000, 1900000, [1100000, 1500000]],
      ['Payoff line', 2100000, 2900000, undefined],
    ],
  )
  // Pure editing helpers: split, move, update, remove, add.
  const split = splitSegment(base, 1.5e6)!
  assert.deepEqual(split, [
    { start: 0, end: 1.5e6 },
    { start: 1.5e6, end: 4e6 },
  ])
  const moved = moveSegment({ ...base, segments: split }, 1, -1)!
  assert.deepEqual(moved, [
    { start: 1.5e6, end: 4e6 },
    { start: 0, end: 1.5e6 },
  ])
  assert.equal(removeSegment({ ...base, segments: moved }, 0, 4e6)?.length, 1)
  assert.equal(updateSegment({ ...base, segments: split }, 0, 0, 2e6, 4e6), undefined) // overlaps seg 1
  assert.ok(updateSegment({ ...base, segments: split }, 0, 0, 1.2e6, 4e6))
  assert.ok(addSegment({ ...base, segments: [{ start: 0, end: 1e6 }] }, 2e6, 3e6, 4e6))
  assert.equal(
    addSegment({ ...base, segments: [{ start: 0, end: 1e6 }] }, 500000, 2e6, 4e6),
    undefined,
  )
  // Store rejects overlapping segments and accepts valid non-linear edits; review surfaces segments.
  const store = new Store(':memory:')
  const project: Project = {
    id: 'seg-proj',
    version: 1,
    name: 'Demo',
    duration: 4e6,
    width: 320,
    height: 180,
    cues,
    clips: [clip],
  }
  store.create(project)
  const rep = review(project, 0)
  assert.equal(rep.duration, 3e6)
  assert.equal(rep.segments?.length, 3)
  assert.equal(rep.opening[0].text, 'Cold open')
  assert.equal(rep.closing.at(-1)?.text, 'Payoff line')
  assert.throws(() =>
    store.change(project.id, {
      version: 1,
      clips: [
        {
          ...clip,
          segments: [
            { start: 0, end: 2e6 },
            { start: 1e6, end: 3e6 },
          ],
        },
      ],
    }),
  )
  store.db.close()
})

function sampleRgb(file: string, seconds: number) {
  const buf = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-ss',
    String(seconds),
    '-i',
    file,
    '-frames:v',
    '1',
    '-vf',
    'crop=40:40,scale=1:1',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    'pipe:1',
  ])
  return [buf[0], buf[1], buf[2]] as const
}

test('render a three-segment non-linear synthetic source and match every join in the MP4', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-seg-'))
  try {
    const source = join(dir, 'source.mp4')
    // Build a 4 s source with 4 distinct solid 1 s bands:
    // 0-1s RED, 1-2s GREEN (skipped), 2-3s BLUE (moved first), 3-4s YELLOW (last).
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=320x180:r=30:d=1',
      '-f',
      'lavfi',
      '-i',
      'color=green:s=320x180:r=30:d=1',
      '-f',
      'lavfi',
      '-i',
      'color=blue:s=320x180:r=30:d=1',
      '-f',
      'lavfi',
      '-i',
      'color=yellow:s=320x180:r=30:d=1',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=4',
      '-filter_complex',
      '[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0[v]',
      '-map',
      '[v]',
      '-map',
      '4:a',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      source,
    ])
    const segments = [
      { start: 2e6, end: 3e6 },
      { start: 0, end: 1e6 },
      { start: 3e6, end: 4e6 },
    ]
    const clip: Edit = {
      ...base,
      start: 0,
      end: 4e6,
      segments,
      hook: 'Teaser',
      hookSound: 'tap',
    }
    const cues = [
      { start: 100000, end: 900000, text: 'Red middle' },
      { start: 1100000, end: 1900000, text: 'Green omitted' },
      { start: 2100000, end: 2900000, text: 'Blue opening' },
      { start: 3100000, end: 3900000, text: 'Yellow ending' },
    ]
    const outDir = join(dir, 'out')
    await render(source, outDir, clip, cues, () => {}, dir)
    const mp4 = join(outDir, 'clip.mp4')
    const info = await probe(mp4)
    assert.equal(info.width, 1080)
    assert.equal(info.height, 1920)
    assert.equal(info.audio, 'aac')
    assert.ok(Math.abs(info.duration - 3e6) <= 100000)
    // Verify each segment and both joins match outputToSource(clip, t):
    // 0.0-1.0s BLUE, 1.0-2.0s RED, 2.0-3.0s YELLOW (never GREEN).
    const beforeJoin1 = sampleRgb(mp4, 0.9)
    const afterJoin1 = sampleRgb(mp4, 1.1)
    const beforeJoin2 = sampleRgb(mp4, 1.9)
    const afterJoin2 = sampleRgb(mp4, 2.1)
    assert.ok(beforeJoin1[2] > 180 && beforeJoin1[0] < 80, 'expected blue before join 1')
    assert.ok(
      afterJoin1[0] > 180 && afterJoin1[1] < 80 && afterJoin1[2] < 80,
      'expected red after join 1',
    )
    assert.ok(
      beforeJoin2[0] > 180 && beforeJoin2[1] < 80 && beforeJoin2[2] < 80,
      'expected red before join 2',
    )
    assert.ok(
      afterJoin2[0] > 180 && afterJoin2[1] > 180 && afterJoin2[2] < 80,
      'expected yellow after join 2',
    )
    // Review an unsaved reorder without queuing a job or writing a revision.
    await link(source, join(dir, 'demo.video'))
    const store = new Store(':memory:')
    try {
      store.create({
        id: 'demo',
        version: 1,
        name: 'Demo',
        duration: 4e6,
        width: 320,
        height: 180,
        clips: [base],
        cues,
      })
      const preview = previews(dir, store)
      const request = { version: 1, index: 0, clip, cues }
      const prepare = () => preview.prepare('demo', request, new AbortController().signal)
      const url = await prepare()
      const file = preview.path(url.split('/').at(-1)!)
      const result = await probe(file)
      assert.equal(result.width, 540)
      assert.equal(result.height, 960)
      assert.equal(result.audio, 'aac')
      assert.equal(await prepare(), url)
      assert.equal(store.jobs().length, 0)
      assert.equal(store.read('demo').version, 1)
      for (const t of [0.96, 1, 1.96, 2]) {
        const reference = sampleRgb(mp4, t)
        const actual = sampleRgb(file, t)
        assert.ok(
          actual.every((value, i) => Math.abs(value - reference[i]) < 10),
          'cut at ' + t,
        )
      }
      store.change('demo', { version: 1, clips: [clip] })
      const job = store.enqueue('demo', 2, 0)
      const folder = join(dir, 'exports', job.id)
      await mkdir(folder, { recursive: true })
      await link(mp4, join(folder, 'clip.mp4'))
      store.record({ ...job, status: 'done' })
      request.version = 2
      assert.equal(await prepare(), '/api/jobs/' + job.id + '/clip.mp4')
    } finally {
      store.db.close()
    }
    const srtText = await readFile(join(outDir, 'clip.srt'), 'utf8')
    assert.ok(srtText.includes('Blue opening'))
    assert.ok(srtText.includes('Red middle'))
    assert.ok(srtText.includes('Yellow ending'))
    assert.ok(!srtText.includes('Green omitted'))
    assert.ok(srtText.indexOf('Blue opening') < srtText.indexOf('Red middle'))
    assert.ok(srtText.indexOf('Red middle') < srtText.indexOf('Yellow ending'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('tightenPauses cuts dead air with breath padding without slicing active cues', async () => {
  const clip: Edit = { ...base, start: 0, end: 5e6 }
  const cues = [
    { start: 200000, end: 1300000, text: 'First point', wordStarts: [200000, 750000] },
    { start: 2800000, end: 4000000, text: 'Second point', wordStarts: [2800000, 3400000] },
  ]
  const silences = [
    { start: 1300000, end: 2800000 }, // 1.5s interior pause -> cut [1.44s .. 2.66s]
    { start: 4000000, end: 5000000 }, // 1.0s trailing pause -> trim end to 4.14s
  ]
  const proposal = tightenPauses(clip, cues, silences)
  assert.equal(proposal.segments.length, 2)
  assert.deepEqual(proposal.segments, [
    { start: 0, end: 1440000 },
    { start: 2660000, end: 4140000 },
  ])
  assert.equal(proposal.removed.length, 2)
  assert.equal(proposal.savedUs, 1220000 + 860000)
  // Word marks survive cleanly after tightening.
  const projected = clipCues({ ...clip, segments: proposal.segments }, cues)
  assert.equal(projected.length, 2)
  assert.deepEqual(projected[0].wordStarts, [200000, 750000])
  assert.deepEqual(projected[1].wordStarts, [1580000, 2180000])

  // Never cuts inside an active cue even if raw audio reports silence there.
  const protectedCues = [{ start: 0, end: 5e6, text: 'One continuous cue' }]
  assert.equal(tightenPauses(clip, protectedCues, silences).savedUs, 0)

  // Integration check with FFmpeg silencedetect on a synthetic source with a 1.4s dead-air gap.
  const dir = await mkdtemp(join(tmpdir(), 'fc-tighten-'))
  try {
    const source = join(dir, 'pauses.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=160x90:r=10:d=5',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1.2',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=44100:cl=mono:d=1.6',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=520:duration=2.2',
      '-filter_complex',
      '[1:a][2:a][3:a]concat=n=3:v=0:a=1[a]',
      '-map',
      '0:v',
      '-map',
      '[a]',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      source,
    ])
    const found = await detectSilences(source, 0, 5e6)
    assert(found.length >= 1)
    const auto = tightenPauses({ ...base, start: 0, end: 5e6 }, [], found)
    assert(auto.segments.length === 2, `expected 2 segments, got ${auto.segments.length}`)
    assert(auto.savedUs >= 1_000_000, `expected >= 1s saved, got ${auto.savedUs}`)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('segment join transitions and sounds align in preview math and FFmpeg export without duration drift', async () => {
  const withJoins = setSegmentJoin(
    {
      ...base,
      segments: [
        { start: 0, end: 1e6 },
        { start: 1e6, end: 2e6 },
        { start: 2e6, end: 3e6 },
      ],
    },
    0,
    { joinTransition: 'flash', joinSound: 'whoosh' },
  )!
  const bothJoins = setSegmentJoin({ ...base, segments: withJoins }, 1, {
    joinTransition: 'whip',
    joinSound: 'hit',
  })!
  const clip: Edit = { ...base, start: 0, end: 3e6, segments: bothJoins, hook: '', style: 'off' }
  assert.equal(edit.safeParse(clip).success, true)
  assert.equal(
    edit.safeParse({
      ...clip,
      segments: [{ start: 0, end: 1e6, joinTransition: 'spin' as never }],
    }).success,
    false,
  )
  assert.equal(segmentJoins(clip).length, 2)
  assert.ok(joinEffectAt(clip, 1e6).flash > 0.85)
  assert.equal(joinEffectAt(clip, 500000).flash, 0)
  assert.ok(joinEffectAt(clip, 1950000).shiftPct < 0)
  assert.ok(joinEffectAt(clip, 2050000).shiftPct > 0)
  assert.ok(joinEffectAt(clip, 2e6).scale > 1.2)
  const zoomClip: Edit = {
    ...clip,
    segments: [
      { start: 0, end: 1e6, joinTransition: 'zoom' },
      { start: 1e6, end: 2e6 },
    ],
  }
  assert.ok(joinEffectAt(zoomClip, 1e6).scale > 1.17)
  // Whoosh leads the cut by 140ms; hit lands right on the cut.
  assert.deepEqual(joinSoundEvents(clip), [
    { at: 860000, kind: 'whoosh' },
    { at: 2000000, kind: 'hit' },
  ])
  assert.equal(mixAccents(clip, []).length, 2)

  const dir = await mkdtemp(join(tmpdir(), 'fc-joinfx-'))
  try {
    const source = join(dir, 'source.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=navy:s=320x180:r=30:d=1',
      '-f',
      'lavfi',
      '-i',
      'color=darkred:s=320x180:r=30:d=1',
      '-f',
      'lavfi',
      '-i',
      'color=darkgreen:s=320x180:r=30:d=1',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=cl=stereo:r=48000:d=3',
      '-filter_complex',
      '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]',
      '-map',
      '[v]',
      '-map',
      '3:a',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      source,
    ])
    const outDir = join(dir, 'out')
    await render(source, outDir, clip, [], () => {}, dir)
    const mp4 = join(outDir, 'clip.mp4')
    const info = await probe(mp4)
    assert.ok(Math.abs(info.duration - 3e6) <= 100000)
    // Flash peaks bright white right at 1.0s while 0.7s stays dark navy.
    const before = sampleRgb(mp4, 0.7)
    const peak = sampleRgb(mp4, 1.0)
    assert.ok(before[0] < 40 && before[1] < 40, `expected dark frame at 0.7s, got ${before}`)
    assert.ok(
      peak[0] > 180 && peak[1] > 180 && peak[2] > 180,
      `expected white flash peak at 1.0s, got ${peak}`,
    )
    // Also verify zoom transition renders cleanly with zero error.
    const zoomDir = join(dir, 'zoom')
    await render(source, zoomDir, zoomClip, [], () => {}, dir)
    const zoomInfo = await probe(join(zoomDir, 'clip.mp4'))
    assert.ok(Math.abs(zoomInfo.duration - 2e6) <= 100000)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
