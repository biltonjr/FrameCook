import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { Analysis } from '../src/analysis.ts'
import type { Edit, Project } from '../src/model.ts'
import { analyzeSpeakers } from '../src/server/speakers.ts'
import { attributeSpeakers, type AudioFrame } from '../src/speakers.ts'

const baseClip: Edit = {
  title: 'Dialogue',
  start: 0,
  end: 6e6,
  x: 50,
  style: 'off',
  position: 20,
  hook: '',
}

test('attributeSpeakers fuses audio turns with vision and flags silent nods, off-camera speech and overlap', () => {
  // 0..1s: silent (vision mistakenly claims left speaker talking -> visual_without_audio!)
  // 1..2s: left-panned speaker_a while vision agrees left -> audio_vision_agreement
  // 2..3s: right-panned speaker_b while vision says missing -> off_camera_speech
  // 3..4s: both channels hot -> overlapping_speech
  const mk = (
    at: number,
    rmsDb: number,
    leftDb: number,
    rightDb: number,
    panBalance: number,
  ): AudioFrame => ({
    at,
    rmsDb,
    leftDb,
    rightDb,
    panBalance,
    pitchHz: rmsDb > -35 ? 160 : null,
    harmonicity: rmsDb > -35 ? 0.8 : 0.1,
    centroidHz: 600,
    spectralEntropy: 0.4,
  })
  const frames: AudioFrame[] = [
    ...Array.from({ length: 5 }, (_, i) => mk(i * 200000, -58, -58, -58, 0)),
    ...Array.from({ length: 5 }, (_, i) => mk(1e6 + i * 200000, -18, -14, -48, -0.82)),
    ...Array.from({ length: 5 }, (_, i) => mk(2e6 + i * 200000, -18, -48, -14, 0.82)),
    ...Array.from({ length: 5 }, (_, i) => mk(3e6 + i * 200000, -14, -14, -14, 0.02)),
  ]
  const fakeVision = {
    views: [
      { at: 0, x: 20, reason: 'single' as const },
      { at: 2e6, x: 50, reason: 'missing' as const },
      { at: 3e6, x: 50, reason: 'group' as const },
    ],
    framing: { x: 20, shots: [] },
    zoom: 100,
    pauses: [],
    trim: null,
    recommendedLayout: 'split' as const,
    speakerShots: [
      { at: 0, x: 20, layout: 'fill' as const, speaker: 'left' as const },
      { at: 1e6, x: 20, layout: 'fill' as const, speaker: 'left' as const },
      { at: 3e6, x: 20, layout: 'split' as const, splitX: 80, speaker: 'both' as const },
    ],
    activityCues: [],
    reviewChecks: ['embedded_text' as const],
  } satisfies Analysis

  const report = attributeSpeakers(frames, { start: 0, end: 4e6 }, fakeVision)
  assert.equal(report.method, 'stereo_pan')
  assert.equal(report.speakerCountEstimate, 2)
  assert.equal(report.turns.length, 3)
  assert.equal(report.turns[0].speaker, 'speaker_a')
  assert.equal(report.turns[0].reason, 'audio_vision_agreement')
  assert.equal(report.turns[0].visualHint, 'left')
  assert.equal(report.turns[1].speaker, 'speaker_b')
  assert.equal(report.turns[1].reason, 'off_camera_speech')
  assert.equal(report.turns[1].uncertain, true)
  assert.equal(report.turns[2].speaker, 'overlap')
  assert.equal(report.overlaps.length, 1)
  assert.ok(report.disagreements.some((d) => d.reason === 'off_camera_speech'))
  assert.ok(report.disagreements.some((d) => d.reason === 'overlapping_speech'))

  // Also catch silent nod: speakerShot left during 0..1s silence with zero audio turn.
  const silentNod = attributeSpeakers(
    frames.slice(0, 5),
    { start: 0, end: 1e6 },
    { ...fakeVision, speakerShots: [{ at: 0, x: 20, layout: 'fill', speaker: 'left' }] },
  )
  assert.equal(silentNod.method, 'silent')
})

test('analyzeSpeakers separates mono pitch clusters, stereo channels and overlapping speech on real FFmpeg media', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-spk-'))
  try {
    // 1. Mono two-voice clip + overlapping speech in 4..6s.
    const monoVideo = join(dir, 'mono.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=160x90:r=15:d=6',
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='0.22*sin(2*PI*125*t)+0.08*sin(2*PI*250*t)+0.04*sin(2*PI*375*t)':s=16000:d=2",
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='0.22*sin(2*PI*265*t)+0.08*sin(2*PI*530*t)+0.04*sin(2*PI*795*t)':s=16000:d=2",
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='0.22*sin(2*PI*125*t)+0.08*sin(2*PI*250*t)+0.22*sin(2*PI*265*t)+0.09*sin(2*PI*530*t)+0.07*sin(2*PI*900*t)':s=16000:d=2",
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
      monoVideo,
    ])
    const project: Project = {
      id: 'spk-mono',
      version: 1,
      name: 'Mono',
      duration: 6e6,
      width: 160,
      height: 90,
      cues: [],
      clips: [baseClip],
    }
    const monoReport = await analyzeSpeakers(monoVideo, project, baseClip)
    assert.equal(monoReport.method, 'acoustic_cluster')
    assert.equal(monoReport.speakerCountEstimate, 2)
    const firstHalf = monoReport.turns.find((t) => t.start < 1500000 && t.speaker !== 'overlap')
    const secondHalf = monoReport.turns.find(
      (t) => t.start >= 1800000 && t.start < 3800000 && t.speaker !== 'overlap',
    )
    assert.ok(
      firstHalf && secondHalf,
      `expected two turns, got ${JSON.stringify(monoReport.turns)}`,
    )
    assert.notEqual(firstHalf.speaker, secondHalf.speaker)
    assert.ok(
      monoReport.overlaps.some((o) => o.start >= 3800000),
      `expected overlap in 4..6s, got ${JSON.stringify(monoReport)}`,
    )

    // 2. Stereo dual-mic clip: Left 0..1.5s, Right 1.5..3.0s, Both 3.0..4.5s.
    const stereoVideo = join(dir, 'stereo.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=160x90:r=15:d=4.5',
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='if(lt(t,1.5),0.25*sin(2*PI*160*t),if(lt(t,3.0),0,0.25*sin(2*PI*160*t)))|if(lt(t,1.5),0,if(lt(t,3.0),0.25*sin(2*PI*220*t),0.25*sin(2*PI*220*t)))':s=16000:d=4.5",
      '-map',
      '0:v',
      '-map',
      '1:a',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      stereoVideo,
    ])
    const stereoClip: Edit = { ...baseClip, end: 4500000 }
    const stereoReport = await analyzeSpeakers(
      stereoVideo,
      { ...project, duration: 4500000, clips: [stereoClip] },
      stereoClip,
    )
    assert.equal(stereoReport.method, 'stereo_pan')
    assert.equal(stereoReport.turns[0].speaker, 'speaker_a')
    assert.equal(stereoReport.turns[1].speaker, 'speaker_b')
    assert.equal(stereoReport.turns[2].speaker, 'overlap')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
