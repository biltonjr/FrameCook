import type { Project } from './model.ts'

// Provide evidence for editorial review, leaving the recommendation to a person or agent.
export function review(p: Project, index: number) {
  const clip = p.clips[index]
  if (!clip) throw Error('INVALID_CLIP')
  const { start, end, hook } = clip
  const cues = p.cues.filter((c) => c.end > start && c.start < end)
  const first = cues.at(0)
  const last = cues.at(-1)
  const flags: string[] = []
  if (!cues.length) flags.push('NO_TRANSCRIPT')
  if (first && first.start < start) flags.push('PARTIAL_FIRST_CUE')
  if (last && last.end > end) flags.push('PARTIAL_LAST_CUE')
  if (first && first.start - start > 1e6) flags.push('CHECK_OPENING_GAP')
  if (last && end - last.end > 1e6) flags.push('CHECK_ENDING_GAP')
  const related = p.clips.flatMap((other, i) => {
    if (i === index) return []
    const overlap = Math.max(0, Math.min(end, other.end) - Math.max(start, other.start))
    const repeatedHook =
      !!hook.trim() && hook.trim().toLowerCase() === other.hook.trim().toLowerCase()
    if (!overlap && !repeatedHook) return []
    return [{ index: i, title: other.title, overlap, repeatedHook }]
  })
  return {
    version: p.version,
    index,
    timebase: 'source microseconds',
    title: clip.title,
    start,
    end,
    hook,
    flags,
    related,
    before: p.cues.filter((c) => c.end <= start).slice(-2),
    opening: cues.slice(0, 2),
    closing: cues.slice(-2),
    after: p.cues.filter((c) => c.start >= end).slice(0, 2),
    estimatedWordTiming: clip.style === 'karaoke' && cues.some((c) => !c.wordStarts),
    heldImageFrom: clip.holdAt ?? null,
  }
}
