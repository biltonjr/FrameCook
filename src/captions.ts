import { clock, SECOND } from './time.ts'
export type Cue = { start: number; end: number; text: string; wordStarts?: number[] }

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

// A phrase-level SRT gives no word timings. Weight by word length and
// punctuation, keeping adjacent events on the same source clock.
export function highlights(cue: Cue, windowSize: 1 | 2 | 4 = 4) {
  const words = cue.text.trim().split(/\s+/)
  const weights = words.map((word) => Math.sqrt(word.length) + (/[.!?,…]$/.test(word) ? 0.7 : 0))
  const total = weights.reduce((a, b) => a + b, 0)
  const size = Math.ceil(words.length / Math.ceil(words.length / 4))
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
    const offset = Math.floor(i / size) * size
    return { start, end, words: words.slice(offset, offset + size), active: i - offset }
  })
}
