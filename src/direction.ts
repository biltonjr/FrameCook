import { z } from 'zod'
import { highlights, within, type Cue } from './captions.ts'
import { insertLimit, insertModes, maxInserts } from './cutaways.ts'
import type { Edit, Project } from './model.ts'
import { maxBeats } from './zoom.ts'
import { clipDuration, clipSegments, segmentAtSource, sourceToOutput } from './segments.ts'
import { sfxKinds, hookSoundTimes, soundLeadUs, soundDurationUs, type SfxKind } from './sound.ts'

const index = z.number().int().nonnegative()
const note = z.string().trim().min(1).max(360)
export const directionSchema = z
  .object({
    intent: note,
    check: note,
    steps: z
      .array(
        z
          .object({
            role: z.enum(['setup', 'turn', 'context', 'payoff']),
            cue: index.optional(),
            visual: z.object({ at: index, description: note }).strict().optional(),
            quote: z.string().trim().min(1).max(240).optional(),
            focus: index.optional(),
            why: note,
            emphasis: z.boolean().optional(),
            sound: z.enum(sfxKinds).optional(),
            zoom: z.number().int().min(1).max(15).optional(),
            insert: z
              .object({
                asset: z.string().regex(/^[a-f0-9]{64}$/),
                duration: index.min(300000).max(insertLimit),
                offset: index.max(insertLimit),
                mode: z.enum(insertModes).optional(),
              })
              .strict()
              .refine((i) => i.offset + i.duration <= insertLimit)
              .optional(),
            disabled: z.boolean().optional(),
          })
          .strict()
          .refine((s) =>
            s.visual
              ? s.cue === undefined && s.quote === undefined && s.focus === undefined && !s.emphasis
              : s.cue !== undefined && !!s.quote,
          ),
      )
      .min(2)
      .max(24),
  })
  .strict()
  .refine((d) => d.steps[0].role === 'setup' && d.steps.at(-1)?.role === 'payoff')
export type Direction = z.infer<typeof directionSchema>
type Step = Direction['steps'][number]
export type Playback = Edit & { pins?: { at: number; emphasis?: boolean; sound?: SfxKind }[] }
type Mark = {
  step: Step
  at?: number
  from?: number
  until?: number
  timed?: boolean
  issue?: 'QUOTE_MISMATCH' | 'OUTSIDE_CUT' | 'EFFECT_CONFLICT' | 'UNORDERED_STEPS'
}
const tokens = (s: string) => s.normalize('NFC').trim().split(/\s+/)

// Match the complete quotation, including punctuation and any cue boundaries.
// A repeated fragment in the same cue needs a longer quotation to disambiguate it.
function anchor(clip: Edit, cues: Cue[], step: Step): Mark {
  if (step.visual) {
    const { at } = step.visual
    return segmentAtSource(clip, at) ? { step, at } : { step, issue: 'OUTSIDE_CUT' }
  }
  if (step.cue === undefined || !step.quote) return { step, issue: 'QUOTE_MISMATCH' }
  const words = tokens(step.quote),
    focus = step.focus ?? 0
  const missing: Mark = { step, issue: 'QUOTE_MISMATCH' }
  const cue = cues[step.cue]
  if (!cue || focus >= words.length) return missing
  const first = tokens(cue.text)
  const pool = [...first]
  for (let i = step.cue + 1; i < cues.length && pool.length < first.length + words.length - 1; i++)
    pool.push(...tokens(cues[i].text))
  const matches = first.flatMap((w, i) =>
    w === words[0] && words.every((v, j) => pool[i + j] === v) ? [i] : [],
  )
  if (matches.length !== 1) return missing
  const from = matches[0]
  // Resolve on the same trimmed clock used by karaoke, even for a phrase-only SRT.
  let offset = 0
  const result: Mark = { step }
  for (let i = step.cue; i < cues.length && offset < from + words.length; i++) {
    const c = cues[i]
    const count = tokens(c.text).length
    const local = within([c], clip.start, clip.end)[0]
    const skip = c.wordStarts
      ? Math.max(
          0,
          c.wordStarts.findLastIndex((t) => t <= clip.start),
        )
      : 0
    if (
      !local ||
      (c.wordStarts && c.wordStarts[Math.max(0, from - offset)] < clip.start) ||
      offset + skip > Math.max(from, offset) ||
      offset + skip + tokens(local.text).length < Math.min(offset + count, from + words.length)
    )
      return { step, issue: 'OUTSIDE_CUT' }
    const spans = highlights(local, 1)
    const relative = from - offset - skip
    const span = spans[relative + focus]
    if (spans[relative]) result.from = clip.start + spans[relative].start
    if (span) {
      result.at = clip.start + span.start
      result.timed = !!local.wordStarts
    }
    const last = spans[relative + words.length - 1]
    if (last) result.until = clip.start + last.end
    offset += count
  }
  // A source envelope can contain holes. Every quoted word must survive in playback order.
  if (clip.segments?.length && result.from !== undefined && result.until !== undefined) {
    const retained = clipSegments(clip)
    let lastOut = -1
    let index = 0
    for (let i = step.cue; index < from + words.length && i < cues.length; i++) {
      const c = cues[i]
      for (const word of highlights(c, 1)) {
        const pos = index++
        if (pos < from || pos >= from + words.length) continue
        const seg = segmentAtSource(clip, word.start)
        if (!seg) return { step, issue: 'OUTSIDE_CUT' }
        const speed = seg.speed ?? 1
        const out = seg.outStart + Math.round((word.start - seg.start) / speed)
        if (out < lastOut) return { step, issue: 'OUTSIDE_CUT' }
        // Adjacent segments are legal when they preserve the original word.
        let until = seg.end
        for (let j = seg.index + 1; until < word.end && retained[j]?.start === until; j++)
          until = retained[j].end
        if (until < word.end) return { step, issue: 'OUTSIDE_CUT' }
        lastOut = out + Math.round((word.end - word.start) / speed)
      }
    }
  }
  return result.from !== undefined && result.at !== undefined && result.until !== undefined
    ? result
    : missing
}

// Virtual effects keep the manual timeline intact when a reviewer mutes a step.
export function direct(clip: Edit, cues: Cue[]): { edit: Playback; marks: Mark[] } {
  if (!clip.direction) return { edit: clip, marks: [] }
  const pins: NonNullable<Playback['pins']> = []
  const beats = [...(clip.zoomBeats ?? [])]
  const inserts = [...(clip.inserts ?? [])]
  const hookTimes = hookSoundTimes(clip)
  let previous = -1
  const marks = clip.direction.steps.map((step) => {
    const mark = anchor(clip, cues, step)
    const at = mark.at
    if (at === undefined || step.disabled) return mark
    const segment = segmentAtSource(clip, at)
    const out = sourceToOutput(clip, at)
    if (!segment || out === undefined) return { step, issue: 'OUTSIDE_CUT' as const }
    if (out <= previous) return { ...mark, issue: 'UNORDERED_STEPS' as const }
    previous = out
    const conflict: Mark = { ...mark, issue: 'EFFECT_CONFLICT' }
    if (step.emphasis && clip.style !== 'karaoke') return conflict
    const start = at - 420000
    const end = Math.min(
      at + 1220000,
      clip.holdAt !== undefined && clip.holdAt >= segment.start ? clip.holdAt : segment.end,
      segment.end,
      clip.shots?.find((s) => !s.smooth && s.at > start)?.at ?? clip.end,
    )
    if (
      step.zoom &&
      (step.insert ||
        start < segment.start ||
        end - start < 1260000 ||
        beats.length >= maxBeats ||
        (clip.zoom ?? 100) + step.zoom > 130 ||
        [...beats, ...inserts].some((b) => b.at < end && b.at + b.duration > start))
    )
      return conflict
    if (
      step.insert &&
      (inserts.length >= maxInserts ||
        at + step.insert.duration > segment.end ||
        [...beats, ...inserts].some(
          (b) => b.at < at + step.insert!.duration && b.at + b.duration > at,
        ))
    )
      return conflict
    if (step.sound) {
      const onset = out - soundLeadUs(step.sound)
      if (
        onset < 0 ||
        onset + soundDurationUs(step.sound) > clipDuration(clip) ||
        hookTimes.some((h) => Math.abs(onset - h) < 900000) ||
        pins.filter((p) => p.sound).length >= 12 ||
        pins.some((p) => p.sound && Math.abs(out - sourceToOutput(clip, p.at)!) < 1500000)
      )
        return conflict
    }
    if (step.zoom) beats.push({ at: start, amount: step.zoom, duration: end - start })
    if (step.insert) inserts.push({ ...step.insert, at })
    if (step.emphasis || step.sound) pins.push({ at, emphasis: step.emphasis, sound: step.sound })
    return mark
  })
  return {
    marks,
    edit: {
      ...clip,
      pins,
      zoomBeats: beats.sort((a, b) => a.at - b.at),
      inserts: inserts.sort((a, b) => a.at - b.at),
    },
  }
}

// Use the final retained microsecond for an exclusive end at a reordered boundary.
export function outputMarks(clip: Edit, marks: Mark[]) {
  return marks.map((mark) => {
    const { at, from, until } = mark
    const end = until === undefined ? undefined : sourceToOutput(clip, until - 1)
    return {
      ...mark,
      outputUs: at === undefined ? undefined : sourceToOutput(clip, at),
      outputStart: from === undefined ? undefined : sourceToOutput(clip, from),
      outputEnd: end === undefined ? undefined : end + 1,
    }
  })
}

export function brief(p: Project, index: number) {
  const clip = p.clips[index]
  if (!clip) throw Error('INVALID_CLIP')
  const first = p.cues.findIndex((c) => c.end > clip.start)
  const last = p.cues.findLastIndex((c) => c.start < clip.end)
  const empty = first < 0 || last < first
  const from = Math.max(0, first - 2)
  return {
    source: p.id,
    version: p.version,
    index,
    campaign: p.campaign,
    clip,
    timebase: 'source microseconds',
    first: empty ? null : first,
    last: empty ? null : last,
    transcript: empty ? [] : p.cues.slice(from, last + 3).map((c, i) => ({ cue: from + i, ...c })),
  }
}
