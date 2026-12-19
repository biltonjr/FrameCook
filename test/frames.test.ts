import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  safeReviewSheet,
  sampleClipFrames,
  sampleScene,
  sampleTimestamps,
} from '../src/server/frames.ts'
import { coverageFrames } from '../src/server/event-frames.ts'

test('preview coverage splits sparse intervals by presentation time using only spare slots', () => {
  const pts = Array.from({ length: 601 }, (_, i) => i * 1e6)
  assert.deepEqual(coverageFrames(pts, [12, 0, 2]), [7, 4, 9])
  assert.deepEqual(coverageFrames([0, 1e6, 2e6, 3e6, 6e6], [0, 4]), [3])
  assert.deepEqual(coverageFrames([0, 5e6], [0, 1]), [])
  assert.equal(coverageFrames(pts, [0, 600]).length, 12)
  const dense = Array.from({ length: 62 }, (_, i) => i)
  assert.deepEqual(coverageFrames(pts, [...dense, 600]), [330])
  assert.deepEqual(coverageFrames(pts, [...dense, 62, 600]), [])
})

test('sampleTimestamps stays bounded inside clip edges and respects count clamp', () => {
  const times = sampleTimestamps(4_000_000, 6)
  assert.equal(times.length, 6)
  assert.equal(times[0], 150000)
  assert.equal(times.at(-1), 3_850_000)
  assert.equal(sampleTimestamps(1_000_000, 1).length, 2)
  assert.equal(sampleTimestamps(10_000_000, 50).length, 12)
})

test('extracts ordered keyframes and contact sheet for multi-segment clips and safe-area sheets for exports', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'fc-frames-'))
  const home = join(temp, '.framecook')
  await mkdir(home, { recursive: true })
  try {
    const projectId = '11111111-1111-4111-8111-111111111111'
    const source = join(home, projectId + '.video')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=15:duration=4',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-f',
      'mp4',
      source,
    ])
    const project = {
      id: projectId,
      version: 2,
      name: 'Sample',
      duration: 4_000_000,
      width: 640,
      height: 360,
      cues: [],
      clips: [
        {
          title: 'Reordered',
          start: 0,
          end: 4_000_000,
          segments: [
            { start: 3_000_000, end: 4_000_000 },
            { start: 0, end: 1_500_000 },
          ],
          x: 50,
          style: 'off' as const,
          position: 20,
          hook: '',
        },
      ],
    }
    const uncut = {
      ...project,
      clips: [],
      cues: [
        { start: 0, end: 1e6, text: 'Before' },
        { start: 1e6, end: 1.5e6, text: 'Wait' },
        { start: 3e6, end: 4e6, text: 'After' },
      ],
    }
    const scene = await sampleScene(uncut, 1e6, 3e6, { count: 3, home })
    assert.deepEqual([scene.first, scene.last], [1, 1])
    assert.deepEqual(scene.before, { index: 0, text: 'Before' })
    assert.deepEqual(scene.after, { index: 2, text: 'After' })
    assert.deepEqual(
      scene.frames.map((f) => f.sourceUs),
      [1100000, 2000000, 2900000],
    )
    const gap = await sampleScene(uncut, 1.5e6, 3e6, { count: 2, home })
    assert.deepEqual([gap.first, gap.last, gap.before?.index, gap.after?.index], [null, null, 1, 2])
    assert.notEqual(gap.sheet, scene.sheet)
    const tail = await sampleScene(uncut, 3500000, 4000000, { count: 2, home })
    assert.equal(tail.frames.at(-1)?.sourceUs, 3975000)
    assert.ok((await stat(tail.sheet)).size > 0)
    for (const [start, end] of [
      [-1, 1e6],
      [2e6, 1e6],
      [1, 2],
      [0, 5e6],
      [NaN, 3e6],
    ])
      await assert.rejects(sampleScene(uncut, start, end, { home }), /INVALID_RANGE/)
    await assert.rejects(sampleScene(uncut, 0, 1e6, { count: NaN, home }), /INVALID_COUNT/)

    const result = await sampleClipFrames(project, 0, { count: 4, home })
    assert.equal(result.frames.length, 4)
    // First output sample falls in the first segment (source 3s..4s); last falls in second segment (0..1.5s).
    assert(result.frames[0].sourceUs >= 3_000_000)
    assert(result.frames[3].sourceUs <= 1_500_000)
    for (const f of result.frames) {
      const info = await stat(f.file)
      assert(info.size > 500)
    }
    const sheetInfo = await stat(result.sheet)
    assert(sheetInfo.size > 1000)

    const faster = {
      ...project,
      clips: [
        {
          ...project.clips[0],
          segments: [
            { start: 3000000, end: 4000000, speed: 2 },
            { start: 0, end: 1500000 },
          ],
        },
      ],
    }
    const retimed = await sampleClipFrames(faster, 0, { count: 4, home })
    assert.notEqual(retimed.sheet, result.sheet)
    assert.notEqual(retimed.frames[1].sourceUs, result.frames[1].sourceUs)

    const jobId = '22222222-2222-4222-8222-222222222222'
    const exportDir = join(home, 'exports', jobId)
    await mkdir(exportDir, { recursive: true })
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=1080x1920:rate=10:duration=2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      join(exportDir, 'clip.mp4'),
    ])
    const job = {
      id: jobId,
      project: projectId,
      version: 2,
      index: 0,
      label: 'Reordered',
      status: 'done' as const,
      progress: 100,
    }
    const safe = await safeReviewSheet(job, 'tiktok', home)
    assert.equal(safe.platform, 'tiktok')
    assert.equal(safe.zone.top, 13)
    assert.equal(safe.sampledFrames.length, 8)
    assert((await stat(safe.sheet)).size > 2000)
    await assert.rejects(
      safeReviewSheet({ ...job, status: 'running' }, 'tiktok', home),
      /JOB_NOT_READY/,
    )
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})
