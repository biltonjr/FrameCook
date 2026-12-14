import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { panAt, type Project } from '../src/model.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activityCues, analyze, type Scan } from '../src/analysis.ts'
import { inspect, visionReady } from '../src/server/vision.ts'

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
  // Brief 2-frame face dropout (blink/profile turn) still tracks smoothly, while a 4-frame dropout rejects.
  const briefGap: Scan = {
    ...scan,
    samples: scan.samples.map((_, i) =>
      i === 5 || i === 6 ? [] : [[0.25 + 0.035 * i, 0.08, 0.25, 0.18]],
    ),
  }
  assert.equal(analyze(briefGap, clip, 1280, 720).views[0].reason, 'tracking')
  const longGap: Scan = {
    ...scan,
    samples: scan.samples.map((_, i) =>
      i >= 5 && i <= 8 ? [] : [[0.25 + 0.035 * i, 0.08, 0.25, 0.18]],
    ),
  }
  assert.equal(analyze(longGap, clip, 1280, 720).views[0].reason, 'motion')
})

test('activeSpeakerPlan follows dominant speakers with hysteresis and uses split for overlap', () => {
  // 30 frames at 5 fps = 6 seconds:
  // 0..9 (2s): left speaks (with a brief 2-frame nod from right at frames 4-5 -> ignored!)
  // 10..19 (2s): right speaks clearly
  // 20..29 (2s): both talk simultaneously -> split-screen
  const samples = Array.from({ length: 30 }, (_, i) => {
    let leftMotion = 0.4
    let rightMotion = 0.4
    if (i < 10) {
      leftMotion = 7.5
      rightMotion = i === 4 || i === 5 ? 9.0 : 0.4
    } else if (i < 20) {
      leftMotion = 0.4
      rightMotion = 8.2
    } else {
      leftMotion = 6.2
      rightMotion = 5.8
    }
    return [
      [0.22, 0.1, 0.25, 0.2, leftMotion] as [number, number, number, number, number],
      [0.78, 0.1, 0.25, 0.2, rightMotion] as [number, number, number, number, number],
    ]
  })
  const result = analyze(
    { samples, step: 200000, cuts: [], pauses: [] },
    { ...clip, start: 0, end: 6e6, shots: undefined },
    1280,
    720,
  )
  assert(result.speakerShots && result.speakerShots.length === 3)
  assert.deepEqual(
    result.speakerShots.map((s) => [s.speaker, s.layout]),
    [
      ['left', 'fill'],
      ['right', 'fill'],
      ['both', 'split'],
    ],
  )
  assert(result.speakerShots[0].x < 25)
  assert(result.speakerShots[1].x > 75)
  assert(result.speakerShots[2].splitX !== undefined && result.speakerShots[2].splitX > 75)
})

test('activityCues detects silent visual action and localized facial reactions while ignoring cuts and pans', () => {
  const cut = { ...clip, start: 0, end: 4e6, shots: undefined }
  const syntheticScan: Scan = {
    step: 200000,
    cuts: [2400000],
    pauses: [[0, 1400000]],
    // Low steady motion, silent action burst at 0.6s-1.0s (indices 3..5), cut spike at 2.4s (idx 12), global pan at 3.2s (idx 16).
    frameMotion: [
      0, 1.2, 1.1, 18.5, 22.0, 16.0, 1.3, 1.0, 1.4, 1.1, 1.2, 1.0, 62.0, 1.5, 1.2, 1.0, 14.0, 1.1,
      1.0, 1.0,
    ],
    samples: Array.from({ length: 20 }, (_, i) => {
      // Localized facial reaction at 1.6s-2.0s (indices 8..9) where global motion stays flat (~1.2).
      if (i === 8 || i === 9) return [[0.5, 0.14, 0.2, 0.25, 4.0, 16.5]]
      // Global pan at index 16 has high frameMotion (14) and matching face delta (12) -> NOT a localized reaction.
      if (i === 16) return [[0.5, 0.14, 0.2, 0.25, 3.0, 12.0]]
      return [[0.5, 0.14, 0.2, 0.25, 1.0, 1.2]]
    }),
  }
  const transcript = [{ start: 1500000, end: 3600000, text: 'Watch his face right there' }]
  const cues = activityCues(syntheticScan, cut, transcript)
  const action = cues.find((c) => c.kind === 'action' && c.at === 600000)
  assert.ok(action, `expected silent action at 0.6s, got ${JSON.stringify(cues)}`)
  assert.equal(action.silent, true)
  assert.equal(action.reason, 'silent_action')
  // Cut spike at 2.4s must NOT trigger an action cue.
  assert.ok(!cues.some((c) => Math.abs(c.at - 2400000) <= 200000))
  // Localized facial reaction at 1.6s IS detected (spoken), while global pan at 3.2s is NOT flagged as reaction.
  const reaction = cues.find((c) => c.kind === 'reaction')
  assert.ok(reaction && reaction.at === 1600000 && reaction.reason === 'facial_reaction')
  assert.equal(reaction.silent, false)
  assert.ok(!cues.some((c) => c.kind === 'reaction' && c.at === 3200000))
})

test('inspect detects a silent visual action burst in a synthetic video without mistaking a hard cut', async (t) => {
  if (!visionReady()) {
    t.skip('Optional local vision helper (.framecook-tools) is not installed')
    return
  }
  const dir = await mkdtemp(join(tmpdir(), 'fc-action-'))
  try {
    const video = join(dir, 'silent-action.mp4')
    // 0-0.8s static dark navy, 0.8-1.6s rapid moving white bar (silent action!), 1.6-2.4s static navy, 2.4-3.2s hard cut to bright green.
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=#101820:s=320x180:r=25:d=0.8',
      '-f',
      'lavfi',
      '-i',
      "color=c=#101820:s=320x180:r=25:d=0.8,geq=r='if(lt(mod(X+T*280,80),40),240,16)':g='if(lt(mod(X+T*280,80),40),240,24)':b='if(lt(mod(X+T*280,80),40),240,32)'",
      '-f',
      'lavfi',
      '-i',
      'color=c=#101820:s=320x180:r=25:d=0.8',
      '-f',
      'lavfi',
      '-i',
      'color=c=#20c960:s=320x180:r=25:d=0.8',
      '-filter_complex',
      '[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0[v]',
      '-map',
      '[v]',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      video,
    ])
    const cut = { ...clip, start: 0, end: 3200000, shots: undefined }
    const project: Project = {
      id: 'act-proj',
      version: 1,
      name: 'Silent Action',
      duration: 3200000,
      width: 320,
      height: 180,
      cues: [],
      clips: [cut],
    }
    const report = await inspect(video, project, cut)
    assert.ok(
      report.activityCues.some(
        (c) => c.kind === 'action' && c.silent && c.at >= 600000 && c.at <= 1600000,
      ),
      `expected silent action burst in 0.8-1.6s, got ${JSON.stringify(report.activityCues)}`,
    )
    assert.ok(
      !report.activityCues.some((c) => Math.abs(c.at - 2400000) <= 200000),
      'expected camera cut at 2.4s not to fire as an action cue',
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('missing transcript or adjacent silence never establishes silent action', () => {
  const data = {
    samples: [[], [], [], [], []],
    step: 200000,
    cuts: [],
    pauses: [],
    frameMotion: [0, 1, 30, 0, 1],
  }
  const cut = { ...clip, start: 0, end: 1e6 }
  assert.equal(activityCues(data, cut)[0].reason, 'visual_burst')
  assert.equal(
    activityCues({ ...data, hasAudio: true, pauses: [[0, 400000]] }, cut)[0].silent,
    false,
  )
  assert.equal(activityCues({ ...data, hasAudio: false }, cut)[0].silent, true)
})
