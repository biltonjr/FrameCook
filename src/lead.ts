import { trimInserts, maxInserts, type Cutaway } from './cutaways.ts'
import { within, type Cue } from './captions.ts'
import { panAt, type Edit } from './model.ts'
import { SECOND } from './time.ts'
import { zoomSpans } from './zoom.ts'

export function leadChoices(clip: Edit, cues: Cue[]) {
  return cues.filter((c) => c.start >= clip.start && c.end <= clip.end)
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
  return [
    { start, end },
    { start: clip.start, end: start },
    { start: end, end: clip.end },
  ]
}

export function reorder(clip: Edit, cues: Cue[], parts: { start: number; end: number }[]) {
  const track: Cue[] = []
  const shots: NonNullable<Edit['shots']> = []
  const beats: NonNullable<Edit['zoomBeats']> = []
  const inserts: Cutaway[] = []
  let cursor = 0
  for (const { start, end } of parts) {
    const delta = cursor - start
    for (const item of trimInserts(clip.inserts, start, end))
      inserts.push({ ...item, at: item.at + delta })
    const x = panAt(clip, start)
    if (cursor) shots.push({ at: cursor, x })
    for (const s of clip.shots ?? [])
      if (s.at > start && s.at < end) shots.push({ ...s, at: s.at + delta })
    const next = clip.shots?.find((s) => s.at >= end)
    if (
      next?.smooth &&
      next.at < clip.end &&
      end - start > 1 &&
      (!shots.length || shots.at(-1)!.at < cursor + end - start - 1)
    )
      shots.push({ at: end - 1 + delta, x: panAt(clip, end - 1), smooth: true })
    for (const s of zoomSpans(clip)) {
      if (s.at >= start && s.at < end && Math.min(end, s.end) - s.at >= 500000)
        beats.push({ at: s.at + delta, duration: Math.min(end, s.end) - s.at, amount: s.amount })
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
    x: panAt(clip, parts[0].start),
    shots,
    zoomBeats: beats,
    inserts: inserts.length ? inserts : undefined,
    hookStyle: 'off',
    holdAt:
      clip.holdAt !== undefined && clip.holdAt >= parts.at(-1)!.start
        ? clip.holdAt - clip.start
        : undefined,
  }
  return { clip: variant, cues: track }
}
