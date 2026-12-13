import { clock, SECOND } from './time.ts'
export const timingSources = ['vtt', 'aligned', 'estimated', 'manual'] as const
export type TimingSource = (typeof timingSources)[number]
export type Cue = {
  start: number
  end: number
  text: string
  wordStarts?: number[]
  timingSource?: TimingSource
}
export function cueSource(cue: Cue): TimingSource {
  return cue.timingSource ?? (cue.wordStarts ? 'vtt' : 'estimated')
}
export interface CueGap {
  start: number
  end: number
  position: 'opening' | 'internal' | 'closing'
  reason: 'UNCAPTIONED_GAP'
}

function readTime(value: string) {
  const match = /^(?:(\d+):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(value)
  if (!match) throw Error('INVALID_TIME')
  return (
    (+match[2] * 60 + +match[3] + Number(match[1] || 0) * 3600) * SECOND + Number(match[4]) * 1000
  )
}

export function parseCaptions(raw: string, duration: number, offset = 0): Cue[] {
  const input = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  const vtt = input.startsWith('WEBVTT')
  const cues: Cue[] = []
  let lastLine = ''
  for (const group of input.split(vtt ? /\n{2,}/ : /\n[ \t]*\n/)) {
    const lines = group.trim().split('\n')
    if (vtt && /^(WEBVTT|STYLE|REGION|NOTE)\b/.test(lines[0])) continue
    if (!lines[0].includes('-->')) lines.shift()
    const match = /^(\S+)\s+-->\s+(\S+)/.exec(lines.shift() || '')
    if (!match) throw Error('INVALID_SUBTITLES')
    const start = readTime(match[1]) + offset,
      end = readTime(match[2]) + offset
    if (end <= start) throw Error('INVALID_TIME')
    const parts = lines
      .map((raw) => ({
        raw,
        plain: raw
          .replace(/<[^>]*>/g, '')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .trim(),
      }))
      .filter((l) => l.plain)
    // YouTube VTT repeats the last displayed line before the next phrase.
    if (vtt && parts[0]?.plain === lastLine && (parts.length > 1 || end - start < 100000))
      parts.shift()
    if (!parts.length) continue
    lastLine = parts.at(-1)!.plain
    if (end <= 0 || start >= duration) continue
    const text = parts
      .map((l) => l.plain)
      .join(' ')
      .replace(/\s+/g, ' ')
    const cue: Cue = { start, end, text }
    if (vtt) {
      const starts = [start]
      const raw = parts.map((l) => l.raw).join(' ')
      for (const match of raw.matchAll(/<((?:\d+:)?[0-5]\d:[0-5]\d\.\d{3})>/g)) {
        starts.push(readTime(match[1]) + offset)
      }
      if (starts.length > 1 && validStarts(cue, starts)) cue.wordStarts = starts
    }
    const prev = cues.at(-1)
    if (prev && start < prev.start) throw Error('UNSORTED_CUES')
    if (prev && start < prev.end) prev.end = Math.max(start, prev.start)
    cues.push(cue)
  }
  const valid = cues.filter((c) => c.end > c.start)
  if (!valid.length) throw Error('EMPTY_TRANSCRIPT')
  return within(valid, 0, duration)
}

export function validStarts(cue: Cue, starts: number[]) {
  return (
    starts.length === cue.text.trim().split(/\s+/).length &&
    starts[0] === cue.start &&
    starts.every((time, i) => time < cue.end && (!i || time > starts[i - 1]))
  )
}

// Cut timed words on the source clock, then translate into clip time.
// In particular, never stretch surviving words over a shortened interval.
export function within(cues: Cue[], start: number, end: number): Cue[] {
  return cues
    .filter((c) => c.start < end && c.end > start)
    .map((c) => {
      const local: Cue = {
        start: Math.max(start, c.start) - start,
        end: Math.min(end, c.end) - start,
        text: c.text,
        ...(c.timingSource ? { timingSource: c.timingSource } : {}),
      }
      if (c.wordStarts) {
        const first = Math.max(
          0,
          c.wordStarts.findLastIndex((t) => t <= start),
        )
        const stop = c.wordStarts.findIndex((t) => t >= Math.min(end, c.end))
        const limit = stop < 0 ? undefined : stop
        local.text = c.text.split(/\s+/).slice(first, limit).join(' ')
        local.wordStarts = c.wordStarts.slice(first, limit).map((t) => Math.max(0, t - start))
      }
      return local
    })
}
function srtTime(t: number) {
  const time = clock(t, true).replace('.', ',')
  return time.length === 9 ? '00:' + time : time
}
export function srt(cues: Cue[]) {
  return cues
    .map((c, i) => [i + 1, srtTime(c.start) + ' --> ' + srtTime(c.end), c.text, ''].join('\n'))
    .join('\n')
}

const figureToken = /^[$€£]?\d+(?:[.,]\d+)?$/u
const unitToken =
  /^(?:%|°c|°f|km\/h|m\/s|mph|km|cm|mm|m|kg|g|mg|lb|l|ml|ms|s|min|h|fps|hz|khz|db|dbfs|lufs|mb|gb|tb|usd|eur)[.,!?;:…]*$/iu

export function isFigureUnit(word: string, next?: string) {
  return !!next && figureToken.test(word) && unitToken.test(next)
}

export function figureUnits(text: string) {
  const words = text.trim().split(/\s+/)
  const out: string[] = []
  for (let i = 0; i < words.length; i++) {
    if (isFigureUnit(words[i], words[i + 1])) out.push(words[i] + ' ' + words[i + 1])
  }
  return out
}

// Mark uncaptioned spans for audio verification without assuming speech is missing.
export function cueGaps(cues: Cue[], start: number, end: number, minGap = SECOND): CueGap[] {
  if (end <= start) return []
  const inside = cues.filter((c) => c.end > start && c.start < end)
  if (!inside.length)
    return end - start >= minGap
      ? [{ start, end, position: 'opening', reason: 'UNCAPTIONED_GAP' }]
      : []
  const gaps: CueGap[] = []
  if (inside[0].start - start >= minGap)
    gaps.push({ start, end: inside[0].start, position: 'opening', reason: 'UNCAPTIONED_GAP' })
  for (let i = 1; i < inside.length; i++) {
    if (inside[i].start - inside[i - 1].end >= minGap)
      gaps.push({
        start: inside[i - 1].end,
        end: inside[i].start,
        position: 'internal',
        reason: 'UNCAPTIONED_GAP',
      })
  }
  const tail = inside.at(-1)!
  if (end - tail.end >= minGap)
    gaps.push({ start: tail.end, end, position: 'closing', reason: 'UNCAPTIONED_GAP' })
  return gaps
}

// A phrase-level SRT gives no word timings. Weight by word length and
// punctuation, keeping adjacent events on the same source clock.
export function highlights(cue: Cue, windowSize: 1 | 2 | 4 = 4) {
  const words = cue.text.trim().split(/\s+/)
  const weights = words.map((word) => Math.sqrt(word.length) + (/[.!?,…]$/.test(word) ? 0.7 : 0))
  const total = weights.reduce((a, b) => a + b, 0)
  const size = Math.ceil(words.length / Math.ceil(words.length / 4))
  // Keep figure + unit pairs together in grouped 4-word windows.
  const groups: [number, number][] = []
  if (windowSize === 4) {
    let i = 0
    while (i < words.length) {
      let next = Math.min(words.length, i + size)
      if (next < words.length && next - i > 1 && isFigureUnit(words[next - 1], words[next]))
        next -= 1
      groups.push([i, next])
      i = next
    }
  }
  let weight = 0
  const time = () => cue.start + Math.round(((cue.end - cue.start) * weight) / total)
  return words.map((_, i) => {
    const start = cue.wordStarts?.[i] ?? time()
    weight += weights[i]
    const end = cue.wordStarts?.[i + 1] ?? (i === words.length - 1 ? cue.end : time())
    // Short windows reveal only words whose onsets have passed.
    if (windowSize < 4) {
      const from = Math.max(0, i + 1 - windowSize)
      return { start, end, words: words.slice(from, i + 1), active: i - from }
    }
    const [from, to] = groups.find(([a, b]) => i >= a && i < b)!
    return { start, end, words: words.slice(from, to), active: i - from }
  })
}

export function nudgeWordStart(cue: Cue, index: number, deltaUs: number): Cue | undefined {
  const words = cue.text.trim().split(/\s+/)
  if (index <= 0 || index >= words.length) return
  const starts = cue.wordStarts ? [...cue.wordStarts] : highlights(cue, 1).map((h) => h.start)
  if (!validStarts(cue, starts)) return
  const lo = starts[index - 1] + 1
  const hi = (starts[index + 1] ?? cue.end) - 1
  if (lo > hi) return
  starts[index] = Math.max(lo, Math.min(hi, Math.round(starts[index] + deltaUs)))
  return validStarts(cue, starts)
    ? { ...cue, wordStarts: starts, timingSource: 'manual' }
    : undefined
}
