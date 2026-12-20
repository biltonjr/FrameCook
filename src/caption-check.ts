import { highlights, type Cue } from './captions.ts'
import type { Edit } from './model.ts'
import { SECOND } from './time.ts'

// Editorial prompts on the final audio clock. A clean report cannot verify speech.
export function captionCheck(clip: Edit, track: Cue[]) {
  if (clip.style === 'off' || !track.length) return null
  const karaoke = clip.style === 'karaoke'
  const window = karaoke ? (clip.wordWindow ?? 4) : null
  const warnings = new Map<string, { start: number; end: number; count: number; peak: number }>()
  function warn(code: string, cue: Cue, value: number) {
    const prev = warnings.get(code)
    if (prev && prev.peak >= value) prev.count++
    else
      warnings.set(code, {
        start: cue.start,
        end: cue.end,
        count: (prev?.count ?? 0) + 1,
        peak: value,
      })
  }
  let maxVisibleWords = 0
  for (const c of track) {
    const words = c.text.trim().split(/\s+/).length
    const visible =
      window === 4
        ? Math.max(...highlights(c, 4).map((s) => s.words.length))
        : Math.min(words, window ?? words)
    maxVisibleWords = Math.max(maxVisibleWords, visible)
    if (!karaoke && clip.wordWindow && words > clip.wordWindow)
      warn('CAPTION_WINDOW_IGNORED', c, words)
    if (!karaoke && clip.captionTheme === 'highlight') warn('INACTIVE_HIGHLIGHT', c, words)
    if (visible > 4) warn('DENSE_CAPTION', c, visible)
    if (karaoke && !c.wordStarts && words > 1) warn('ESTIMATED_ONSETS', c, words)
    const cps = (Array.from(c.text.trim()).length * SECOND) / (c.end - c.start)
    if (cps > 20) warn('FAST_CAPTION', c, Math.ceil(cps))
  }
  return {
    timebase: 'clip microseconds',
    maxVisibleWords,
    activeBackground: karaoke && clip.captionTheme === 'highlight',
    warnings: [...warnings].map(([code, data]) => ({ code, ...data })),
  }
}
