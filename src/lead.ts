import { trimInserts, maxInserts, type Cutaway } from './cutaways.ts'
import { within, type Cue } from './captions.ts'
import { maxLayers, minLayerDuration, slicePath, type Layer } from './layers.ts'
import { clipSegments, promoteRange, validSegments, type Segment } from './segments.ts'
import { layoutAt, panAt, panYAt, splitRatioAt, splitXAt, type Edit } from './model.ts'
import { SECOND } from './time.ts'
import { zoomSpans } from './zoom.ts'

export function leadChoices(clip: Edit, cues: Cue[]) {
  // A newly assembled recording cannot address external source ranges.
  if (clip.sourceAudio?.length) return []
  const kept = clipSegments(clip)
  return cues.filter((c) => kept.some((s) => c.start >= s.start && c.end <= s.end))
}

// Move whole cues once. Place joins in nearby gaps, leaving a short breath on either side.
export function leadPlan(clip: Edit, cues: Cue[], first: number, last: number) {
  const choices = leadChoices(clip, cues)
  const startIndex = choices.findIndex((c) => c.start === first)
  const endIndex = choices.findIndex((c) => c.start === last)
  if (startIndex < 0 || endIndex < startIndex || clip.end - clip.start > 120 * SECOND) return
  const previous = choices[startIndex - 1]?.end ?? clip.start
  const after = choices[endIndex + 1]?.start ?? clip.end
  const a = choices[startIndex].start
  const b = choices[endIndex].end
  // Never cut back into a partially visible cue at the existing clip edges.
  const start = startIndex === 0 ? a : a - Math.min(120000, Math.floor((a - previous) / 2))
  const end =
    endIndex === choices.length - 1 ? b : b + Math.min(160000, Math.floor((after - b) / 2))
  if (
    start - clip.start < 300000 ||
    end - start < 300000 ||
    end - start > 10 * SECOND ||
    clip.end - end < 300000
  )
    return
  const retained = clipSegments(clip).find((s) => s.start <= a && b <= s.end)
  if (!retained) return
  const parts = promoteRange(clip, {
    start: Math.max(start, retained.start),
    end: Math.min(end, retained.end),
  })
  if (parts.length < 2 || !validSegments(parts, clip.end)) return
  return parts
}

// The copy has a new continuous source clock. Keep output anchors unchanged.
export function reorder(clip: Edit, cues: Cue[], parts: Segment[]) {
  const placed = clipSegments({
    ...clip,
    segments: parts.map(({ start, end }) => ({ start, end })),
  })
  function remap(at: number) {
    const part = placed.find((s) => at >= s.start && at < s.end)
    return part ? part.outStart + at - part.start : undefined
  }
  const audioClips = clip.audioClips?.flatMap((item) => {
    if (item.anchor !== 'source') return [item]
    const at = remap(item.at)
    return at === undefined ? [] : [{ ...item, at }]
  })
  const callouts = clip.callouts
    ?.flatMap((item) => {
      const at = remap(item.at)
      return at === undefined ? [] : [{ ...item, at }]
    })
    .sort((a, b) => a.at - b.at)
  const ids = new Set(clip.layers?.map((l) => l.id))
  const layers: Layer[] = []
  for (const layer of clip.layers ?? []) {
    if (layer.anchor !== 'source') {
      layers.push(layer)
      continue
    }
    let first = true
    for (const part of placed) {
      const a = Math.max(part.start, layer.start),
        b = Math.min(part.end, layer.end)
      if (b <= a) continue
      if (b - a < minLayerDuration || layers.length >= maxLayers) throw Error('INVALID_LEAD')
      const start = part.outStart + a - part.start
      let id = layer.id
      if (!first) {
        let i = 1
        do {
          id = layer.id.slice(0, 34) + '_' + i++
        } while (ids.has(id))
        ids.add(id)
      }
      first = false
      layers.push({
        ...layer,
        id,
        start,
        end: start + b - a,
        path: layer.path ? slicePath(layer.path, a, b, start) : undefined,
      })
    }
  }
  if (layers.length > maxLayers) throw Error('INVALID_LEAD')
  function framing(at: number) {
    const shots = clip.shots ?? []
    return {
      x: panAt(clip, at),
      ...(clip.y !== undefined || shots.some((s) => s.y !== undefined)
        ? { y: panYAt(clip, at) }
        : {}),
      ...(shots.some((s) => s.layout !== undefined) ? { layout: layoutAt(clip, at) } : {}),
      ...(shots.some((s) => s.splitX !== undefined) ? { splitX: splitXAt(clip, at) } : {}),
      ...(shots.some((s) => s.splitRatio !== undefined)
        ? { splitRatio: splitRatioAt(clip, at) }
        : {}),
    }
  }
  const track: Cue[] = []
  const shots: NonNullable<Edit['shots']> = []
  const beats: NonNullable<Edit['zoomBeats']> = []
  const inserts: Cutaway[] = []
  let cursor = 0
  for (const { start, end } of parts) {
    const delta = cursor - start
    for (const item of trimInserts(clip.inserts, start, end))
      inserts.push({ ...item, at: item.at + delta })
    if (cursor) shots.push({ at: cursor, ...framing(start) })
    for (const s of clip.shots ?? [])
      if (s.at > start && s.at < end) shots.push({ ...s, at: s.at + delta })
    const next = clip.shots?.find((s) => s.at >= end)
    if (
      next?.smooth &&
      next.at < clip.end &&
      end - start > 1 &&
      (!shots.length || shots.at(-1)!.at < cursor + end - start - 1)
    )
      shots.push({ at: end - 1 + delta, ...framing(end - 1), smooth: true })
    for (const s of zoomSpans(clip)) {
      if (s.at >= start && s.at < end && Math.min(end, s.end) - s.at >= 500000)
        beats.push({
          at: s.at + delta,
          duration: Math.min(end, s.end) - s.at,
          amount: s.amount,
          mode: s.mode,
        })
    }
    for (const c of within(cues, start, end)) {
      track.push({
        ...c,
        start: c.start + cursor,
        end: c.end + cursor,
        wordStarts: c.wordStarts?.map((t) => t + cursor),
      })
    }
    cursor += end - start
  }
  if (shots.length > 60) throw Error('TOO_MANY_SHOTS')
  if (inserts.length > maxInserts) throw Error('TOO_MANY_INSERTS')
  const variant: Edit = {
    ...clip,
    direction: undefined,
    start: 0,
    end: cursor,
    ...framing(parts[0].start),
    layers: clip.layers ? layers : undefined,
    audioClips,
    callouts,
    segments: clip.segments?.length
      ? parts.map((s, i) => ({ ...s, start: placed[i].outStart, end: placed[i].outEnd }))
      : undefined,
    shots,
    zoomBeats: beats,
    inserts: inserts.length ? inserts : undefined,
    hookStyle: 'off',
    holdAt:
      clip.holdAt !== undefined && clip.holdAt >= parts.at(-1)!.start
        ? remap(clip.holdAt)
        : undefined,
  }
  return { clip: variant, cues: track }
}
