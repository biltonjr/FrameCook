import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { wordHits } from '../src/emphasis.ts'
import type { Edit } from '../src/model.ts'
import {
  clipCues,
  clipDuration,
  clipSegments,
  hasSpeedChanges,
  outputToSource,
  renderSpans,
  setSegmentSpeed,
  sourceToOutput,
  splitSegment,
  validSegments,
  tightenPauses,
  promoteRange,
  sourceEndToOutput,
} from '../src/segments.ts'
import { probe, render } from '../src/server/media.ts'

const baseClip = (): Edit => ({
  title: 'Speed test',
  start: 0,
  end: 6_000_000,
  segments: [
    { start: 3_000_000, end: 6_000_000, speed: 1.5 }, // 3s -> 2s output (0..2s)
    { start: 0, end: 2_000_000, speed: 0.5 }, // 2s -> 4s output (2..6s)
  ],
  x: 50,
  style: 'karaoke',
  position: 22,
  hook: '',
})

test('segment speed scales output duration, bidirectional mapping, cues, word hits and validation', () => {
  const clip = baseClip()
  assert.equal(hasSpeedChanges(clip), true)
  const segs = clipSegments(clip)
  assert.equal(segs.length, 2)
  assert.equal(segs[0].outStart, 0)
  assert.equal(segs[0].outEnd, 2_000_000)
  assert.equal(segs[1].outStart, 2_000_000)
  assert.equal(segs[1].outEnd, 6_000_000)
  assert.equal(clipDuration(clip), 6_000_000)

  // Source <-> output mapping across reorder + speed changes
  assert.equal(sourceToOutput(clip, 4_500_000), 1_000_000)
  assert.equal(sourceToOutput(clip, 1_000_000), 4_000_000)
  assert.equal(outputToSource(clip, 1_000_000)?.source, 4_500_000)
  assert.equal(outputToSource(clip, 4_000_000)?.source, 1_000_000)

  // Timed word cues scale cleanly with speed and preserve monotonicity
  const cues = [
    {
      start: 500_000,
      end: 1_500_000,
      text: 'slow motion',
      wordStarts: [500_000, 1_000_000],
      timingSource: 'vtt' as const,
    },
    {
      start: 3_600_000,
      end: 5_100_000,
      text: 'fast intro',
      wordStarts: [3_600_000, 4_350_000],
      timingSource: 'vtt' as const,
    },
  ]
  const outCues = clipCues(clip, cues)
  assert.equal(outCues.length, 2)
  // First in output is "fast intro" (source 3.6..5.1s at 1.5x -> output 0.4..1.4s)
  assert.equal(outCues[0].text, 'fast intro')
  assert.equal(outCues[0].start, 400_000)
  assert.equal(outCues[0].end, 1_400_000)
  assert.deepEqual(outCues[0].wordStarts, [400_000, 900_000])
  // Second in output is "slow motion" (source 0.5..1.5s at 0.5x -> output 3.0..5.0s)
  assert.equal(outCues[1].text, 'slow motion')
  assert.equal(outCues[1].start, 3_000_000)
  assert.equal(outCues[1].end, 5_000_000)
  assert.deepEqual(outCues[1].wordStarts, [3_000_000, 4_000_000])

  const hits = wordHits(clip, cues)
  assert.equal(hits.find((h) => h.key === 'intro')?.outAt, 900_000)
  assert.equal(hits.find((h) => h.key === 'motion')?.outAt, 4_000_000)

  // renderSpans never merges adjacent source ranges with differing speeds
  const adjacent: Edit = {
    ...clip,
    segments: [
      { start: 0, end: 2_000_000, speed: 1.5 },
      { start: 2_000_000, end: 4_000_000, speed: 0.75 },
    ],
  }
  const spans = renderSpans(adjacent)
  assert.equal(spans.length, 2)
  assert.equal(spans[0].speed, 1.5)
  assert.equal(spans[1].speed, 0.75)

  // Validation rejects out-of-range speed and sub-minimum output duration
  assert.equal(validSegments([{ start: 0, end: 2_000_000, speed: 2.5 }], 6_000_000), false)
  assert.equal(validSegments([{ start: 0, end: 2_000_000, speed: 0.25 }], 6_000_000), false)
  assert.equal(validSegments([{ start: 0, end: 300_000, speed: 2 }], 6_000_000), false)
  assert.equal(validSegments(clip.segments!, 6_000_000), true)

  // Splitting preserves speed and setting speed works on single-cut clips
  const split = splitSegment(clip, 4_500_000)
  assert.equal(split?.length, 3)
  assert.equal(split?.[0].speed, 1.5)
  assert.equal(split?.[1].speed, 1.5)

  const single: Edit = { ...clip, segments: undefined }
  assert.equal(hasSpeedChanges(single), false)
  const sped = setSegmentSpeed(single, 0, 1.25, 6_000_000)
  assert.equal(sped?.length, 1)
  assert.equal(sped?.[0].speed, 1.25)
  const backToOne = setSegmentSpeed({ ...single, segments: sped }, 0, 1, 6_000_000)
  assert.equal(backToOne?.[0].speed, undefined)
})

function sampleRgb(file: string, atSec: number): [number, number, number] {
  const raw = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-ss',
      String(atSec),
      '-i',
      file,
      '-frames:v',
      '1',
      '-vf',
      'scale=1:1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ],
    { encoding: 'buffer' },
  )
  return [raw[0], raw[1], raw[2]]
}

test('render exports reordered speed-changed segments with synced audio and scaled subtitles', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-speed-'))
  try {
    const src = join(dir, 'src.mp4')
    const home = join(dir, 'home')
    const outDir = join(dir, 'out')
    // 0..3s red + 440Hz tone, 3..6s blue + 880Hz tone
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'color=c=0xd92626:s=640x360:r=30:d=3',
      '-f',
      'lavfi',
      '-i',
      'sine=f=440:r=48000:d=3',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x1e5ce6:s=640x360:r=30:d=3',
      '-f',
      'lavfi',
      '-i',
      'sine=f=880:r=48000:d=3',
      '-filter_complex',
      '[0:v][1:a][2:v][3:a]concat=n=2:v=1:a=1[v][a]',
      '-map',
      '[v]',
      '-map',
      '[a]',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      src,
    ])

    const clip = baseClip()
    const cues = [
      {
        start: 500_000,
        end: 1_500_000,
        text: 'slow red',
        wordStarts: [500_000, 1_000_000],
      },
      {
        start: 3_600_000,
        end: 5_100_000,
        text: 'fast blue',
        wordStarts: [3_600_000, 4_350_000],
      },
    ]

    await render(src, outDir, clip, cues, () => {}, home)
    const mp4 = join(outDir, 'clip.mp4')
    const info = await probe(mp4)
    assert.ok(Math.abs(info.duration - 6_000_000) <= 180_000, `duration ${info.duration}`)
    assert.equal(info.audio, 'aac')
    assert.ok((info.syncDeltaMs ?? 0) <= 120, `syncDeltaMs ${info.syncDeltaMs}`)

    // 1.0s output should be from segment 0 (blue, source 3..6s @ 1.5x -> 0..2s output)
    const [r1, , b1] = sampleRgb(mp4, 1.0)
    assert.ok(b1 > r1 + 60, `expected blue at 1.0s, got r=${r1} b=${b1}`)

    // 4.0s output should be from segment 1 (red, source 0..2s @ 0.5x -> 2..6s output)
    const [r2, , b2] = sampleRgb(mp4, 4.0)
    assert.ok(r2 > b2 + 60, `expected red at 4.0s, got r=${r2} b=${b2}`)

    // Subtitles sidecar must have scaled output timestamps
    const srtText = readFileSync(join(outDir, 'clip.srt'), 'utf8')
    assert.match(srtText, /00:00:00,400 --> 00:00:01,400\nfast blue/)
    assert.match(srtText, /00:00:03,000 --> 00:00:05,000\nslow red/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('precise rates, outgoing effects and playback durations survive cuts and teasers', () => {
  const fast = {
    ...baseClip(),
    end: 10e6,
    segments: [{ start: 0, end: 10e6, speed: 2, joinSound: 'tap' as const }],
  }
  const proposal = tightenPauses(fast, [], [{ start: 3e6, end: 4e6 }])
  assert.equal(proposal.originalDuration, 5e6)
  assert.equal(proposal.tightenedDuration, 4640000)
  assert.equal(proposal.savedUs, 360000)
  assert.deepEqual(
    proposal.segments.map((s) => [s.speed, s.joinSound]),
    [
      [2, undefined],
      [2, 'tap'],
    ],
  )
  const moved = { ...fast, segments: promoteRange(fast, { start: 4e6, end: 5e6 }) }
  assert.equal(clipDuration(moved), 5e6)
  assert.equal(sourceEndToOutput(moved, 5e6), 500000)
  assert.equal(sourceToOutput(moved, 5e6), 2500000)
  const precise = { ...fast, end: 60e6, segments: [{ start: 0, end: 60e6, speed: 1.234 }] }
  assert.equal(renderSpans(precise).at(-1)?.outEnd, clipDuration(precise))
  assert.equal(clipSegments(precise)[0].speed, 1.234)
})
