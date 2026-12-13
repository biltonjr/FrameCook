import type { Project } from './model.ts'
import { SECOND } from './time.ts'

export type Signal = 'question' | 'example' | 'contrast' | 'pause' | 'topic' | 'estimate'
export type Moment = {
  start: number
  end: number
  first: number
  last: number
  text: string
  before: string
  after: string
  signals: Signal[]
  overlaps: number[]
}
type Unit = {
  first: number
  last: number
  start: number
  end: number
  text: string
  closed: boolean
}
const stop = /[.!?…]["'»”)]*$/u
const clean = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const keywords = (s: string) =>
  new Set(
    clean(s)
      .split(' ')
      .filter((v) => v.length > 4),
  )
const intersects = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end && a.end > b.start

// A sentence break inside an unmarked cue has no reliable timestamp.
function phrases(p: Project) {
  const out: Unit[] = []
  let phrase: Unit | undefined
  for (const [i, c] of p.cues.entries()) {
    const words = c.wordStarts ? c.text.split(/\s+/) : [c.text]
    for (const [j, text] of words.entries()) {
      const start = c.wordStarts?.[j] ?? c.start,
        end = c.wordStarts?.[j + 1] ?? c.end
      if (
        !phrase ||
        phrase.closed ||
        start - phrase.end >= 420000 ||
        (j === 0 && start - phrase.start >= 7 * SECOND)
      ) {
        phrase = { first: i, last: i, start, end, text, closed: false }
        out.push(phrase)
      } else {
        phrase.text += ' ' + text
        phrase.last = i
        phrase.end = end
      }
      phrase.closed = stop.test(text) && !/(?:\bMr|\bDr|\bSr|\bSra|\betc)\.$/i.test(text)
    }
  }
  return out
}

function repeated(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return false
  let common = 0
  for (const word of a) if (b.has(word)) common++
  return common / Math.min(a.size, b.size) > 0.72
}

// Rank audition points using observable language and timing, never predicted views.
export function moments(p: Project, limit = 8, focus = '', exclude = false): Moment[] {
  const units = phrases(p)
  const max = Math.min(60, p.campaign?.maxSeconds ?? 48) * SECOND
  const min = Math.max(0.5, p.campaign?.minSeconds ?? Math.min(16, max / SECOND)) * SECOND
  const target = Math.min(max, Math.max(min, 32 * SECOND))
  const query = clean(focus)
  const normalized = units.map((u) => clean(u.text))
  const ad =
    /\b(suscribete|patrocinador|sponsor|subscribe|codigo de descuento|en la descripcion|hasta el proximo|gracias por venir|thank you for watching|nos vemos en el siguiente)\b/
  const pool: { score: number; a: number; b: number; signals: Signal[] }[] = []
  for (const [a, u] of units.entries()) {
    const prev = units[a - 1]
    const pause = prev && u.start - prev.end >= 420000
    const soft = prev && !prev.closed && !pause
    let text = '',
      norm = '',
      best = -Infinity
    let choice: (typeof pool)[number] | undefined
    for (let b = a; b < Math.min(a + 40, units.length); b++) {
      const v = units[b],
        length = v.end - u.start
      if (length > max || (b > a && v.start - units[b - 1].end > 2 * SECOND)) break
      text += (b > a ? ' ' : '') + v.text
      norm += (b > a ? ' ' : '') + normalized[b]
      if (text.length > 3500) break
      if (length < min || text.length < 35) continue
      if (exclude && p.clips.some((c) => intersects({ start: u.start, end: v.end }, c))) break
      if (ad.test(norm)) break
      if (query && !norm.includes(query)) continue
      const signals: Signal[] = []
      let score = 4 - Math.abs(length - target) / (8 * SECOND)
      if (query) signals.push('topic')
      if (pause) {
        signals.push('pause')
        score += 1
      }
      if (/[¿?]/.test(text.slice(0, 95))) {
        signals.push('question')
        score += 2
      }
      if (/\b(por ejemplo|imagina|supongamos|for example|imagine|\d+)\b/.test(norm)) {
        signals.push('example')
        score += 2
      }
      if (
        /\b(pero|en cambio|por eso|la clave|el problema|sin embargo|instead|however|but|the problem)\b/.test(
          norm,
        )
      ) {
        signals.push('contrast')
        score += 2
      }
      if (soft || !v.closed) signals.push('estimate')
      if (soft) score -= 3
      if (!v.closed) score -= 3
      if (/[¿?]/.test(text) && /\?["”]?$/u.test(text)) score -= 2
      if (/^(y |pero |eso |entonces |bueno |eh |si si |o sea |and |so |that )/.test(norm))
        score -= 2
      if (
        /^(no |si quieres |el problema |cuando |como |por que |que pasa |why |how |if you )/.test(
          norm,
        )
      )
        score += 2
      if (score > best) {
        best = score
        choice = { score, a, b, signals }
      }
    }
    if (choice) pool.push(choice)
  }
  const results: Moment[] = [],
    seen: Set<string>[] = []
  for (const { a, b, signals } of pool.sort((x, y) => y.score - x.score || x.a - y.a)) {
    const { first, start } = units[a],
      { last, end } = units[b]
    if (results.some((m) => intersects({ start, end }, m))) continue
    const text = units
      .slice(a, b + 1)
      .map((v) => v.text)
      .join(' ')
    const words = keywords(text)
    if (seen.some((s) => repeated(words, s)) || results.some((r) => clean(r.text) === clean(text)))
      continue
    results.push({
      first,
      last,
      start,
      end,
      text,
      signals,
      before: units[a - 1]?.text ?? '',
      after: units[b + 1]?.text ?? '',
      overlaps: p.clips.flatMap((c, i) => (intersects({ start, end }, c) ? [i] : [])),
    })
    seen.push(words)
    if (results.length >= limit) break
  }
  return results
}
