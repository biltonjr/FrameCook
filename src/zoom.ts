import type { Edit } from './model.ts'
import type { Cue } from './captions.ts'
import { clipSegments } from './segments.ts'
import { SECOND } from './time.ts'

export const zoomModes = ['smooth', 'snap', 'drift', 'shake'] as const
export type ZoomMode = (typeof zoomModes)[number]

export interface ZoomBeat {
  at: number
  duration: number
  amount: number
  mode?: ZoomMode
}
export const maxBeats = 12

// Use source anchors so trimming cannot silently transfer emphasis to another sentence.
export function zoomSpans(clip: Edit) {
  const base = clip.zoom ?? 100
  const beats = clip.zoomBeats ?? []
  const segs = clipSegments(clip)
  return beats.flatMap(({ at, amount, duration, mode = 'smooth' }, index) => {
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
    const span = end - at
    const ramp =
      mode === 'snap'
        ? Math.min(80000, Math.floor(span / 4))
        : mode === 'drift'
          ? Math.min(250000, Math.floor(span / 5))
          : mode === 'shake'
            ? Math.min(40000, Math.floor(span / 6))
            : Math.min(420000, Math.floor(span / 3))
    return [{ at, end, ramp, mode, amount: Math.min(amount, 130 - base) }]
  })
}

export function zoomBoostAt(clip: Edit, time: number) {
  const active = zoomSpans(clip).find((s) => s.at <= time && s.end > time)
  if (!active) return { boost: 0, dxPx: 0, dyPx: 0 }
  const u = (time - active.at) / SECOND
  const rem = (active.end - time) / SECOND
  const dur = (active.end - active.at) / SECOND
  const ramp = active.ramp / SECOND
  if (active.mode === 'snap') {
    const outRamp = Math.min(0.22, dur / 2)
    const p = Math.max(0, Math.min(1, u / ramp, rem / outRamp))
    return { boost: active.amount * (1 - (1 - p) * (1 - p)), dxPx: 0, dyPx: 0 }
  }
  if (active.mode === 'drift') {
    const rise = Math.max(0.05, dur - ramp)
    const p = Math.max(0, Math.min(1, u / rise, rem / ramp))
    return { boost: active.amount * p, dxPx: 0, dyPx: 0 }
  }
  if (active.mode === 'shake') {
    const outRamp = Math.min(0.08, dur / 4)
    const overscan = Math.min(130 - (clip.zoom ?? 100), Math.max(5, active.amount))
    const boost = overscan * Math.max(0, Math.min(1, u / ramp, rem / outRamp))
    const env = Math.pow(Math.max(0, 1 - u / dur), 1.5) * Math.min(1, u / 0.03)
    const dxPx = active.amount * 1.6 * env * Math.sin(2 * Math.PI * 18 * u)
    const dyPx = active.amount * 1.1 * env * Math.cos(2 * Math.PI * 23 * u)
    return { boost, dxPx, dyPx }
  }
  const progress = Math.min(1, (time - active.at) / active.ramp, (active.end - time) / active.ramp)
  return { boost: (active.amount * (1 - Math.cos(progress * Math.PI))) / 2, dxPx: 0, dyPx: 0 }
}

export function zoomAt(clip: Edit, time: number) {
  return (clip.zoom ?? 100) + zoomBoostAt(clip, time).boost
}

// Mirror the motion envelopes evaluated in the player, without resampling the source frame rate.
export function zoomExpression(clip: Edit) {
  const spans = zoomSpans(clip)
  if (!spans.length) return
  const seconds = (time: number) => (time - clip.start) / SECOND
  const base = clip.zoom ?? 100
  return spans.reduceRight((fallback, s) => {
    const a = seconds(s.at),
      b = seconds(s.end),
      dur = b - a,
      r = s.ramp / SECOND
    if (s.mode === 'snap') {
      const outR = Math.min(0.22, dur / 2)
      const p = `clip(min((t-${a})/${r},(${b}-t)/${outR}),0,1)`
      return `if(between(t,${a},${b}),${s.amount}*(1-pow(1-${p},2)),${fallback})`
    }
    if (s.mode === 'drift') {
      const rise = Math.max(0.05, dur - r)
      const p = `clip(min((t-${a})/${rise},(${b}-t)/${r}),0,1)`
      return `if(between(t,${a},${b}),${s.amount}*${p},${fallback})`
    }
    if (s.mode === 'shake') {
      const outR = Math.min(0.08, dur / 4)
      const overscan = Math.min(130 - base, Math.max(5, s.amount))
      const p = `clip(min((t-${a})/${r},(${b}-t)/${outR}),0,1)`
      return `if(between(t,${a},${b}),${overscan}*${p},${fallback})`
    }
    const progress = `clip(min(t-${a},${b}-t)/${r},0,1)`
    return `if(between(t,${a},${b}),${s.amount / 2}*(1-cos(PI*${progress})),${fallback})`
  }, '0')
}

export function shakeExpressions(clip: Edit) {
  const shakes = zoomSpans(clip).filter((s) => s.mode === 'shake')
  if (!shakes.length) return
  const seconds = (time: number) => (time - clip.start) / SECOND
  const build = (axis: 'x' | 'y') =>
    shakes.reduceRight((fallback, s) => {
      const a = seconds(s.at),
        b = seconds(s.end),
        dur = b - a
      const env = `pow(max(0,1-(t-${a})/${dur}),1.5)*min(1,(t-${a})/0.03)`
      const wave =
        axis === 'x'
          ? `${s.amount * 1.6}*${env}*sin(2*PI*18*(t-${a}))`
          : `${s.amount * 1.1}*${env}*cos(2*PI*23*(t-${a}))`
      return `if(between(t,${a},${b}),${wave},${fallback})`
    }, '0')
  return { dx: build('x'), dy: build('y') }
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
