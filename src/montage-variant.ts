import type { Edit } from './model.ts'
import type { Montage, montagePlan } from './montage.ts'
import { clipSegments, segmentSpeed } from './segments.ts'

type Plan = ReturnType<typeof montagePlan>
type Mode = NonNullable<NonNullable<Montage['from']>['retime']>
type Clock = (at: number) => number

// A shot correspondence is positional. Scaling the whole clock is explicit
// because a new or removed shot has no unique correspondence.
export function variantClock(before: Plan, after: Plan, mode: Mode): Clock {
  if (mode === 'scale') return (at) => Math.round((at * after.duration) / before.duration)
  if (before.picture.length !== after.picture.length) throw Error('VARIANT_SHOTS')
  return (at) => {
    const i = Math.max(
      0,
      before.picture.findLastIndex((s) => s.at <= at),
    )
    const a = before.picture[i],
      b = after.picture[i]
    return b.at + Math.round(((at - a.at) * b.length) / a.length)
  }
}

function move<T extends { at: number }>(points: T[] | undefined, clock: Clock) {
  return points?.map((point) => ({ ...point, at: clock(point.at) }))
}

// The base video is the source clock. An edited clip can trim, reorder and
// change speed again, so its output clock must follow those same segments.
export function retimeClip(original: Edit, source: Clock): Edit {
  const c = structuredClone(original)
  c.start = source(c.start)
  c.end = source(c.end)
  c.segments = c.segments?.map((s) => ({ ...s, start: source(s.start), end: source(s.end) }))
  const old = clipSegments(original),
    next = clipSegments(c)
  function output(at: number) {
    const i = Math.max(
      0,
      old.findLastIndex((s) => s.outStart <= at),
    )
    const a = old[i],
      b = next[i],
      speed = segmentSpeed(a)
    if (at >= a.outEnd) return b.outEnd + at - a.outEnd
    const originalTime = Math.min(a.end, a.start + Math.round((at - a.outStart) * speed))
    return Math.min(b.outEnd, b.outStart + Math.round((source(originalTime) - b.start) / speed))
  }
  c.shots = move(c.shots, source)
  c.callouts = move(c.callouts, source)
  c.zoomBeats = move(c.zoomBeats, source)
  c.inserts = move(c.inserts, source)
  if (c.holdAt !== undefined) c.holdAt = source(c.holdAt)
  for (const step of c.direction?.steps ?? [])
    if (step.visual) step.visual.at = source(step.visual.at)
  for (const l of c.layers ?? []) {
    const clock = l.anchor === 'source' ? source : output
    l.start = clock(l.start)
    l.end = clock(l.end)
    l.path = move(l.path, clock)
  }
  if (c.music) c.music.gainCurve = move(c.music.gainCurve, output)
  for (const item of c.audioClips ?? [])
    item.at = (item.anchor === 'source' ? source : output)(item.at)
  for (const line of c.sourceAudio ?? []) {
    line.at = output(line.at)
    line.start = source(line.start)
    line.end = source(line.end)
  }
  return c
}
