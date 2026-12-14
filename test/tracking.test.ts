import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { analyze } from '../src/analysis.ts'
import type { Edit, Project } from '../src/model.ts'
import { trackObject, trackerReady } from '../src/server/vision.ts'
import { planObjectTrack, trackTargetSchema, type RawTrackScan } from '../src/tracking.ts'

const baseClip: Edit = {
  title: 'Tracked cut',
  start: 0,
  end: 4e6,
  x: 35,
  y: 45,
  style: 'off',
  position: 20,
  hook: '',
  shots: [{ at: 3200000, x: 80 }],
}

test('planObjectTrack reports occlusions, stops at camera cuts and preserves manual framing when uncertain', () => {
  assert.equal(trackTargetSchema.safeParse({ x: 0.1, y: 0.2, w: 0.15, h: 0.2 }).success, true)
  assert.equal(trackTargetSchema.safeParse({ x: 0.9, y: 0.2, w: 0.2, h: 0.2 }).success, false)

  const raw: RawTrackScan = {
    step: 200000,
    cuts: [2800000],
    samples: [
      { at: 0, box: [0.1, 0.35, 0.12, 0.2], confidence: 1, state: 'tracked' },
      { at: 200000, box: [0.18, 0.35, 0.12, 0.2], confidence: 0.94, state: 'tracked' },
      { at: 400000, box: [0.26, 0.35, 0.12, 0.2], confidence: 0.91, state: 'tracked' },
      { at: 600000, box: [0.34, 0.35, 0.12, 0.2], confidence: 0.88, state: 'tracked' },
      // Passes behind an obstruction for 600ms (low confidence / null box).
      { at: 800000, box: null, confidence: 0.28, state: 'occluded' },
      { at: 1000000, box: null, confidence: 0.19, state: 'occluded' },
      { at: 1200000, box: null, confidence: 0.24, state: 'occluded' },
      // Re-emerges on the right side before the camera cut at 2.8s.
      { at: 1400000, box: [0.58, 0.35, 0.12, 0.2], confidence: 0.87, state: 'tracked' },
      { at: 1600000, box: [0.66, 0.35, 0.12, 0.2], confidence: 0.9, state: 'tracked' },
      { at: 1800000, box: [0.74, 0.35, 0.12, 0.2], confidence: 0.89, state: 'tracked' },
      { at: 2000000, box: [0.8, 0.35, 0.12, 0.2], confidence: 0.86, state: 'tracked' },
      { at: 2200000, box: [0.82, 0.35, 0.12, 0.2], confidence: 0.41, state: 'tracked' },
      { at: 2400000, box: [0.83, 0.35, 0.12, 0.2], confidence: 0.35, state: 'tracked' },
      { at: 2600000, box: [0.84, 0.35, 0.12, 0.2], confidence: 0.31, state: 'tracked' },
      // Camera cut at 2.8s stops tracking cleanly.
      { at: 2800000, box: null, confidence: 0, state: 'cut' },
      { at: 3000000, box: null, confidence: 0, state: 'cut' },
    ],
  }

  const plan = planObjectTrack(raw, baseClip, 1280, 720)
  assert.equal(plan.timebase, 'source microseconds')
  assert.equal(plan.stoppedAtCut, 2800000)
  assert.equal(plan.segments.length, 2)
  assert.equal(plan.occlusions.length, 2)
  assert.equal(plan.occlusions[0].recovered, true)
  assert.equal(plan.occlusions[1].recovered, false)
  assert.ok(plan.uncertain.some((u) => u.reason === 'occluded'))
  assert.ok(plan.uncertain.some((u) => u.reason === 'low_confidence'))
  assert.ok(plan.uncertain.some((u) => u.reason === 'cut'))
  assert.equal(plan.preservedManualFraming, true)
  // Manual shot after the cut stays intact and manual x=35 is restored across occluded gap.
  assert.ok(plan.framing.shots.some((s) => s.at === 3200000 && s.x === 80))
  assert.ok(plan.framing.shots.some((s) => s.at === 800000 && s.x === 35))
  // Low confidence across the whole clip keeps original manual framing completely untouched.
  const allUncertain = planObjectTrack(
    {
      step: 200000,
      cuts: [],
      samples: [
        { at: 0, box: null, confidence: 0.2, state: 'occluded' },
        { at: 200000, box: null, confidence: 0.15, state: 'occluded' },
      ],
    },
    baseClip,
    1280,
    720,
  )
  assert.equal(allUncertain.framing.x, baseClip.x)
  assert.deepEqual(allUncertain.framing.shots, baseClip.shots)
})

test('missing optional tracker fails cleanly without affecting existing face analysis', async () => {
  const project: Project = {
    id: 'track-missing',
    version: 1,
    name: 'Fallback',
    duration: 4e6,
    width: 640,
    height: 360,
    cues: [],
    clips: [baseClip],
  }
  await assert.rejects(
    trackObject(
      '/tmp/nonexistent.mp4',
      project,
      baseClip,
      { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
      {
        pythonPath: '/tmp/no-such-python-binary',
      },
    ),
    /TRACKER_MISSING/,
  )
  // Existing face analysis still operates independently.
  const facePlan = analyze(
    {
      step: 200000,
      cuts: [],
      pauses: [],
      samples: Array.from({ length: 10 }, () => [[0.5, 0.1, 0.25, 0.2]]),
    },
    { ...baseClip, end: 2e6 },
    1280,
    720,
  )
  assert.equal(facePlan.views[0].reason, 'single')
})

test('tracks a synthetic moving object behind an obstruction and stops at a hard camera cut', async (t) => {
  if (!trackerReady()) {
    t.skip('Optional local OpenCV helper (.framecook-tools/bin/python) is not installed')
    return
  }
  const dir = await mkdtemp(join(tmpdir(), 'fc-track-'))
  try {
    const video = join(dir, 'occluded.mp4')
    // 0.0-2.8s: bright orange target (72x72) moves left -> right behind a dark gray central pillar (x=250..370).
    // 2.8-4.0s: hard scene cut to a bright teal/white frame.
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=#121b28:s=640x360:r=25:d=2.8',
      '-f',
      'lavfi',
      '-i',
      'color=c=#ff9900:s=72x72:r=25:d=2.8',
      '-f',
      'lavfi',
      '-i',
      'color=c=#4d5563:s=130x360:r=25:d=2.8',
      '-f',
      'lavfi',
      '-i',
      'color=c=#2bd9b8:s=640x360:r=25:d=1.2',
      '-filter_complex',
      "[0:v][1:v]overlay=x='36+180*t':y=144[moving];[moving][2:v]overlay=x=250:y=0[shot1];[shot1][3:v]concat=n=2:v=1:a=0[v]",
      '-map',
      '[v]',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      video,
    ])

    const project: Project = {
      id: 'synth-track',
      version: 1,
      name: 'Occlusion',
      duration: 4e6,
      width: 640,
      height: 360,
      cues: [],
      clips: [baseClip],
    }
    const result = await trackObject(video, project, baseClip, {
      x: 36 / 640,
      y: 144 / 360,
      w: 72 / 640,
      h: 72 / 360,
    })

    // 1. Tracked left-to-center before entering the central pillar.
    const early = result.samples.filter((s) => s.at <= 800000 && s.state === 'tracked')
    assert.ok(early.length >= 4, `expected early tracked frames, got ${early.length}`)
    assert.ok(
      early.at(-1)!.bounds!.x > early[0].bounds!.x + 0.1,
      'expected target bounds to move right before obstruction',
    )

    // 2. Detected occlusion behind the pillar and cleanly reacquired on the far right side.
    assert.ok(
      result.occlusions.some((o) => o.recovered),
      `expected recovered occlusion interval, got ${JSON.stringify(result.occlusions)}`,
    )
    const afterPillar = result.samples.filter(
      (s) => s.at >= 2000000 && s.at < 2600000 && s.state === 'tracked',
    )
    assert.ok(afterPillar.length >= 2, 'expected reacquisition after exiting obstruction')
    assert.ok(afterPillar[0].bounds!.x > 0.55, 'expected reacquired bounds on right side of pillar')

    // 3. Stopped tracking at the camera cut around 2.8s and preserved post-cut manual shot.
    assert.ok(
      result.stoppedAtCut !== null && Math.abs(result.stoppedAtCut - 2800000) <= 250000,
      `expected cut stop near 2.8s, got ${result.stoppedAtCut}`,
    )
    const postCut = result.samples.filter((s) => s.at >= 3000000)
    assert.ok(postCut.length >= 3 && postCut.every((s) => s.state === 'cut' && s.bounds === null))
    assert.ok(result.framing.shots.some((s) => s.at === 3200000 && s.x === 80))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
