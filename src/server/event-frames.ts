import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import type { Edit } from '../model.ts'
import type { review } from '../review.ts'
import { joinHalfUs, outputToSource } from '../segments.ts'
import { SECOND } from '../time.ts'

const run = promisify(execFile)
type Review = ReturnType<typeof review>
const frameLimit = 64

function targets({ duration, plan, captionCheck }: Review) {
  const times = new Map<number, string[]>()
  function add(t: number, reason: string) {
    if (t < 0 || t >= duration) return
    times.set(t, [...(times.get(t) ?? []), reason])
  }
  for (const t of [0, 500000, 1500000, 2500000]) add(t, 'opening')
  add(duration - 1, 'ending')
  for (const s of plan.segments.slice(1)) {
    const pad = joinHalfUs + 40000
    add(s.outStart - pad, 'before cut')
    add(s.outStart, 'cut')
    add(s.outStart + pad, 'after cut')
  }
  for (const w of captionCheck?.warnings ?? []) add(Math.floor((w.start + w.end) / 2), w.code)
  for (const w of plan.warnings) add(w.outputUs, w.code)
  for (const b of plan.beats) if (b.outputUs !== undefined && !b.disabled) add(b.outputUs, b.role)
  for (const e of plan.events) if (e.kind !== 'sound') add(e.outputUs, e.kind)
  for (const e of plan.events) if (e.kind === 'sound') add(e.outputUs, 'sound start')
  for (const e of plan.events)
    if (e.endUs > e.outputUs) {
      add(Math.floor((e.outputUs + e.endUs) / 2), e.kind + ' active')
      add(e.endUs, e.kind + ' end')
    }
  return times
}

// A long stretch of the source can contain several shots with no timeline events.
// Use spare slots only, splitting the longest displayed interval first.
export function coverageFrames(pts: number[], events: Iterable<number>) {
  const indices = [...events].sort((a, b) => a - b)
  const extra: number[] = []
  while (indices.length < frameLimit && extra.length < 12) {
    let gap = 3 * SECOND
    let split = 0
    for (let i = 1; i < indices.length; i++) {
      const a = indices[i - 1]
      const b = indices[i]
      if (b > a + 1 && pts[b] - pts[a] > gap) {
        gap = pts[b] - pts[a]
        split = i
      }
    }
    if (!split) break
    const start = indices[split - 1]
    const middle = pts[start] + gap / 2
    let frame = start + 1
    while (frame + 1 < indices[split] && pts[frame + 1] <= middle) frame++
    indices.splice(split, 0, frame)
    extra.push(frame)
  }
  return extra
}

// Read the same cached composite as Studio. Only two server URL shapes are valid.
export function previewPath(url: string) {
  const home = resolve(process.env.FRAMECOOK_HOME || '.framecook')
  const key = /^\/api\/previews\/([a-f0-9]{64})$/.exec(url)?.[1]
  const job = /^\/api\/jobs\/([a-f0-9-]{36})\/clip\.mp4$/.exec(url)?.[1]
  if (!job && !key) throw Error('INVALID_PREVIEW')
  return key
    ? join(home, 'cache', 'previews', key + '.mp4')
    : join(home, 'exports', job!, 'clip.mp4')
}

export async function eventFrames(url: string, clip: Edit, report: Review) {
  const home = resolve(process.env.FRAMECOOK_HOME || '.framecook')
  const file = previewPath(url)
  const input = [
    '-v',
    'error',
    '-protocol_whitelist',
    'file',
    '-format_whitelist',
    'mov',
    '-i',
    file,
  ]
  // One timestamp per MP4 video packet, sorted into presentation order for B-frames.
  const { stdout } = await run(
    'ffprobe',
    [...input, '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0'],
    { timeout: 30000, maxBuffer: 16 * 1024 ** 2 },
  )
  const pts = stdout
    .trim()
    .split(/\s+/)
    .map((t) => Math.round(parseFloat(t) * SECOND))
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  if (!pts.length) throw Error('INVALID_PREVIEW')
  const selected = new Map<number, string[]>()
  let omitted = 0
  for (const [t, reasons] of targets(report)) {
    const frame = Math.max(
      0,
      pts.findLastIndex((at) => at <= t),
    )
    if (!selected.has(frame) && selected.size >= frameLimit) {
      omitted++
      continue
    }
    selected.set(frame, [...(selected.get(frame) ?? []), ...reasons])
  }
  for (const frame of coverageFrames(pts, selected.keys())) selected.set(frame, ['coverage'])
  const indices = [...selected.keys()].sort((a, b) => a - b)
  const info = await stat(file)
  const hash = createHash('sha256')
    .update(JSON.stringify([url, info.mtimeMs, indices]))
    .digest('hex')
  const dir = join(home, 'cache', 'frames', hash)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const frames = indices.map((n, i) => ({
    outputUs: pts[n],
    sourceUs: outputToSource(clip, pts[n])!.source,
    reasons: selected.get(n)!,
    file: join(dir, 'event-' + (i + 1) + '.jpg'),
  }))
  if (frames.some((f) => !existsSync(f.file))) {
    const select = indices.map((n) => 'eq(n,' + n + ')').join('+')
    await run(
      'ffmpeg',
      [
        '-nostdin',
        '-y',
        '-threads',
        '2',
        ...input,
        '-an',
        '-vf',
        "select='" + select + "',scale=432:-2",
        '-fps_mode',
        'vfr',
        '-q:v',
        '3',
        join(dir, 'event-%d.jpg'),
      ],
      { timeout: 180000 },
    )
    if (frames.some((f) => !existsSync(f.file))) throw Error('MISSING_FRAME')
  }
  return { frames, omitted }
}
