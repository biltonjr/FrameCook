import { clipAudioClips } from './audio.ts'
import {
  calloutMarginV,
  calloutMetrics,
  calloutSubSize,
  captionSize,
  clipCallouts,
} from './callouts.ts'
import { highlights, type Cue } from './captions.ts'
import { insertCardBox } from './cutaways.ts'
import { outputMarks, type direct, type Playback } from './direction.ts'
import { stripHeight } from './graphics.ts'
import { hookSpans, hookTop } from './hooks.ts'
import { clipLayers, layerBounds } from './layers.ts'
import { layoutAt } from './model.ts'
import {
  clipInserts,
  clipSegments,
  outputToSource,
  sourceEndToOutput,
  sourceToOutput,
} from './segments.ts'
import { accentEvents, soundDurationUs } from './sound.ts'
import { zoomSpans } from './zoom.ts'

type EventKind = 'hook' | 'insert' | 'callout' | 'layer' | 'zoom' | 'shot' | 'hold'
type Layer = { name: string; start: number; end: number; top: number; bottom: number }
type Warning = { beatIndex?: number; code: string; outputUs: number; layers: string[] }

// Estimated vertical bands on the 1080 x 1920 canvas. A warning requests a visual check.
function collisions(layers: Layer[]) {
  const warnings: Warning[] = []
  let active: Layer[] = []
  for (const layer of layers.sort((a, b) => a.start - b.start)) {
    active = active.filter((l) => l.end > layer.start)
    for (const other of active) {
      if (other.top < layer.bottom && other.bottom > layer.top)
        warnings.push({
          code: 'POSSIBLE_OVERLAP',
          outputUs: layer.start,
          layers: [other.name, layer.name],
        })
    }
    active.push(layer)
    if (active.length >= 3)
      warnings.push({
        code: 'BUSY_FRAME',
        outputUs: layer.start,
        layers: active.map((l) => l.name),
      })
  }
  return warnings
}

function beatWarnings(
  clip: Playback,
  projected: ReturnType<typeof outputMarks>,
  track: Cue[],
  inserts: ReturnType<typeof clipInserts>,
) {
  const warnings: Warning[] = []
  for (const [beatIndex, mark] of projected.entries()) {
    const { step, outputUs, outputStart, outputEnd, issue } = mark
    if (step.disabled || issue || outputUs === undefined) continue
    if (step.visual) {
      if (
        inserts.some((i) => i.mode !== 'card' && i.at <= outputUs && outputUs < i.at + i.duration)
      )
        warnings.push({
          beatIndex,
          code: 'COVERED_VISUAL_BEAT',
          outputUs,
          layers: [step.role, 'full insert'],
        })
      continue
    }
    // Direction follows the picture. A dialogue replacement can invalidate even
    // a correctly anchored quote. Check the whole quote before trusting its focus.
    if (outputStart === undefined || outputEnd === undefined || !step.quote) continue
    const replacement = clip.sourceAudio?.find(
      (a) => a.at < outputEnd && a.at + a.end - a.start > outputStart,
    )
    if (replacement) {
      warnings.push({
        beatIndex,
        code: 'CHECK_QUOTE_AUDIO',
        outputUs: Math.max(replacement.at, outputStart),
        layers: [step.role, 'sourceAudio'],
      })
      continue
    }
    if (clip.style === 'off' || (step.role !== 'turn' && step.role !== 'payoff')) continue
    const cue = track.find((c) => c.start <= outputUs && outputUs < c.end)
    if (!cue) continue
    const spans = highlights(cue, clip.wordWindow)
    const focus = spans.findIndex((s) => s.start <= outputUs && outputUs < s.end)
    if (focus < 0) continue
    const word = spans[focus].words[spans[focus].active]
    if (word.normalize('NFC') !== step.quote.normalize('NFC').split(/\s+/)[step.focus ?? 0])
      continue
    // The visible group starts at i - active, even when figures and units
    // shift the group boundary. Rolling windows reach the word at its onset.
    const first =
      clip.style === 'karaoke'
        ? spans.find((s, i) => i - s.active + s.words.length > focus)!.start
        : cue.start
    if (first < spans[focus].start)
      warnings.push({
        beatIndex,
        code: 'CAPTION_READ_AHEAD',
        outputUs: first,
        layers: [step.role, 'captions'],
      })
  }
  return warnings
}

export function editorialPlan(
  clip: Playback,
  marks: ReturnType<typeof direct>['marks'],
  track: Cue[],
  sourceCues: Cue[],
) {
  const segments = clipSegments(clip)
  const duration = segments.at(-1)!.outEnd
  type Event = { effect: string; sourceUs: number; outputUs: number; endUs: number }
  const events: (Event &
    (
      | { kind: EventKind }
      | { kind: 'sound'; origin: 'hook' | 'join' | 'focus'; peakDb: number }
      | { kind: 'sound'; origin: 'custom'; gainDb: number }
    ))[] = []
  const layers: Layer[] = []
  const warnings: Warning[] = []
  function timing(outputUs: number, endUs: number) {
    return {
      outputUs,
      endUs: Math.min(duration, endUs),
      sourceUs: outputToSource(clip, outputUs)!.source,
    }
  }
  function add(kind: EventKind, effect: string, outputUs: number, endUs = outputUs) {
    if (outputUs >= duration) return
    events.push({ kind, effect, ...timing(outputUs, endUs) })
  }
  for (const span of hookSpans(clip)) {
    add('hook', clip.graphics?.template ?? span.look, span.start, span.end)
    const top = hookTop(clip)
    layers.push({
      name: 'hook',
      start: span.start,
      end: span.end,
      top,
      bottom: top + (clip.graphics ? stripHeight : 240),
    })
  }
  for (const [i, c] of clipCallouts(clip).entries()) {
    add('callout', c.style, c.outStart, c.outEnd)
    const top = calloutMarginV(c.position)
    const { size, pad } = calloutMetrics[c.style]
    layers.push({
      name: 'callout ' + (i + 1),
      start: c.outStart,
      end: c.outEnd,
      top,
      bottom: top + size + pad + (c.subtext ? calloutSubSize : 0),
    })
  }
  for (const item of clipLayers(clip)) {
    add('layer', `${item.kind}:${item.id}`, item.outStart, item.outEnd)
    // Spotlight masks dim the background around a focus window rather than blocking foreground text.
    if (item.kind === 'mask' && (item.mode ?? 'spotlight') === 'spotlight') continue
    const box = layerBounds(item, item.outStart)
    layers.push({
      name: `layer ${item.id}`,
      start: item.outStart,
      end: item.outEnd,
      top: box.top,
      bottom: box.bottom,
    })
  }
  const inserts = clipInserts(clip)
  for (const item of inserts) {
    const end = item.at + item.duration
    add('insert', item.mode ?? 'full', item.at, end)
    if (item.mode === 'card') {
      const { y, height, border } = insertCardBox(clip.captionBand ? 1296 : 1920)
      layers.push({
        name: 'card',
        start: item.at,
        end,
        top: y - border,
        bottom: y + height + border,
      })
    }
  }
  if (clip.style !== 'off' && layers.length) {
    const bottom = 1920 - 19.2 * clip.position
    for (const { start, end } of track)
      layers.push({ name: 'captions', start, end, top: bottom - captionSize(clip) * 1.5, bottom })
  }
  const zooms = zoomSpans(clip)
  for (const beat of clip.zoomBeats ?? []) {
    const at = sourceToOutput(clip, beat.at)
    if (at === undefined || at >= duration) continue
    const zoom = zooms.find((z) => z.at === beat.at)
    if (!zoom) {
      warnings.push({ code: 'INACTIVE_ZOOM', outputUs: at, layers: ['zoom'] })
      continue
    }
    const end = sourceEndToOutput(clip, zoom.end)!
    add('zoom', zoom.mode, at, end)
    for (const item of inserts) {
      if (item.mode !== 'card' && item.at < end && item.at + item.duration > at)
        warnings.push({
          code: 'COVERED_ZOOM',
          outputUs: Math.max(item.at, at),
          layers: ['zoom', 'full insert'],
        })
    }
  }
  for (const shot of clip.shots ?? []) {
    const at = sourceToOutput(clip, shot.at)
    if (at !== undefined) add('shot', layoutAt(clip, shot.at), at)
  }
  if (clip.holdAt !== undefined) {
    const at = sourceToOutput(clip, clip.holdAt)
    if (at !== undefined) add('hold', 'freeze', at, duration)
  }
  for (const { at, kind, origin, level } of accentEvents(clip, sourceCues)) {
    if (at >= duration) continue
    events.push({
      kind: 'sound',
      effect: kind,
      origin,
      peakDb: level,
      ...timing(at, at + soundDurationUs(kind)),
    })
  }
  for (const item of clipAudioClips(clip))
    events.push({
      kind: 'sound',
      effect: `audio:${item.id}`,
      origin: 'custom',
      gainDb: item.resolvedGain,
      ...timing(item.outStart, item.outEnd),
    })
  const projected = outputMarks(clip, marks)
  warnings.push(...beatWarnings(clip, projected, track, inserts))
  return {
    intent: clip.direction?.intent ?? null,
    check: clip.direction?.check ?? null,
    timebase: 'microseconds, endUs on output clock',
    segments: segments.map((s) => ({ ...s, layout: layoutAt(clip, s.start) })),
    beats: projected.map(({ step, at, outputUs, timed, issue }) => ({
      role: step.role,
      why: step.why,
      sourceUs: at ?? step.visual?.at,
      outputUs,
      evidence: step.visual ?? { cue: step.cue, quote: step.quote, focus: step.focus ?? 0, timed },
      effects: { zoom: step.zoom, sound: step.sound, emphasis: step.emphasis, insert: step.insert },
      disabled: !!step.disabled,
      issue,
    })),
    events: events.sort((a, b) => a.outputUs - b.outputUs),
    warnings: [...warnings, ...collisions(layers)].sort((a, b) => a.outputUs - b.outputUs),
  }
}
