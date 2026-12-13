import type { Edit } from './model.ts'
import { clipDuration, clipSegments, outputToSource, sourceToOutput } from './segments.ts'

export type VariantVariable =
  'hook' | 'framing' | 'music' | 'captions' | 'audio' | 'timing' | 'overlays'

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

function overlapUs(a: Edit, b: Edit) {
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

// Identify which editorial dimensions differ between two versions and whether
// they represent variants of the same passage rather than separate publishable clips.
export function diffVariants(a: Edit, b: Edit) {
  const changed: VariantVariable[] = []
  if (
    !same(
      [
        a.hook,
        a.hookStyle ?? 'classic',
        a.hookMotion ?? 'still',
        a.hookDuration,
        a.hookTop,
        a.graphics,
      ],
      [
        b.hook,
        b.hookStyle ?? 'classic',
        b.hookMotion ?? 'still',
        b.hookDuration,
        b.hookTop,
        b.graphics,
      ],
    )
  )
    changed.push('hook')
  if (
    !same(
      [
        a.x,
        a.layout ?? 'fill',
        a.splitX,
        a.zoom ?? 100,
        a.zoomBeats ?? [],
        a.shots ?? [],
        a.holdAt,
        !!a.captionBand,
        a.inserts ?? [],
      ],
      [
        b.x,
        b.layout ?? 'fill',
        b.splitX,
        b.zoom ?? 100,
        b.zoomBeats ?? [],
        b.shots ?? [],
        b.holdAt,
        !!b.captionBand,
        b.inserts ?? [],
      ],
    )
  )
    changed.push('framing')
  if (!same(a.music, b.music)) changed.push('music')
  if (
    !same(
      [
        a.style,
        a.position,
        a.wordWindow,
        a.captionMotion,
        a.captionTheme ?? 'classic',
        a.keywords ?? [],
      ],
      [
        b.style,
        b.position,
        b.wordWindow,
        b.captionMotion,
        b.captionTheme ?? 'classic',
        b.keywords ?? [],
      ],
    )
  )
    changed.push('captions')
  if (
    !same(
      [a.hookSound ?? 'off', a.hookLevel, a.wordSound ?? 'off', a.wordLevel, a.voice ?? 'off'],
      [b.hookSound ?? 'off', b.hookLevel, b.wordSound ?? 'off', b.wordLevel, b.voice ?? 'off'],
    )
  )
    changed.push('audio')
  if (!same(clipSegments(a), clipSegments(b))) changed.push('timing')
  if (!same([a.overlay, a.brandOverlay], [b.overlay, b.brandOverlay])) changed.push('overlays')

  const { total, sharedSource } = overlapUs(a, b)
  const shorter = Math.min(clipDuration(a), clipDuration(b))
  return {
    changedVariables: changed,
    singleVariable: changed.length === 1,
    identical: changed.length === 0,
    overlapUs: total,
    sharedSource,
    samePassage: shorter > 0 && total >= shorter * 0.5,
  }
}

// Convert playback position in variant `from` to the matching source moment in variant `to`.
export function alignSourceTime(from: Edit, to: Edit, fromOutUs: number) {
  const mapped = outputToSource(from, fromOutUs)
  if (!mapped) return
  const targetOut = sourceToOutput(to, mapped.source)
  if (targetOut === undefined) return
  return { sourceUs: mapped.source, targetOutUs: targetOut }
}

// Equalize perceived playback loudness across two drafts without boosting above 1.0.
export function matchedPlaybackVolumes(
  lufsA: number | null | undefined,
  lufsB: number | null | undefined,
) {
  if (
    typeof lufsA !== 'number' ||
    typeof lufsB !== 'number' ||
    !Number.isFinite(lufsA) ||
    !Number.isFinite(lufsB)
  )
    return { a: 1, b: 1, deltaDb: 0, matched: false }
  const target = Math.min(lufsA, lufsB)
  const gain = (lufs: number) =>
    Math.max(0.05, Math.min(1, Number((10 ** ((target - lufs) / 20)).toFixed(3))))
  return {
    a: gain(lufsA),
    b: gain(lufsB),
    deltaDb: Number(Math.abs(lufsA - lufsB).toFixed(1)),
    matched: true,
  }
}
