import { z } from 'zod'
import { within, type Cue } from './captions.ts'
import { fps } from './graphics.ts'
import { SECOND } from './time.ts'

const us = z.number().int().nonnegative()
const reference = z.object({ project: z.uuid(), version: z.number().int().positive() })
const range = reference.extend({ start: us, end: us, disabled: z.boolean().optional() })
export const maxTakes = 32
export const minTakeUs = 100_000
export const minMontageUs = 500_000
export const maxMontageUs = 180 * SECOND
export const montageSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  picture: z
    .array(
      range
        .extend({ mute: z.boolean().optional(), x: z.number().min(0).max(100).optional() })
        .strict(),
    )
    .min(1)
    .max(maxTakes),
  voice: z
    .array(range.extend({ at: us }).strict())
    .max(maxTakes)
    .default([]),
  from: reference.strict().optional(),
})
export type Montage = z.infer<typeof montageSchema>
export type Take = Montage['picture'][number]
export type Voice = Montage['voice'][number]
type AudioSpan = {
  at: number
  duration: number
  source?: { project: string; version: number; start: number }
}

export function montagePlan(recipe: Montage) {
  let duration = 0,
    frames = 0
  const active = recipe.picture.filter((t) => !t.disabled)
  const picture = active.map((t, i) => {
    const at = duration
    duration += t.end - t.start
    const next = (i === active.length - 1 ? Math.ceil : Math.round)((duration * fps) / SECOND)
    const count = next - frames
    frames = next
    return { ...t, at, frames: count }
  })
  const voice = recipe.voice.filter((t) => !t.disabled).sort((a, b) => a.at - b.at)
  if (
    duration < minMontageUs ||
    duration > maxMontageUs ||
    [...recipe.picture, ...recipe.voice].some((t) => t.end - t.start < minTakeUs)
  )
    throw Error('INVALID_RANGE')
  let cursor = 0
  const audio: AudioSpan[] = []
  function add(t: Take & { at: number }, until: number) {
    const source = t.mute
      ? undefined
      : { project: t.project, version: t.version, start: t.start + cursor - t.at }
    audio.push({ at: cursor, duration: until - cursor, source })
    cursor = until
  }
  // A detached line crosses any number of camera cuts. Resume linked audio at the current clock.
  function linked(until: number) {
    for (const shot of picture) {
      const end = Math.min(until, shot.at + shot.end - shot.start)
      if (end > cursor) add(shot, end)
    }
  }
  for (const line of voice) {
    const end = line.at + line.end - line.start
    if (line.at < cursor || end > duration) throw Error('INVALID_VOICE_RANGE')
    linked(line.at)
    add(line, end)
  }
  linked(duration)
  return { picture, audio, duration }
}

export function montageCues(audio: AudioSpan[], read: (project: string, version: number) => Cue[]) {
  return audio.flatMap(({ source, at, duration }) => {
    if (!source) return []
    const { project, version, start } = source
    return within(read(project, version), start, start + duration).map((c) => ({
      ...c,
      start: at + c.start,
      end: at + c.end,
      ...(c.wordStarts ? { wordStarts: c.wordStarts.map((t) => at + t) } : {}),
    }))
  })
}
