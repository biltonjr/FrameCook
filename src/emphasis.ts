import { highlights, within, type Cue } from './captions.ts'
import type { Edit } from './model.ts'
import { audioSegments, outputToSource, sourceToOutput } from './segments.ts'

export const captionMotions = ['still', 'keys', 'all'] as const
function token(word: string) {
  return word
    .normalize('NFC')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}
const ignored = new Set(
  'para como pero porque desde este esta estos estas esto eso esas todo toda unos unas sobre cuando donde también entonces normalmente generalmente realmente basically usually actually vamos tienes puede pueden estamos with your then this that there they from when have'.split(
    ' ',
  ),
)

// Use the same trimmed word clock as the karaoke exporter. Source and output times stay linked.
export function wordHits(clip: Edit, track: Cue[]) {
  return audioSegments(clip)
    .flatMap((seg) => {
      const speed = seg.speed ?? 1
      return within(track, seg.start, seg.end).flatMap((c) =>
        highlights(c, 1).map((s) => {
          const outAt = seg.outStart + Math.round(s.start / speed)
          const outEnd = seg.outStart + Math.round(s.end / speed)
          // Keyword zooms and editor seeks target the visible shot, even for borrowed speech.
          const shot = clip.sourceAudio?.length ? outputToSource(clip, outAt) : undefined
          const at = shot?.source ?? seg.start + s.start
          return {
            at,
            end: shot
              ? Math.min(
                  shot.segment.end,
                  at + Math.round((outEnd - outAt) * (shot.segment.speed ?? 1)),
                )
              : seg.start + s.end,
            outAt,
            outEnd,
            key: token(s.words[0]),
            timed: !!c.wordStarts,
          }
        }),
      )
    })
    .filter((s) => s.key && s.end > s.at)
}

export function suggestKeys(clip: Edit, track: Cue[]) {
  const title = new Set(clip.hook.split(/\s+/).map(token))
  const scores = new Map<string, number>()
  for (const { key } of wordHits(clip, track)) {
    const number = /\d/.test(key)
    if ((key.length < 4 && !number) || key.length > 36 || ignored.has(key)) continue
    const score = (title.has(key) ? 6 : 0) + (number ? 4 : 0) + Math.min(key.length, 10) / 5
    scores.set(key, (scores.get(key) ?? score) + 1)
  }
  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([key]) => key)
}
export function focused(clip: Edit, word: string) {
  const key = token(word)
  return !!key && !!clip.keywords?.some((w) => token(w) === key)
}

type Span = ReturnType<typeof highlights>[number]
export function wordEffect(clip: import('./direction.ts').Playback, span: Span) {
  const word = span.words[span.active]
  const marked =
    focused(clip, word) ||
    !!clip.pins?.some((p) => p.emphasis && sourceToOutput(clip, p.at) === span.start)
  const enabled = clip.captionMotion === 'all' || (clip.captionMotion === 'keys' && marked)
  const duration = Math.floor((span.end - span.start) / 1000)
  const rise = Math.min(74, Math.floor(duration * 0.3))
  const settle = Math.min(175, Math.floor(duration * 0.82))
  const peak = marked ? 116 : 106
  return {
    text: marked ? word.toUpperCase() : word,
    peak,
    rise,
    settle,
    animate: enabled && duration >= 100,
    marked,
  }
}

export function wordScale(effect: ReturnType<typeof wordEffect>, us: number) {
  if (!effect.animate) return 1
  const { peak, rise, settle } = effect
  const ms = Math.max(0, us / 1000)
  const scale =
    ms < rise
      ? 96 + ((peak - 96) * ms) / rise
      : peak - (peak - 100) * Math.min(1, (ms - rise) / (settle - rise))
  return scale / 100
}
