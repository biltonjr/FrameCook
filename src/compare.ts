import type { Edit } from './model.ts'
import { samePassage, clipSegments, overlapUs, outputToSource, sourceToOutput } from './segments.ts'

export type VariantVariable =
  | 'hook'
  | 'framing'
  | 'music'
  | 'captions'
  | 'audio'
  | 'timing'
  | 'overlays'
  | 'layers'
  | 'callouts'
  | 'progressBar'

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

// Ignore private IDs, inactive tracks and editorial notes. Compare settings before
// projection so one change in segment speed does not count as a change to every layer.
function animated(c: Edit) {
  return (c.layers ?? []).filter((l) => l.visible !== false).map(({ id, visible, ...rest }) => rest)
}
function audioTracks(c: Edit) {
  return (c.audioClips ?? []).filter((a) => !a.muted).map(({ id, muted, ...rest }) => rest)
}
function sourceRanges(c: Edit) {
  return c.sourceAudio?.map(({ at, start, end }) => [at, start, end]) ?? []
}
export function sourceAudioChanged(a: Edit, b: Edit) {
  return !same(sourceRanges(a), sourceRanges(b))
}
function directed(c: Edit, kind: 'sound' | 'emphasis' | 'zoom' | 'insert') {
  return (c.direction?.steps ?? [])
    .filter((s) => !s.disabled && s[kind])
    .map((s) => [s.visual?.at, s.cue, s.quote, s.focus ?? 0, s[kind]])
}
function joins(c: Edit) {
  return (
    clipSegments(c)
      .slice(0, -1)
      // A teaser can split an earlier segment without changing this outgoing sound.
      .sort((a, b) => a.end - b.end)
      .flatMap((s) => (s.joinSound ? [[s.end, s.joinSound]] : []))
  )
}
function timing(c: Edit) {
  return clipSegments(c).map(({ joinSound, ...rest }) => rest)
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
        a.y ?? 50,
        a.layout ?? 'fill',
        a.panelImage,
        a.splitX,
        a.splitRatio ?? 50,
        a.camRect,
        a.zoom ?? 100,
        a.zoomBeats ?? [],
        a.shots ?? [],
        a.holdAt,
        !!a.captionBand,
        a.inserts ?? [],
        directed(a, 'zoom'),
        directed(a, 'insert'),
      ],
      [
        b.x,
        b.y ?? 50,
        b.layout ?? 'fill',
        b.panelImage,
        b.splitX,
        b.splitRatio ?? 50,
        b.camRect,
        b.zoom ?? 100,
        b.zoomBeats ?? [],
        b.shots ?? [],
        b.holdAt,
        !!b.captionBand,
        b.inserts ?? [],
        directed(b, 'zoom'),
        directed(b, 'insert'),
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
        a.captionFont ?? 'auto',
        a.captionScale ?? 100,
        a.highlightColor,
        a.keywordColor,
        a.keywords ?? [],
        directed(a, 'emphasis'),
      ],
      [
        b.style,
        b.position,
        b.wordWindow,
        b.captionMotion,
        b.captionTheme ?? 'classic',
        b.captionFont ?? 'auto',
        b.captionScale ?? 100,
        b.highlightColor,
        b.keywordColor,
        b.keywords ?? [],
        directed(b, 'emphasis'),
      ],
    )
  )
    changed.push('captions')
  if (
    sourceAudioChanged(a, b) ||
    !same(
      [
        a.hookSound ?? 'off',
        a.hookSoundAt ?? 'auto',
        a.hookLevel,
        a.wordSound ?? 'off',
        a.wordLevel,
        a.voice ?? 'off',
        audioTracks(a),
        joins(a),
        directed(a, 'sound'),
      ],
      [
        b.hookSound ?? 'off',
        b.hookSoundAt ?? 'auto',
        b.hookLevel,
        b.wordSound ?? 'off',
        b.wordLevel,
        b.voice ?? 'off',
        audioTracks(b),
        joins(b),
        directed(b, 'sound'),
      ],
    )
  )
    changed.push('audio')
  if (!same(timing(a), timing(b))) changed.push('timing')
  if (!same([a.overlay, a.brandOverlay], [b.overlay, b.brandOverlay])) changed.push('overlays')

  if (!same(animated(a), animated(b))) changed.push('layers')
  if (!same(a.callouts ?? [], b.callouts ?? [])) changed.push('callouts')
  if (!!a.progressBar !== !!b.progressBar) changed.push('progressBar')

  const { total, sharedSource } = overlapUs(a, b)
  return {
    changedVariables: changed,
    singleVariable: changed.length === 1,
    identical: changed.length === 0,
    overlapUs: total,
    sharedSource,
    samePassage: samePassage(a, b, total),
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
