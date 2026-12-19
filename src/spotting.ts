import { outputMarks } from './direction.ts'
import type { Project } from './model.ts'
import { musicGain, speechWindows, trackTime } from './music.ts'
import { review } from './review.ts'
import { clipCues, joinHalfUs } from './segments.ts'

// A read-only projection. Scheduled overlaps are listening prompts, never proof of masking.
export function spot(p: Project, index: number) {
  const { version, duration, plan, editorial, audioSegments } = review(p, index)
  const clip = p.clips[index]
  const marks = outputMarks(clip, editorial?.marks ?? [])
  const sounds = plan.events.filter((e) => e.kind === 'sound')
  const music = clip.music?.enabled ? clip.music : null
  const windows = music ? speechWindows(clipCues(clip, p.cues), 0, duration) : []
  const joins = plan.segments.slice(0, -1).map((s) => ({
    outputUs: s.outEnd,
    transition: s.joinTransition ?? 'none',
  }))
  function at(t: number) {
    const picture = plan.events.flatMap((e) =>
      e.kind !== 'sound' && (e.outputUs === t || (e.outputUs < t && t < e.endUs))
        ? [e.kind + ':' + e.effect]
        : [],
    )
    for (const j of joins)
      if (j.transition !== 'none' && Math.abs(t - j.outputUs) < joinHalfUs)
        picture.push('join:' + j.transition)
    return {
      picture,
      soundIndices: sounds.flatMap((s, i) => (s.outputUs <= t && t < s.endUs ? [i] : [])),
      bed: music
        ? {
            trackUs: trackTime(music, t),
            // Without cues, export can use source audio activity unavailable to this report.
            gain: music.duck && !windows.length ? null : musicGain(music, windows, t, duration),
          }
        : undefined,
    }
  }
  return {
    version,
    index,
    duration,
    intent: plan.intent,
    check: plan.check,
    timebase: 'output microseconds except sourceUs, trackUs and file trims',
    voice: clip.voice ?? 'off',
    audioSegments,
    music,
    joins: joins.map((j) => ({ ...j, ...at(j.outputUs) })),
    beats: plan.beats.map(({ effects: _effects, ...beat }, i) => {
      if (beat.disabled || beat.issue || beat.outputUs === undefined)
        return {
          ...beat,
          picture: undefined,
          soundIndices: undefined,
          bed: undefined,
          quoteSpan: undefined,
        }
      const { outputStart, outputEnd } = marks[i]
      return {
        ...beat,
        ...at(beat.outputUs),
        ...('quote' in beat.evidence && outputStart !== undefined && outputEnd !== undefined
          ? {
              quoteSpan: {
                outputStart,
                outputEnd,
                soundIndices: sounds.flatMap((s, k) =>
                  s.outputUs < outputEnd && s.endUs > outputStart ? [k] : [],
                ),
              },
            }
          : {}),
      }
    }),
    sounds: sounds.map((s, i) => ({
      ...s,
      overlaps: sounds.slice(0, i).flatMap((other, k) => (other.endUs > s.outputUs ? [k] : [])),
    })),
    warnings: plan.warnings,
  }
}
