import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { platforms, safeZone, type Platform } from '../layout.ts'
import type { Edit, Job, Project } from '../model.ts'
import { clipDuration, clipSegments, minClipDuration, outputToSource } from '../segments.ts'
import { clock, SECOND } from '../time.ts'

const run = promisify(execFile)
const restrict = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm']

export interface FrameSample {
  index: number
  outputUs: number
  sourceUs: number
  clock: string
  file: string
}

// Compute evenly spaced clip output timestamps, keeping both edges slightly inside the cut.
export function sampleTimestamps(duration: number, count: number) {
  const n = Math.max(2, Math.min(12, Math.round(count)))
  const inset = Math.min(150000, Math.floor(duration * 0.05))
  const first = inset
  const last = Math.max(first, duration - inset)
  return Array.from({ length: n }, (_, i) =>
    Math.round(first + ((last - first) * i) / Math.max(1, n - 1)),
  )
}

type SamplingOptions = { count?: number; home?: string }

// Inspect a source passage before a clip exists. Keep transcript references absolute.
export async function sampleScene(
  project: Project,
  start: number,
  end: number,
  options?: SamplingOptions,
) {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end > project.duration ||
    end - start < minClipDuration
  )
    throw Error('INVALID_RANGE')
  const samples = await sampleFrames(project, { start, end }, options)
  const first = project.cues.findIndex((c) => c.end > start && c.start < end)
  const last = project.cues.findLastIndex((c) => c.end > start && c.start < end)
  const before = project.cues.findLastIndex((c) => c.end <= start)
  const after = project.cues.findIndex((c) => c.start >= end)
  const neighbor = (i: number) => (i < 0 ? null : { index: i, text: project.cues[i].text })
  return {
    ...samples,
    start,
    end,
    first: first < 0 ? null : first,
    last: last < 0 ? null : last,
    before: neighbor(before),
    after: neighbor(after),
  }
}

export async function sampleClipFrames(project: Project, index: number, options?: SamplingOptions) {
  const clip = project.clips[index]
  if (!clip) throw Error('INVALID_CLIP')
  return { index, ...(await sampleFrames(project, clip, options)) }
}

// Extract samples and a contact sheet from a private server-owned source.
async function sampleFrames(
  project: Project,
  clip: Pick<Edit, 'start' | 'end' | 'segments'>,
  options?: SamplingOptions,
) {
  if (options?.count !== undefined && !Number.isSafeInteger(options.count))
    throw Error('INVALID_COUNT')
  const home = resolve(options?.home || process.env.FRAMECOOK_HOME || '.framecook')
  const source = join(home, project.id + '.video')
  if (!existsSync(source)) throw Error('MISSING_SOURCE')
  const count = Math.max(2, Math.min(12, Math.round(options?.count ?? 6)))
  const duration = clipDuration(clip)
  const segs = clipSegments(clip)
  const srcStat = await stat(source)
  const key = createHash('sha256')
    .update(
      JSON.stringify([
        project.id,
        srcStat.ino,
        srcStat.size,
        srcStat.mtimeMs,
        segs.map((s) => [s.start, s.end, s.speed ?? 1]),
        count,
      ]),
    )
    .digest('hex')
    .slice(0, 20)
  const dir = join(home, 'cache', 'frames', key)
  await mkdir(dir, { recursive: true, mode: 0o700 })

  const outTimes = sampleTimestamps(duration, count)
  const frames: FrameSample[] = []
  for (const [i, outputUs] of outTimes.entries()) {
    const sourceUs = outputToSource(clip, outputUs)?.source ?? segs[0].start
    const file = join(dir, 'frame-' + String(i + 1).padStart(2, '0') + '.jpg')
    if (!existsSync(file)) {
      // A seek inside the last displayed frame can land past the final presentation timestamp.
      const seek = Math.min(sourceUs, Math.max(0, project.duration - SECOND))
      const tail =
        seek < sourceUs
          ? `tpad=stop_mode=clone:stop_duration=1,trim=start=${(sourceUs - seek) / SECOND},`
          : ''
      await run(
        'ffmpeg',
        [
          '-nostdin',
          '-v',
          'error',
          '-y',
          '-threads',
          '2',
          ...restrict,
          '-ss',
          String(seek / SECOND),
          '-i',
          source,
          '-frames:v',
          '1',
          '-vf',
          tail + 'scale=480:-2',
          '-q:v',
          '4',
          file,
        ],
        { timeout: 30000 },
      )
    }
    frames.push({ index: i, outputUs, sourceUs, clock: clock(outputUs, true), file })
  }

  const sheet = join(dir, 'sheet.jpg')
  if (!existsSync(sheet)) {
    const cols = count <= 4 ? count : Math.ceil(count / 2)
    const rows = Math.ceil(count / cols)
    const inputs = frames.flatMap((f) => ['-i', f.file])
    const concat = frames.map((_, i) => `[${i}:v]`).join('')
    await run(
      'ffmpeg',
      [
        '-nostdin',
        '-v',
        'error',
        '-y',
        '-threads',
        '2',
        ...inputs,
        '-filter_complex',
        `${concat}concat=n=${frames.length}:v=1:a=0,tile=${cols}x${rows}:padding=6:margin=6:color=0x15171c[out]`,
        '-map',
        '[out]',
        '-frames:v',
        '1',
        '-q:v',
        '4',
        sheet,
      ],
      { timeout: 30000 },
    )
  }

  return {
    project: project.id,
    version: project.version,
    duration,
    timebase: 'microseconds' as const,
    sheet,
    frames,
  }
}

// Render an 8-frame contact sheet of a completed export overlaid with platform safe-area guides.
export async function safeReviewSheet(
  job: Job,
  platform: Platform = 'tiktok',
  home = process.env.FRAMECOOK_HOME || '.framecook',
) {
  if (job.status !== 'done' || !/^[-a-f0-9]{36}$/.test(job.id)) throw Error('JOB_NOT_READY')
  if (!platforms.includes(platform)) throw Error('INVALID_PLATFORM')
  const cwd = resolve(home, 'exports', job.id)
  const { stdout } = await run(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,nb_frames,width,height',
      '-of',
      'json',
      'clip.mp4',
    ],
    { cwd, timeout: 15000 },
  )
  type Stream = { codec_type: string; nb_frames: string; width: number; height: number }
  const video = (JSON.parse(stdout).streams as Stream[]).find((v) => v.codec_type === 'video')
  const totalFrames = Number(video?.nb_frames)
  if (!video || !Number.isSafeInteger(totalFrames) || totalFrames < 1) throw Error('INVALID_VIDEO')

  const sample = [
    ...new Set(Array.from({ length: 8 }, (_, i) => Math.round(((totalFrames - 1) * i) / 7))),
  ]
  const selectExpr = sample.map((n) => 'eq(n\\,' + n + ')').join('+')
  const zone = safeZone(platform)
  const topPx = Math.round((480 * zone.top) / 100)
  const botPx = Math.round((480 * zone.bottom) / 100)
  const rightPx = Math.round((270 * zone.right) / 100)
  const midH = Math.max(2, 480 - topPx - botPx)
  const boxes = [
    `drawbox=x=0:y=0:w=270:h=${topPx}:color=red@0.28:t=fill`,
    `drawbox=x=0:y=${topPx}:w=270:h=2:color=yellow@0.85:t=fill`,
    `drawbox=x=0:y=${480 - botPx}:w=270:h=${botPx}:color=red@0.28:t=fill`,
    `drawbox=x=0:y=${480 - botPx}:w=270:h=2:color=yellow@0.85:t=fill`,
    `drawbox=x=${270 - rightPx}:y=${topPx}:w=${rightPx}:h=${midH}:color=orange@0.24:t=fill`,
  ].join(',')

  const file = 'safe-' + platform + '.jpg'
  await run(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-threads',
      '2',
      '-filter_threads',
      '2',
      '-i',
      'clip.mp4',
      '-map',
      '0:v:0',
      '-vf',
      `select=${selectExpr},scale=270:480,${boxes},tile=4x2:padding=4:margin=4:color=0x15171c`,
      '-frames:v',
      '1',
      '-q:v',
      '4',
      file,
    ],
    { cwd, timeout: 60000 },
  )

  return {
    job: job.id,
    version: job.version,
    index: job.index,
    platform,
    zone,
    sampledFrames: sample,
    sheet: resolve(cwd, file),
  }
}
