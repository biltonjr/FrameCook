import { hookSpans } from './hooks.ts'
import type { Edit } from './model.ts'
import { SECOND } from './time.ts'

export const designs = ['marker', 'impact', 'editorial'] as const
export type Design = (typeof designs)[number]
export type Graphics = {
  template: Design
  color: string
  pace: number
  matchCaptions: boolean
  focus?: number
}
export const defaults: Record<Design, Graphics> = {
  marker: { template: 'marker', color: '#ffd364', pace: 1, matchCaptions: true },
  impact: { template: 'impact', color: '#c1fa52', pace: 1.25, matchCaptions: true },
  editorial: { template: 'editorial', color: '#71e1d6', pace: 0.85, matchCaptions: true },
}
export const fps = 30,
  stripHeight = 320,
  stripInset = 20
export const frameAt = (us: number) => Math.floor((us * fps) / SECOND)
export function graphicPlan(c: Edit) {
  const spans = hookSpans(c)
  if (!c.graphics || !spans.length) return
  let offset = 0
  const phrases = spans.map((s) => {
    const words = s.text.split(' ')
    const chosen = (c.graphics!.focus ?? -1) - offset
    offset += words.length
    return {
      words,
      card: s.look === 'card',
      focus: chosen >= 0 && chosen < words.length ? chosen : words.length - 1,
      from: Math.ceil((s.start * fps) / SECOND),
      to: Math.ceil((s.end * fps) / SECOND),
    }
  })
  const { template, color, pace } = c.graphics
  return { template, color, pace, phrases, frames: phrases.at(-1)!.to }
}
export type GraphicPlan = NonNullable<ReturnType<typeof graphicPlan>>
export function captionColor(c: Edit) {
  return c.graphics?.matchCaptions ? c.graphics.color : '#ffd664'
}
export function readableOn(hex: string) {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return r * 0.2126 + g * 0.7152 + b * 0.0722 > 0.2 ? '#10141a' : '#ffffff'
}

export function layoutWords(widths: number[], template: Design) {
  const maxWidth = template === 'editorial' ? 824 : 866
  const target = template === 'impact' ? 96 : template === 'marker' ? 84 : 76
  for (let size = target; size >= 26; size -= 2) {
    const gap = size * (template === 'impact' ? 0.37 : 0.25)
    const lines = [{ width: 0, tokens: [] as { index: number; x: number; w: number }[] }]
    for (const [index, em] of widths.entries()) {
      const w = Math.min(maxWidth, Math.ceil(em * size))
      let line = lines.at(-1)!
      if (line.width && line.width + gap + w > maxWidth) {
        line = { width: 0, tokens: [] }
        lines.push(line)
      }
      const x = line.width ? line.width + gap : 0
      line.tokens.push({ index, x, w })
      line.width = x + w
    }
    const height = size * (template === 'impact' ? 1.32 : 1.18) * lines.length
    if (lines.length === 2 && widths.length <= 4 && size > target * 0.73) continue
    if (
      size === 26 ||
      (lines.length <= 3 && height <= 244 && widths.every((w) => w * size <= maxWidth))
    ) {
      return { size, lines, height, width: Math.max(...lines.map((l) => l.width)) }
    }
  }
  throw Error('INVALID_TITLE')
}
