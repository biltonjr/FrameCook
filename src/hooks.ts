import type { Edit } from './model.ts'
import { clipDuration } from './segments.ts'
import { SECOND } from './time.ts'

export const hookStyles = ['classic', 'card', 'split', 'off'] as const
export const hookDefault = 3 * SECOND

export function hookTop(clip: Edit) {
  return clip.hookTop === undefined
    ? clip.layout === 'split-photo'
      ? 864
      : clip.captionBand
        ? 68
        : 180
    : Math.round(19.2 * clip.hookTop)
}

// A line break gives the editor control over the reveal. Otherwise balance by text length.
function split(text: string) {
  const [first, ...rest] = text.split(/\r?\n+/)
  if (rest.length) return [first, rest.join(' ')]
  const spaces = [...text.matchAll(/\s+/g)]
  if (!spaces.length) return [text]
  const middle = text.length / 2
  const pivot = spaces.reduce((a, b) =>
    Math.abs(b.index - middle) < Math.abs(a.index - middle) ? b : a,
  ).index
  return [text.slice(0, pivot), text.slice(pivot)]
}

export function hookSpans(clip: Edit) {
  const text = clip.hook.trim()
  const style = clip.hookStyle ?? 'classic'
  if (!text || style === 'off') return []
  const end = Math.min(clipDuration(clip), clip.hookDuration ?? hookDefault)
  const parts = style === 'split' ? split(text) : [text]
  const pivot = Math.round(end / 20000) * 10000 // ASS uses centiseconds
  return parts.map(
    (part, i) =>
      ({
        text: part.trim().replace(/\s+/g, ' '),
        start: i ? pivot : 0,
        end: i === parts.length - 1 ? end : pivot,
        look: style === 'split' ? (i ? 'accent' : 'classic') : style,
      }) as const,
  )
}

// All motion runs from the current phrase, including after a seek or a split.
export const hookMotions = ['still', 'fade', 'rise', 'pop'] as const
type Phrase = Pick<Edit, 'start' | 'end'>
export function hookMotion(clip: Edit, phrase: Phrase) {
  const kind = clip.hookMotion ?? 'still'
  const ms = Math.min(210, Math.floor((phrase.end - phrase.start) / 3000))
  return {
    ms,
    scale: kind === 'pop' ? 90 : 100,
    shift: kind === 'rise' ? 44 : 0,
    alpha: kind === 'fade' ? 168 : 0,
  }
}

export function hookFrame(clip: Edit, phrase: Phrase, elapsed: number) {
  const { ms, scale, shift, alpha } = hookMotion(clip, phrase)
  const left = 1 - Math.min(1, Math.max(0, (elapsed - phrase.start) / (ms * 1000)))
  return {
    top: (hookTop(clip) + shift * left) / 19.2 + '%',
    opacity: 1 - (alpha / 255) * left,
    transform: 'scale(' + (1 - ((100 - scale) * left) / 100) + ')',
    transformOrigin: 'center top',
  }
}
