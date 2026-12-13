import type { Edit } from './model.ts'
import type { Cue } from './captions.ts'
import { clipSegments } from './segments.ts'
import { SECOND } from './time.ts'

export interface ZoomBeat {
  at: number
  duration: number
  amount: number
}
export const maxBeats = 12
// Use source anchors so trimming cannot silently transfer emphasis to another sentence.
export function zoomSpans(clip: Edit) {
  const base = clip.zoom ?? 100
  const beats = clip.zoomBeats ?? []
  const segs = clipSegments(clip)
  return beats.flatMap(({ at, amount, duration }, index) => {
    const seg = segs.find((s) => at >= s.start && at < s.end)
    if (!seg || base === 130) return []
    const cut = clip.shots?.find((s) => !s.smooth && s.at > at)
    const hold =
      clip.holdAt !== undefined && clip.holdAt > at && clip.holdAt <= seg.end
        ? clip.holdAt
        : seg.end
    const end = Math.min(
      at + duration,
      seg.end,
      hold,
      cut?.at ?? seg.end,
      beats[index + 1]?.at ?? seg.end,
    )
    if (end - at < 500000) return []
    const ramp = Math.min(420000, Math.floor((end - at) / 3))
    return [{ at, end, ramp, amount: Math.min(amount, 130 - base) }]
  })
}

export function zoomAt(clip: Edit, time: number) {
  const base = clip.zoom ?? 100
  const active = zoomSpans(clip).find((s) => s.at <= time && s.end > time)
  if (!active) return base
  const progress = Math.min(1, (time - active.at) / active.ramp, (active.end - time) / active.ramp)
  return base + (active.amount * (1 - Math.cos(progress * Math.PI))) / 2
}

// Mirror the cosine envelope evaluated in the player, without resampling the source frame rate.
export function zoomExpression(clip: Edit) {
  const spans = zoomSpans(clip)
  if (!spans.length) return
  const seconds = (time: number) => (time - clip.start) / SECOND
  return spans.reduceRight((fallback, s) => {
    const a = seconds(s.at),
      b = seconds(s.end)
    const progress = `clip(min(t-${a},${b}-t)/${s.ramp / SECOND},0,1)`
    return `if(between(t,${a},${b}),${s.amount / 2}*(1-cos(PI*${progress})),${fallback})`
  }, '0')
}

// Rank pauses, questions and turns of argument. These are audition points, not semantic scores.
export function suggestBeat(clip: Edit, track: Cue[]): ZoomBeat | undefined {
  if ((clip.zoomBeats?.length ?? 0) >= maxBeats || (clip.zoom ?? 100) >= 130) return
  const cues = track.filter((c) => c.start >= clip.start && c.end <= clip.end)
  const candidates = cues.flatMap((c, i) => {
    const at = c.start
    if ((clip.zoomBeats ?? []).some((b) => Math.abs(b.at - at) < 4 * SECOND)) return []
    const cut = clip.shots?.find((s) => !s.smooth && s.at > at)
    const duration = Math.min(
      2400000,
      Math.max(1400000, c.end - at),
      (cut?.at ?? clip.end) - at,
      (clip.holdAt ?? clip.end) - at,
      clip.end - at,
    )
    if (
      duration < 1200000 ||
      c.text.trim().length < 6 ||
      /^[¿¡]?(vale|claro|bueno|right|okay)[?!.,]*$/iu.test(c.text.trim())
    )
      return []
    const turn = /^(pero|sin embargo|por eso|la clave|en cambio|but|instead|however)\b/iu.test(
      c.text.trim(),
    )
    const question = /[¿?]/.test(c.text)
    const pause = i > 0 && at - cues[i - 1].end >= 250000
    const score = 3 * Number(turn) + 2 * Number(question) + Number(pause)
    return score ? [{ at, score, duration }] : []
  })
  const best = candidates.sort((a, b) => b.score - a.score)[0]
  return best
    ? { at: best.at, duration: Math.floor(best.duration / 100000) * 100000, amount: 6 }
    : undefined
}

// Approach before the word, reach the plateau on its onset. Leave manual beats untouched.
export function keywordZooms(clip: Edit, hits: { at: number; end: number }[]) {
  const existing = clip.zoomBeats ?? []
  const added: ZoomBeat[] = []
  if ((clip.zoom ?? 100) >= 130) return added
  for (const hit of hits) {
    if (existing.length + added.length >= maxBeats) break
    const at = hit.at - 420000
    if (
      at < clip.start ||
      [...existing, ...added].some(
        (b) => Math.abs(at - b.at) < 4 * SECOND || (b.at <= at && b.at + b.duration > at),
      )
    )
      continue
    const next = clip.shots?.find((s) => !s.smooth && s.at > at)
    const end = Math.min(
      clip.end,
      clip.holdAt ?? clip.end,
      next?.at ?? clip.end,
      hit.at + Math.max(1050000, hit.end - hit.at + 520000),
      at + 2600000,
    )
    // A covered beat must not consume the spacing budget for a later visible word.
    if (clip.inserts?.some((i) => i.at < end && i.at + i.duration > at)) continue
    if (end - at >= 1260000) added.push({ at, duration: end - at, amount: 6 })
  }
  return added
}
