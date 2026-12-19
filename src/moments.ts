import type { Project } from './model.ts'
import { overlapUs } from './segments.ts'
import { cueGaps } from './captions.ts'
import { vocabularyQuery } from './vocabulary.ts'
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
  coverage?: { videoUs: number; audioUs: number }
  cuts: number[]
  visual: { start: number; end: number; score: number }[]
  audio: { start: number; end: number; peak: number }[]
}

// Keep a bounded, chronological set of leads even if no candidate meets the brief.
// Assign each sample once by onset, so peaks in a busy chapter cannot fill the list.
export function activityMap(media: MediaSignals, range: SignalWindow, limit: number) {
  const width = Math.ceil((range.end - range.start) / (limit * SECOND)) * SECOND
  type Lead = {
    cutUs?: number
    visual?: MediaSignals['visual'][number]
    audio?: MediaSignals['audio'][number]
  }
  const bins: Lead[] = []
  function bin(at: number) {
    return (bins[Math.floor((at - range.start) / width)] ??= {})
  }
  for (const t of media.cuts) bin(t).cutUs ??= t
  for (const sample of media.visual) {
    const lead = bin(sample.start)
    if (!lead.visual || sample.score > lead.visual.score) lead.visual = sample
  }
  for (const sample of media.audio) {
    const lead = bin(sample.start)
    if (!lead.audio || sample.peak > lead.audio.peak) lead.audio = sample
  }
  return bins.filter(Boolean)
}

type SignalWindow = { start: number; end: number }
type MediaSummary = {
  cuts: number
  visualPeak: number
  audioPeak: number
  visualWindow?: SignalWindow
  audioWindow?: SignalWindow
}

export type Moment = {
  start: number
  end: number
  first: number | null
  last: number | null
  uncaptioned?: boolean
  text: string
  payoff: string
  takeaway: string
  before: string
  after: string
  signals: Signal[]
  overlaps: number[]
  media?: MediaSummary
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
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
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

// The scanner emits sorted, non-overlapping samples. Skip earlier samples on long sources.
function lowerBound<T>(items: T[], matches: (x: T) => boolean) {
  let lo = 0,
    hi = items.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (matches(items[mid])) hi = mid
    else lo = mid + 1
  }
  return lo
}
function measure(media: MediaSignals, start: number, end: number, signals: Signal[]) {
  const cuts = lowerBound(media.cuts, (t) => t >= end) - lowerBound(media.cuts, (t) => t > start)
  let visualPeak = 0,
    audioPeak = 0,
    active = 0
  // Keep the first strongest overlapping sample. Its window can straddle a proposed cut.
  let visualWindow: SignalWindow | undefined, audioWindow: SignalWindow | undefined
  for (
    let i = lowerBound(media.visual, (w) => w.end > start);
    i < media.visual.length && media.visual[i].start < end;
    i++
  ) {
    const { score, start, end } = media.visual[i]
    if (score > visualPeak) {
      visualPeak = score
      visualWindow = { start, end }
    }
    if (score >= 12) active++
  }
  for (
    let i = lowerBound(media.audio, (w) => w.end > start);
    i < media.audio.length && media.audio[i].start < end;
    i++
  ) {
    const { peak, start, end } = media.audio[i]
    if (peak > audioPeak) {
      audioPeak = peak
      audioWindow = { start, end }
    }
  }
  if (cuts) signals.push('scene_cut')
  if (visualPeak >= 12) signals.push('visual_activity')
  if (audioPeak >= 70) signals.push('audio_peak')
  return {
    score: Math.min(1.5, cuts * 0.5) + (visualPeak >= 12 ? 1.2 : 0) + (audioPeak >= 70 ? 1 : 0),
    active,
    summary: {
      cuts,
      visualPeak: Number(visualPeak.toFixed(1)),
      audioPeak: Number(audioPeak.toFixed(1)),
      ...(visualWindow && { visualWindow }),
      ...(audioWindow && { audioWindow }),
    },
  }
}

// Rank audition points using observable language, timing and optional media activity, never predicted views.
export function scoutReport(
  p: Project,
  limit = 8,
  focus = '',
  exclude = false,
  media?: MediaSignals,
  range = { start: 0, end: p.duration },
): { moments: Moment[]; rejectedDuplicates: RejectedDuplicate[] } {
  const units = phrases(p)
  const max = Math.min(60, p.campaign?.maxSeconds ?? 48) * SECOND
  const min = Math.max(0.5, p.campaign?.minSeconds ?? Math.min(16, max / SECOND)) * SECOND
  const target = Math.min(max, Math.max(min, 32 * SECOND))
  const query = clean(focus)
  const term = vocabularyQuery(p.campaign?.vocabulary, focus)
  if (focus.trim() && !query && !term) return { moments: [], rejectedDuplicates: [] }
  const normalized = units.map((u) => clean(u.text))
  const ad =
    /\b(suscribete|patrocinador|sponsor|subscribe|codigo de descuento|en la descripcion|hasta el proximo|gracias por venir|thank you for watching|nos vemos en el siguiente)\b/
  const pool: {
    action?: Moment
    score: number
    a: number
    b: number
    signals: Signal[]
    mediaSummary?: MediaSummary
  }[] = []
  for (const [a, u] of units.entries()) {
    if (u.start < range.start) continue
    if (u.start >= range.end) break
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
      if (v.end > range.end || length > max || (b > a && v.start - units[b - 1].end > 2 * SECOND))
        break
      text += (b > a ? ' ' : '') + v.text
      norm += (b > a ? ' ' : '') + normalized[b]
      if (text.length > 3500) break
      if (length < min || text.length < 35) continue
      if (exclude && p.clips.some((c) => overlapUs({ start: u.start, end: v.end }, c).total > 0))
        break
      if (ad.test(norm)) break
      if (term ? !term(text) : query && !norm.includes(query)) continue
      const signals: Signal[] = []
      let score = 4 - Math.abs(length - target) / (8 * SECOND)
      if (term || query) signals.push('topic')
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
      let mediaSummary: MediaSummary | undefined
      if (media) {
        const evidence = measure(media, u.start, v.end, signals)
        mediaSummary = evidence.summary
        score += evidence.score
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
  // Independently audition gaps, including entirely uncaptioned recordings. A topic
  // filter has no textual evidence here and must not return unrelated action.
  if (media && !term && !query) {
    const minAction = Math.max(2 * SECOND, (p.campaign?.minSeconds ?? 0) * SECOND)
    const size = Math.min(max, Math.max(minAction, 24 * SECOND))
    if (size >= minAction)
      for (const gap of cueGaps(p.cues, range.start, range.end, minAction)) {
        for (let pos = gap.start; ; pos += Math.floor(size / 2)) {
          const end = Math.min(pos + size, gap.end)
          const start = Math.max(gap.start, end - size)
          const signals: Signal[] = []
          const evidence = measure(media, start, end, signals)
          const overlaps = p.clips.flatMap((c, i) =>
            overlapUs({ start, end }, c).total ? [i] : [],
          )
          const { cuts, audioPeak, visualPeak } = evidence.summary
          if (
            !(exclude && overlaps.length) &&
            (evidence.active >= 2 || cuts >= 2 || visualPeak >= 22 || audioPeak >= 80)
          ) {
            const next = lowerBound(p.cues, (c) => c.start >= end)
            const action: Moment = {
              start,
              end,
              first: null,
              last: null,
              uncaptioned: true,
              text: '',
              payoff: '',
              takeaway: '',
              signals,
              overlaps,
              media: evidence.summary,
              before: p.cues[next - 1]?.text ?? '',
              after: p.cues[next]?.text ?? '',
            }
            pool.push({
              score: 3 + evidence.score + Math.min(3, evidence.active / 4),
              a: next,
              b: next,
              signals,
              action,
            })
          }
          if (end === gap.end) break
        }
      }
  }
  const results: Moment[] = [],
    seen: { words: Set<string>; payoff: string; index: number }[] = [],
    rejectedDuplicates: RejectedDuplicate[] = []
  for (const { a, b, signals, mediaSummary, action } of pool.sort(
    (x, y) => y.score - x.score || x.a - y.a,
  )) {
    if (action) {
      if (!results.some((m) => intersects(action, m))) results.push(action)
      if (results.length >= limit) break
      continue
    }
    const { first, start } = units[a],
      { last, end } = units[b]
    if (results.some((m) => intersects({ start, end }, m))) continue
    const slice = units.slice(a, b + 1)
    const text = slice.map((v) => v.text).join(' ')
    const payoff = extractPayoff(slice)
    const words = keywords(text)
    const cleanPayoff = clean(payoff)
    const dupIndex = seen.findIndex(
      (s) =>
        repeated(words, s.words) ||
        (cleanPayoff.length >= 16 && s.payoff === cleanPayoff) ||
        clean(results[s.index].text) === clean(text),
    )
    if (dupIndex >= 0) {
      rejectedDuplicates.push({
        start,
        end,
        payoff,
        reason: 'DUPLICATE_IDEA',
        duplicateOf: seen[dupIndex].index,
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
    seen.push({ words, payoff: cleanPayoff, index: results.length - 1 })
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
