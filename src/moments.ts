import type { Project } from './model.ts'
import { overlapUs } from './segments.ts'
import { SECOND } from './time.ts'

export type Signal =
  | 'question'
  | 'example'
  | 'contrast'
  | 'pause'
  | 'topic'
  | 'estimate'
  | 'scene_cut'
  | 'visual_activity'
  | 'audio_peak'

export interface MediaSignals {
  cuts: number[]
  visual: { start: number; end: number; score: number }[]
  audio: { start: number; end: number; peak: number }[]
}

export type Moment = {
  start: number
  end: number
  first: number
  last: number
  text: string
  payoff: string
  takeaway: string
  before: string
  after: string
  signals: Signal[]
  overlaps: number[]
  media?: { cuts: number; visualPeak: number; audioPeak: number }
}
export type RejectedDuplicate = {
  start: number
  end: number
  payoff: string
  reason: 'DUPLICATE_IDEA'
  duplicateOf: number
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
const stopWords = new Set(
  'sobre porque donde cuando desde hasta entre mientras entonces tambien siempre nunca todos todas estas estos estan tiene tienen puede pueden hacer forma parte cosas mucho mucha ahora despues antes about where which there their these those would could should because really going think'.split(
    ' ',
  ),
)
const keywords = (s: string) =>
  new Set(
    clean(s)
      .split(' ')
      .filter((v) => v.length > 4 && !stopWords.has(v)),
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
  return common / Math.min(a.size, b.size) >= 0.55
}

function extractPayoff(parts: Unit[]) {
  const last = parts.at(-1)?.text.trim() ?? ''
  const sentences = last.split(/(?<=[.!?…])\s+/).filter(Boolean)
  return sentences.at(-1) ?? last
}

// Rank audition points using observable language, timing and optional media activity, never predicted views.
export function scoutReport(
  p: Project,
  limit = 8,
  focus = '',
  exclude = false,
  media?: MediaSignals,
): { moments: Moment[]; rejectedDuplicates: RejectedDuplicate[] } {
  const units = phrases(p)
  const max = Math.min(60, p.campaign?.maxSeconds ?? 48) * SECOND
  const min = Math.max(0.5, p.campaign?.minSeconds ?? Math.min(16, max / SECOND)) * SECOND
  const target = Math.min(max, Math.max(min, 32 * SECOND))
  const query = clean(focus)
  const normalized = units.map((u) => clean(u.text))
  const ad =
    /\b(suscribete|patrocinador|sponsor|subscribe|codigo de descuento|en la descripcion|hasta el proximo|gracias por venir|thank you for watching|nos vemos en el siguiente)\b/
  const pool: {
    score: number
    a: number
    b: number
    signals: Signal[]
    mediaSummary?: { cuts: number; visualPeak: number; audioPeak: number }
  }[] = []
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
      if (exclude && p.clips.some((c) => overlapUs({ start: u.start, end: v.end }, c).total > 0))
        break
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
      let mediaSummary: { cuts: number; visualPeak: number; audioPeak: number } | undefined
      if (media) {
        const cuts = media.cuts.filter((t) => t > u.start && t < v.end).length
        const visualPeak = Math.max(
          0,
          ...media.visual
            .filter((w) => intersects({ start: u.start, end: v.end }, w))
            .map((w) => w.score),
        )
        const audioPeak = Math.max(
          0,
          ...media.audio
            .filter((w) => intersects({ start: u.start, end: v.end }, w))
            .map((w) => w.peak),
        )
        mediaSummary = {
          cuts,
          visualPeak: Number(visualPeak.toFixed(1)),
          audioPeak: Number(audioPeak.toFixed(1)),
        }
        if (cuts > 0) {
          signals.push('scene_cut')
          score += Math.min(1.5, cuts * 0.5)
        }
        if (visualPeak >= 12) {
          signals.push('visual_activity')
          score += 1.2
        }
        if (audioPeak >= 70) {
          signals.push('audio_peak')
          score += 1
        }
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
        choice = { score, a, b, signals, mediaSummary }
      }
    }
    if (choice) pool.push(choice)
  }
  const results: Moment[] = [],
    seen: { words: Set<string>; payoff: string }[] = [],
    rejectedDuplicates: RejectedDuplicate[] = []
  for (const { a, b, signals, mediaSummary } of pool.sort(
    (x, y) => y.score - x.score || x.a - y.a,
  )) {
    const { first, start } = units[a],
      { last, end } = units[b]
    if (results.some((m) => intersects({ start, end }, m))) continue
    const slice = units.slice(a, b + 1)
    const text = slice.map((v) => v.text).join(' ')
    const payoff = extractPayoff(slice)
    const words = keywords(text)
    const cleanPayoff = clean(payoff)
    const dupIndex = seen.findIndex(
      (s, i) =>
        repeated(words, s.words) ||
        (cleanPayoff.length >= 16 && s.payoff === cleanPayoff) ||
        clean(results[i].text) === clean(text),
    )
    if (dupIndex >= 0) {
      rejectedDuplicates.push({
        start,
        end,
        payoff,
        reason: 'DUPLICATE_IDEA',
        duplicateOf: dupIndex,
      })
      continue
    }
    const takeaway =
      payoff.length > 140 ? payoff.slice(0, 137).replace(/\s+\S*$/, '') + '…' : payoff
    results.push({
      first,
      last,
      start,
      end,
      text,
      payoff,
      takeaway,
      signals,
      before: units[a - 1]?.text ?? '',
      after: units[b + 1]?.text ?? '',
      overlaps: p.clips.flatMap((c, i) => (overlapUs({ start, end }, c).total > 0 ? [i] : [])),
      ...(mediaSummary ? { media: mediaSummary } : {}),
    })
    seen.push({ words, payoff: cleanPayoff })
    if (results.length >= limit) break
  }
  return { moments: results, rejectedDuplicates }
}

export function moments(
  p: Project,
  limit = 8,
  focus = '',
  exclude = false,
  media?: MediaSignals,
): Moment[] {
  return scoutReport(p, limit, focus, exclude, media).moments
}
