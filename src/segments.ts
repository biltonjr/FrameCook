import { within, type Cue } from './captions.ts'
import { trimInserts, type Cutaway } from './cutaways.ts'
import type { Edit } from './model.ts'

export interface Segment {
  start: number
  end: number
}
export interface PlacedSegment extends Segment {
  index: number
  outStart: number
  outEnd: number
}

export const maxSegments = 12
export const minSegment = 200000
export const minClipDuration = 500000

type Timed = Pick<Edit, 'start' | 'end' | 'segments'>

export function clipSegments(clip: Timed): PlacedSegment[] {
  const raw = clip.segments?.length ? clip.segments : [{ start: clip.start, end: clip.end }]
  let out = 0
  return raw.map((s, index) => {
    const outStart = out
    out += s.end - s.start
    return { index, start: s.start, end: s.end, outStart, outEnd: out }
  })
}

export function clipDuration(clip: Timed) {
  return clipSegments(clip).at(-1)?.outEnd ?? 0
}

// Disjoint source ranges allow teasers, trims and reorders without duplicating action.
export function validSegments(segments: Segment[], duration: number) {
  if (!segments.length || segments.length > maxSegments) return false
  let total = 0
  for (const s of segments) {
    if (
      !Number.isSafeInteger(s.start) ||
      !Number.isSafeInteger(s.end) ||
      s.start < 0 ||
      s.end > duration ||
      s.end - s.start < minSegment
    )
      return false
    total += s.end - s.start
  }
  if (total < minClipDuration) return false
  const sorted = [...segments].sort((a, b) => a.start - b.start)
  return sorted.every((s, i) => !i || s.start >= sorted[i - 1].end)
}

export function segmentAtSource(clip: Timed, sourceUs: number) {
  return clipSegments(clip).find((s) => sourceUs >= s.start && sourceUs < s.end)
}

export function inClip(clip: Timed, sourceUs: number) {
  return !!segmentAtSource(clip, sourceUs)
}

export function sourceToOutput(clip: Timed, sourceUs: number) {
  const segs = clipSegments(clip)
  const hit = segs.find((s) => sourceUs >= s.start && sourceUs < s.end)
  if (hit) return hit.outStart + (sourceUs - hit.start)
  const last = segs.at(-1)
  if (last && sourceUs === last.end) return last.outEnd
}

export function outputToSource(clip: Timed, outUs: number) {
  const segs = clipSegments(clip)
  const total = segs.at(-1)?.outEnd ?? 0
  if (!segs.length) return
  const clamped = Math.max(0, Math.min(outUs, total))
  const hit = segs.find((s) => clamped >= s.outStart && clamped < s.outEnd)
  if (hit) return { source: hit.start + (clamped - hit.outStart), segment: hit }
  const last = segs.at(-1)!
  return { source: last.end, segment: last }
}

export function clipBounds(segments: Segment[]) {
  return {
    start: Math.min(...segments.map((s) => s.start)),
    end: Math.max(...segments.map((s) => s.end)),
  }
}

export function segmentClip(clip: Edit, seg: Segment): Edit {
  return { ...clip, start: seg.start, end: seg.end, segments: undefined }
}

// Project source cues onto the ordered output clock, preserving word marks per segment.
export function clipCues(clip: Timed, track: Cue[]): Cue[] {
  const result: Cue[] = []
  for (const s of clipSegments(clip)) {
    for (const c of within(track, s.start, s.end)) {
      result.push({
        start: c.start + s.outStart,
        end: c.end + s.outStart,
        text: c.text,
        ...(c.wordStarts ? { wordStarts: c.wordStarts.map((t) => t + s.outStart) } : {}),
        ...(c.timingSource ? { timingSource: c.timingSource } : {}),
      })
    }
  }
  return result
}

export function clipInserts(clip: Pick<Edit, 'start' | 'end' | 'segments' | 'inserts'>): Cutaway[] {
  if (!clip.inserts?.length) return []
  const result: Cutaway[] = []
  for (const s of clipSegments(clip)) {
    for (const item of trimInserts(clip.inserts, s.start, s.end)) {
      result.push({ ...item, at: s.outStart + (item.at - s.start) })
    }
  }
  return result.sort((a, b) => a.at - b.at)
}

export function splitSegment(clip: Timed, at: number): Segment[] | undefined {
  const segs = clipSegments(clip)
  if (segs.length >= maxSegments) return
  const i = segs.findIndex((s) => at - s.start >= minSegment && s.end - at >= minSegment)
  if (i < 0) return
  const target = segs[i]
  const raw = segs.map(({ start, end }) => ({ start, end }))
  raw.splice(i, 1, { start: target.start, end: at }, { start: at, end: target.end })
  return raw
}

export function moveSegment(clip: Timed, index: number, delta: -1 | 1): Segment[] | undefined {
  const raw = clipSegments(clip).map(({ start, end }) => ({ start, end }))
  const target = index + delta
  if (index < 0 || index >= raw.length || target < 0 || target >= raw.length) return
  ;[raw[index], raw[target]] = [raw[target], raw[index]]
  return raw
}

export function removeSegment(clip: Timed, index: number, duration: number): Segment[] | undefined {
  const raw = clipSegments(clip).map(({ start, end }) => ({ start, end }))
  if (raw.length <= 1 || index < 0 || index >= raw.length) return
  raw.splice(index, 1)
  return validSegments(raw, duration) ? raw : undefined
}

export function addSegment(
  clip: Timed,
  start: number,
  end: number,
  duration: number,
  atIndex?: number,
): Segment[] | undefined {
  const raw = clipSegments(clip).map(({ start: a, end: b }) => ({ start: a, end: b }))
  const pos = atIndex === undefined ? raw.length : Math.max(0, Math.min(raw.length, atIndex))
  raw.splice(pos, 0, { start: Math.round(start), end: Math.round(end) })
  return validSegments(raw, duration) ? raw : undefined
}

export function updateSegment(
  clip: Timed,
  index: number,
  start: number,
  end: number,
  duration: number,
): Segment[] | undefined {
  const raw = clipSegments(clip).map(({ start: a, end: b }) => ({ start: a, end: b }))
  if (index < 0 || index >= raw.length) return
  raw[index] = { start: Math.round(start), end: Math.round(end) }
  return validSegments(raw, duration) ? raw : undefined
}
