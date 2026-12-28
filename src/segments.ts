import { sfxKinds } from './sfx.ts'
import { within, type Cue } from './captions.ts'
import { trimInserts, type Cutaway } from './cutaways.ts'
import type { Layout } from './layout.ts'
import { layoutAt, splitRatioAt, splitXAt, type Edit } from './model.ts'

export const joinTransitions = ['none', 'flash', 'zoom', 'whip'] as const
export type JoinTransition = (typeof joinTransitions)[number]
export const joinSounds = ['off', ...sfxKinds] as const
export type JoinSound = (typeof joinSounds)[number]
export const minSpeed = 0.5
export const maxSpeed = 2
export const speedPresets = [0.5, 0.75, 1, 1.25, 1.5, 2] as const

export interface Segment {
  start: number
  end: number
  speed?: number
  joinTransition?: JoinTransition
  joinSound?: JoinSound
}
export interface PlacedSegment extends Segment {
  index: number
  outStart: number
  outEnd: number
}

export const maxSegments = 12
export const minSegment = 200000
export const minClipDuration = 500000
export const joinHalfUs = 110000

export function validSourceRange(start: number, end: number, duration: number) {
  return (
    Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start >= 0 &&
    end <= duration &&
    end - start >= minClipDuration
  )
}

type Timed = Pick<Edit, 'start' | 'end' | 'segments' | 'sourceAudio'>

export function segmentSpeed(s: Pick<Segment, 'speed'>): number {
  const v = s.speed
  return v !== undefined && Number.isFinite(v) && v >= minSpeed && v <= maxSpeed ? v : 1
}

function cleanSpeed(v: number | undefined): number | undefined {
  if (v === undefined || !Number.isFinite(v)) return undefined
  return v === 1 ? undefined : v
}

export function segmentOutputDuration(s: Pick<Segment, 'start' | 'end' | 'speed'>): number {
  return Math.max(1, Math.round((s.end - s.start) / segmentSpeed(s)))
}

export function hasSpeedChanges(clip: Timed): boolean {
  return !!clip.segments?.some((s) => segmentSpeed(s) !== 1)
}

function keepJoin(s: Segment): Segment {
  const speed = cleanSpeed(s.speed)
  return {
    start: s.start,
    end: s.end,
    ...(speed !== undefined ? { speed } : {}),
    ...(s.joinTransition && s.joinTransition !== 'none'
      ? { joinTransition: s.joinTransition }
      : {}),
    ...(s.joinSound && s.joinSound !== 'off' ? { joinSound: s.joinSound } : {}),
  }
}

export function clipSegments(clip: Timed): PlacedSegment[] {
  const raw = clip.segments?.length ? clip.segments : [{ start: clip.start, end: clip.end }]
  let out = 0
  return raw.map((s, index) => {
    const outStart = out
    out += segmentOutputDuration(s)
    return { index, ...keepJoin(s), outStart, outEnd: out }
  })
}

// Replace the sound, not the picture. An inserted line runs once at natural speed
// even across picture cuts. The next linked sample resumes at the picture clock.
export function audioSegments(clip: Timed): PlacedSegment[] {
  const picture = clipSegments(clip)
  if (!clip.sourceAudio?.length) return picture
  const spans: PlacedSegment[] = []
  let cursor = 0
  function linked(until: number) {
    for (const s of picture) {
      const outStart = Math.max(s.outStart, cursor)
      const outEnd = Math.min(s.outEnd, until)
      if (outEnd <= outStart) continue
      const speed = segmentSpeed(s)
      const source = (t: number) => s.start + Math.round((t - s.outStart) * speed)
      spans.push({
        index: spans.length,
        outStart,
        outEnd,
        start: source(outStart),
        end: outEnd === s.outEnd ? s.end : source(outEnd),
        ...(s.speed ? { speed } : {}),
      })
    }
  }
  for (const { at, start, end } of clip.sourceAudio) {
    linked(at)
    cursor = at + (end - start)
    spans.push({ index: spans.length, start, end, outStart: at, outEnd: cursor })
  }
  linked(picture.at(-1)!.outEnd)
  return spans
}

export interface SegmentJoin {
  index: number
  at: number
  transition: JoinTransition
  sound: JoinSound
}

export function segmentJoins(clip: Timed): SegmentJoin[] {
  const segs = clipSegments(clip)
  const joins: SegmentJoin[] = []
  for (let i = 0; i < segs.length - 1; i++) {
    const transition = segs[i].joinTransition ?? 'none'
    const sound = segs[i].joinSound ?? 'off'
    if (transition !== 'none' || sound !== 'off') {
      joins.push({ index: i, at: segs[i].outEnd, transition, sound })
    }
  }
  return joins
}

export function joinEffectAt(clip: Timed, outUs: number) {
  let flash = 0
  let scale = 1
  let shiftPct = 0
  for (const j of segmentJoins(clip)) {
    const dist = Math.abs(outUs - j.at)
    if (dist >= joinHalfUs) continue
    const p = 1 - dist / joinHalfUs
    if (j.transition === 'flash') {
      flash = Math.max(flash, 0.88 * p)
    } else if (j.transition === 'zoom') {
      scale = Math.max(scale, 1 + 0.18 * p * p)
    } else if (j.transition === 'whip') {
      scale = Math.max(scale, 1 + 0.24 * p)
      shiftPct += outUs < j.at ? -10 * p * p : 10 * p * p
    }
  }
  return { flash, scale, shiftPct }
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
    if (
      s.speed !== undefined &&
      (!Number.isFinite(s.speed) || s.speed < minSpeed || s.speed > maxSpeed)
    )
      return false
    const outDur = segmentOutputDuration(s)
    if (outDur < minSegment) return false
    total += outDur
  }
  if (total < minClipDuration) return false
  const sorted = [...segments].sort((a, b) => a.start - b.start)
  return sorted.every((s, i) => !i || s.start >= sorted[i - 1].end)
}

export function samePassage(a: Timed, b: Timed, overlap: number) {
  const retained = (clip: Timed) => clipSegments(clip).reduce((n, s) => n + s.end - s.start, 0)
  const shorter = Math.min(retained(a), retained(b))
  return shorter > 0 && overlap >= shorter * 0.5
}

export function overlapUs(a: Timed, b: Timed) {
  let total = 0
  let first = Infinity
  let last = -1
  for (const sa of clipSegments(a)) {
    for (const sb of clipSegments(b)) {
      const start = Math.max(sa.start, sb.start)
      const end = Math.min(sa.end, sb.end)
      if (end > start) {
        total += end - start
        first = Math.min(first, start)
        last = Math.max(last, end)
      }
    }
  }
  return { total, sharedSource: last > first ? { start: first, end: last } : null }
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
  if (hit) {
    const delta = Math.round((sourceUs - hit.start) / segmentSpeed(hit))
    return hit.outStart + Math.min(hit.outEnd - hit.outStart, delta)
  }
  const last = segs.at(-1)
  if (last && sourceUs === last.end) return last.outEnd
}

// Resolve an exclusive boundary in the segment that ends there, even after a reorder.
export function sourceEndToOutput(clip: Timed, end: number) {
  const seg = segmentAtSource(clip, end - 1)
  if (seg) return seg.outStart + Math.round((end - seg.start) / segmentSpeed(seg))
}

export function outputToSource(clip: Timed, outUs: number) {
  return sourceOnTrack(clipSegments(clip), outUs)
}

export function sourceOnTrack(segs: PlacedSegment[], outUs: number) {
  const total = segs.at(-1)?.outEnd ?? 0
  if (!segs.length) return
  const clamped = Math.max(0, Math.min(outUs, total))
  const hit = segs.find((s) => clamped >= s.outStart && clamped < s.outEnd)
  if (hit) {
    const src = hit.start + Math.round((clamped - hit.outStart) * segmentSpeed(hit))
    return { source: Math.min(hit.end, src), segment: hit }
  }
  const last = segs.at(-1)!
  return { source: last.end, segment: last }
}

export function clipBounds(segments: Segment[]) {
  return {
    start: Math.min(...segments.map((s) => s.start)),
    end: Math.max(...segments.map((s) => s.end)),
  }
}

export interface RenderSpan extends PlacedSegment {
  speed: number
  layout: Layout
  splitX: number
  splitRatio: number
}

// Split clip segments at any shot boundary that switches framing layout or split-screen subject.
export function renderSpans(clip: Edit): RenderSpan[] {
  const base = clipSegments(clip)
  const shots = (clip.shots ?? []).filter(
    (s) => s.layout !== undefined || s.splitX !== undefined || s.splitRatio !== undefined,
  )
  const raw: {
    start: number
    end: number
    speed: number
    outEnd: number
    layout: Layout
    splitX: number
    splitRatio: number
  }[] = []
  for (const seg of base) {
    const speed = segmentSpeed(seg)
    const cuts = [
      seg.start,
      ...shots.filter((s) => s.at > seg.start && s.at < seg.end).map((s) => s.at),
      seg.end,
    ]
    for (let i = 0; i < cuts.length - 1; i++) {
      const start = cuts[i],
        end = cuts[i + 1]
      const layout = layoutAt(clip, start)
      const splitX = splitXAt(clip, start)
      const splitRatio = splitRatioAt(clip, start)
      const outEnd = seg.outStart + Math.round((end - seg.start) / speed)
      const prev = raw.at(-1)
      if (
        prev &&
        prev.end === start &&
        prev.speed === speed &&
        prev.layout === layout &&
        (layout !== 'split' || (prev.splitX === splitX && prev.splitRatio === splitRatio))
      ) {
        prev.end = end
        prev.outEnd = outEnd
      } else {
        raw.push({ start, end, speed, outEnd, layout, splitX, splitRatio })
      }
    }
  }
  return raw.map((s, index) => ({ index, ...s, outStart: raw[index - 1]?.outEnd ?? 0 }))
}

export function segmentClip(
  clip: Edit,
  seg: Segment & { layout?: Layout; splitX?: number; splitRatio?: number },
): Edit {
  return {
    ...clip,
    start: seg.start,
    end: seg.end,
    segments: undefined,
    ...(seg.layout !== undefined ? { layout: seg.layout } : {}),
    ...(seg.splitX !== undefined ? { splitX: seg.splitX } : {}),
    ...(seg.splitRatio !== undefined ? { splitRatio: seg.splitRatio } : {}),
  }
}

// Project source cues onto the ordered output clock, preserving word marks per segment.
export function clipCues(clip: Timed, track: Cue[]): Cue[] {
  return audioSegments(clip).flatMap((s) => segmentCues(s, track))
}

export function segmentCues(s: Omit<PlacedSegment, 'index'>, track: Cue[]): Cue[] {
  const result: Cue[] = []

  const speed = segmentSpeed(s)
  const maxOut = s.outEnd
  for (const c of within(track, s.start, s.end)) {
    const start = Math.min(maxOut - 1, s.outStart + Math.round(c.start / speed))
    const end = Math.max(start + 1, Math.min(maxOut, s.outStart + Math.round(c.end / speed)))
    let wordStarts: number[] | undefined
    if (c.wordStarts) {
      let floor = start
      const lastAllowed = end - 1
      wordStarts = c.wordStarts.map((t, i) => {
        const remaining = c.wordStarts!.length - 1 - i
        const mapped = s.outStart + Math.round(t / speed)
        const clamped = Math.max(floor, Math.min(lastAllowed - remaining, mapped))
        floor = clamped + 1
        return clamped
      })
      if (wordStarts.some((t, i) => t < start || t >= end || (i > 0 && t <= wordStarts![i - 1]))) {
        wordStarts = undefined
      }
    }
    result.push({
      start,
      end,
      text: c.text,
      ...(wordStarts ? { wordStarts } : {}),
      ...(c.timingSource ? { timingSource: c.timingSource } : {}),
    })
  }
  return result
}

export function clipInserts(clip: Pick<Edit, 'start' | 'end' | 'segments' | 'inserts'>): Cutaway[] {
  if (!clip.inserts?.length) return []
  const result: Cutaway[] = []
  for (const s of clipSegments(clip)) {
    const speed = segmentSpeed(s)
    for (const item of trimInserts(clip.inserts, s.start, s.end)) {
      const at = s.outStart + Math.round((item.at - s.start) / speed)
      const duration = Math.min(item.duration, s.outEnd - at)
      if (duration < 100000) continue
      result.push({ ...item, at, duration })
    }
  }
  return result.sort((a, b) => a.at - b.at)
}

// Carry each retained range's rate and outgoing join. Newly introduced footage plays at 1×.
export function promoteRange(clip: Timed, range: Segment) {
  const segments = clipSegments(clip).map(keepJoin)
  const cuts = [
    range.start,
    ...segments.flatMap((s) => [s.start, s.end]).filter((t) => t > range.start && t < range.end),
    range.end,
  ]
  const edges = [...new Set(cuts)].sort((a, b) => a - b)
  const next: Segment[] = []
  for (let i = 1; i < edges.length; i++) {
    const start = edges[i - 1],
      end = edges[i]
    const original = segments.find((s) => s.start <= start && s.end >= end)
    next.push(
      keepJoin({ ...(original?.end === end ? original : { speed: original?.speed }), start, end }),
    )
  }
  for (const seg of segments) {
    if (seg.end <= range.start || seg.start >= range.end) next.push(seg)
    else {
      if (seg.start < range.start)
        next.push(keepJoin({ start: seg.start, end: range.start, speed: seg.speed }))
      if (seg.end > range.end) next.push({ ...seg, start: range.end })
    }
  }
  return next
}

export function splitSegment(clip: Timed, at: number): Segment[] | undefined {
  const segs = clipSegments(clip)
  if (segs.length >= maxSegments) return
  const i = segs.findIndex((s) => {
    const speed = segmentSpeed(s)
    return (
      at - s.start >= minSegment &&
      s.end - at >= minSegment &&
      Math.round((at - s.start) / speed) >= minSegment &&
      Math.round((s.end - at) / speed) >= minSegment
    )
  })
  if (i < 0) return
  const target = segs[i]
  const raw = segs.map(keepJoin)
  raw.splice(
    i,
    1,
    keepJoin({ start: target.start, end: at, speed: target.speed }),
    keepJoin({ ...target, start: at, end: target.end }),
  )
  return raw
}

export function moveSegment(clip: Timed, index: number, delta: -1 | 1): Segment[] | undefined {
  const raw = clipSegments(clip).map(keepJoin)
  const target = index + delta
  if (index < 0 || index >= raw.length || target < 0 || target >= raw.length) return
  ;[raw[index], raw[target]] = [raw[target], raw[index]]
  return raw
}

export function removeSegment(clip: Timed, index: number, duration: number): Segment[] | undefined {
  const raw = clipSegments(clip).map(keepJoin)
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
  const raw = clipSegments(clip).map(keepJoin)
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
  const raw = clipSegments(clip).map(keepJoin)
  if (index < 0 || index >= raw.length) return
  raw[index] = keepJoin({ ...raw[index], start: Math.round(start), end: Math.round(end) })
  return validSegments(raw, duration) ? raw : undefined
}

export function setSegmentJoin(
  clip: Timed,
  index: number,
  patch: { joinTransition?: JoinTransition; joinSound?: JoinSound },
): Segment[] | undefined {
  const raw = clipSegments(clip).map(keepJoin)
  if (index < 0 || index >= raw.length - 1) return
  raw[index] = keepJoin({ ...raw[index], ...patch })
  return raw
}

export function setSegmentSpeed(
  clip: Timed,
  index: number,
  speed: number,
  duration: number,
): Segment[] | undefined {
  const raw = clipSegments(clip).map(keepJoin)
  if (index < 0 || index >= raw.length) return
  raw[index] = keepJoin({ ...raw[index], speed })
  return validSegments(raw, duration) ? raw : undefined
}

export interface PauseProposal {
  segments: Segment[]
  removed: { start: number; end: number; duration: number }[]
  savedUs: number
  originalDuration: number
  tightenedDuration: number
}

// Remove dead-air pauses across clip segments while keeping natural breath padding
// and never cutting inside active transcript cues.
export function tightenPauses(
  clip: Timed,
  cues: Cue[],
  silences: Segment[],
  options?: { minPauseUs?: number; padUs?: number; minCutUs?: number },
): PauseProposal {
  const minPauseUs = Math.max(300000, Math.round(options?.minPauseUs ?? 650000))
  const padUs = Math.max(40000, Math.round(options?.padUs ?? 140000))
  const minCutUs = Math.max(120000, Math.round(options?.minCutUs ?? 220000))
  const base = clipSegments(clip).map(keepJoin)
  const originalDuration = clipDuration(clip)

  // Subtract active cue interiors from raw audio silences so spoken words are never sliced.
  const quietSpans: Segment[] = []
  for (const raw of silences) {
    if (raw.end <= raw.start) continue
    let parts: Segment[] = [{ start: Math.round(raw.start), end: Math.round(raw.end) }]
    for (const c of cues) {
      if (c.end <= raw.start || c.start >= raw.end) continue
      const next: Segment[] = []
      for (const p of parts) {
        if (c.end <= p.start || c.start >= p.end) {
          next.push(p)
        } else {
          if (c.start > p.start) next.push({ start: p.start, end: c.start })
          if (c.end < p.end) next.push({ start: c.end, end: p.end })
        }
      }
      parts = next
    }
    for (const p of parts) if (p.end - p.start >= minPauseUs) quietSpans.push(p)
  }

  type Cut = { segIndex: number; start: number; end: number; edge: boolean }
  const candidates: Cut[] = []
  for (const [segIndex, seg] of base.entries()) {
    for (const q of quietSpans) {
      const a = Math.max(seg.start, q.start)
      const b = Math.min(seg.end, q.end)
      if (b - a < minPauseUs) continue
      const atStart = a <= seg.start + 50000
      const atEnd = b >= seg.end - 50000
      if (atStart && atEnd) continue
      const cutStart = atStart ? seg.start : a + padUs
      const cutEnd = atEnd ? seg.end : b - padUs
      if (cutEnd - cutStart < minCutUs) continue
      candidates.push({ segIndex, start: cutStart, end: cutEnd, edge: atStart || atEnd })
    }
  }

  // Respect maxSegments by prioritizing longest interior splits when budget is tight.
  const edgeCuts = candidates.filter((c) => c.edge)
  const splitBudget = Math.max(0, maxSegments - base.length)
  const interiorCuts = candidates
    .filter((c) => !c.edge)
    .sort((a, b) => b.end - b.start - (a.end - a.start))
    .slice(0, splitBudget)
  const chosen = [...edgeCuts, ...interiorCuts]

  const result: Segment[] = []
  const removed: { start: number; end: number; duration: number }[] = []
  for (const [segIndex, seg] of base.entries()) {
    const cuts = chosen.filter((c) => c.segIndex === segIndex).sort((a, b) => a.start - b.start)
    const pieces: Segment[] = [seg]
    const applied: Cut[] = []
    for (const cut of cuts) {
      const idx = pieces.findIndex((p) => cut.start >= p.start && cut.end <= p.end)
      if (idx < 0) continue
      const p = pieces[idx]
      const left =
        cut.start > p.start ? keepJoin({ start: p.start, end: cut.start, speed: p.speed }) : null
      const right =
        cut.end < p.end ? keepJoin({ start: cut.end, end: p.end, speed: p.speed }) : null
      if (
        (left &&
          (left.end - left.start < minSegment || segmentOutputDuration(left) < minSegment)) ||
        (right &&
          (right.end - right.start < minSegment || segmentOutputDuration(right) < minSegment))
      )
        continue
      if (!left && !right) continue
      const replacement = [left, right].filter((x): x is Segment => !!x)
      pieces.splice(idx, 1, ...replacement)
      applied.push(cut)
    }
    const last = pieces.at(-1)!
    pieces[pieces.length - 1] = keepJoin({ ...seg, start: last.start, end: last.end })
    result.push(...pieces)
    for (const cut of applied)
      removed.push({ start: cut.start, end: cut.end, duration: cut.end - cut.start })
  }

  const tightenedDuration = result.reduce((sum, s) => sum + segmentOutputDuration(s), 0)
  if (!result.length || result.length > maxSegments || tightenedDuration < minClipDuration) {
    return {
      segments: base,
      removed: [],
      savedUs: 0,
      originalDuration,
      tightenedDuration: originalDuration,
    }
  }
  return {
    segments: result,
    removed: removed.sort((a, b) => a.start - b.start),
    savedUs: originalDuration - tightenedDuration,
    originalDuration,
    tightenedDuration,
  }
}
