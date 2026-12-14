import type { Cue } from './captions.ts'
import { shotAt, type Edit } from './model.ts'

type Box = [
  center: number,
  width: number,
  top: number,
  height: number,
  motion?: number,
  expr?: number,
]
export type Scan = {
  samples: Box[][]
  hasAudio?: boolean
  frameMotion?: number[]
  step: number
  cuts: number[]
  pauses: [number, number][]
}
export interface ActivityCue {
  at: number
  end: number
  kind: 'action' | 'reaction'
  silent: boolean
  score: number
  confidence: number
  uncertain: boolean
  reason: 'visual_burst' | 'silent_action' | 'facial_reaction' | 'group_reaction'
}
export interface SpeakerShot {
  at: number
  x: number
  layout: 'fill' | 'split'
  splitX?: number
  speaker: 'left' | 'right' | 'both'
}
type View = {
  at: number
  x: number
  reason: 'single' | 'group' | 'missing' | 'motion' | 'tracking'
}
export type Analysis = ReturnType<typeof analyze>

function activeSpeakerPlan(
  scan: Scan,
  start: number,
  crop: number,
  toPan: (center: number) => number,
): SpeakerShot[] | undefined {
  const twoFace = scan.samples
    .map((faces, i) => ({
      i,
      pair: faces.length >= 2 ? [...faces].sort((a, b) => a[0] - b[0]) : null,
    }))
    .filter((entry) => entry.pair !== null)
  const hasMotion = twoFace.some(
    (entry) =>
      typeof entry.pair![0][4] === 'number' &&
      typeof entry.pair![entry.pair!.length - 1][4] === 'number',
  )
  if (!hasMotion || twoFace.length < Math.max(6, scan.samples.length * 0.4)) return
  const leftCenter = median(twoFace.map((e) => e.pair![0][0]))
  const rightCenter = median(twoFace.map((e) => e.pair![e.pair!.length - 1][0]))
  if (rightCenter - leftCenter <= crop * 0.35) return
  const leftPan = toPan(leftCenter)
  const rightPan = toPan(rightCenter)

  const n = scan.samples.length
  const leftScore = new Float64Array(n)
  const rightScore = new Float64Array(n)
  for (const { i, pair } of twoFace) {
    leftScore[i] = pair![0][4] ?? 0
    rightScore[i] = pair![pair!.length - 1][4] ?? 0
  }
  // Smooth mouth/jaw motion over a ~1s rolling window and enforce >=1.2s hold before switching.
  const win = Math.max(3, Math.round(1_000_000 / Math.max(1, scan.step)))
  const minHold = Math.max(4, Math.round(1_200_000 / Math.max(1, scan.step)))
  const rawState: ('left' | 'right' | 'both')[] = []
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - Math.floor(win / 2))
    const b = Math.min(n, a + win)
    let l = 0,
      r = 0
    for (let k = a; k < b; k++) {
      l += leftScore[k]
      r += rightScore[k]
    }
    l /= b - a
    r /= b - a
    if (l >= 1.8 && l >= r * 1.5) rawState.push('left')
    else if (r >= 1.8 && r >= l * 1.5) rawState.push('right')
    else rawState.push('both')
  }
  const shots: SpeakerShot[] = []
  let active = rawState[0]
  let pending: 'left' | 'right' | 'both' | null = null
  let streak = 0
  const emit = (at: number, who: 'left' | 'right' | 'both') => {
    shots.push(
      who === 'both'
        ? { at, x: leftPan, layout: 'split', splitX: rightPan, speaker: 'both' }
        : { at, x: who === 'left' ? leftPan : rightPan, layout: 'fill', speaker: who },
    )
  }
  emit(start, active)
  for (let i = 1; i < n; i++) {
    const next = rawState[i]
    if (next === active) {
      pending = null
      streak = 0
      continue
    }
    if (next === pending) streak++
    else {
      pending = next
      streak = 1
    }
    if (streak >= minHold) {
      active = next
      emit(start + (i - minHold + 1) * scan.step, active)
      pending = null
      streak = 0
    }
  }
  return shots.some((s) => s.speaker !== 'both') ? shots : undefined
}

function median(values: number[]) {
  if (!values.length) return 0
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

// Surface timestamped visual action bursts (including silent action) and localized facial reactions
// while ignoring camera-cut spikes and uniform pans.
export function activityCues(scan: Scan, clip: Edit, transcript: Cue[] = []): ActivityCue[] {
  const step = Math.max(1, scan.step)
  const n = Math.max(scan.samples.length, scan.frameMotion?.length ?? 0)
  if (!n) return []
  const cuts = scan.cuts.filter((c) => c > clip.start && c < clip.end)
  const nearCut = (at: number) => cuts.some((c) => Math.abs(at - c) <= step)
  const isSilent = (start: number, end: number) => {
    if (scan.hasAudio === false) return true
    // Missing subtitles are common in livestreams. Only a measured pause supports silence.
    if (transcript.some((c) => c.end > start && c.start < end)) return false
    return scan.pauses.some(([a, b]) => a <= start && b >= end)
  }

  const found: ActivityCue[] = []

  // 1. Visual action bursts from global frame-to-frame motion outside camera cuts.
  const fm = scan.frameMotion ?? []
  if (fm.length >= 3) {
    const cleanMotion = fm.filter((_, i) => i > 0 && !nearCut(clip.start + i * step))
    const base = median(cleanMotion)
    const threshold = Math.max(8, base * 2.2 + 4)
    let i = 1
    while (i < fm.length) {
      const at = clip.start + i * step
      if (nearCut(at) || fm[i] < threshold) {
        i++
        continue
      }
      let j = i
      let peak = fm[i]
      while (j + 1 < fm.length) {
        const nextAt = clip.start + (j + 1) * step
        if (nearCut(nextAt)) break
        if (fm[j + 1] >= threshold * 0.78) {
          j++
          peak = Math.max(peak, fm[j])
        } else break
      }
      const end = Math.min(clip.end, clip.start + (j + 1) * step)
      const silent = isSilent(at, end)
      const margin = (peak - threshold) / Math.max(4, threshold)
      const confidence = Number(Math.min(0.95, 0.56 + Math.min(0.39, margin * 0.35)).toFixed(3))
      found.push({
        at,
        end,
        kind: 'action',
        silent,
        score: Number(peak.toFixed(2)),
        confidence,
        uncertain: confidence < 0.65,
        reason: silent ? 'silent_action' : 'visual_burst',
      })
      i = j + 1
    }
  }

  // 2. Facial reaction spikes localized to upper-face/expression delta (not global camera pans).
  const exprVals: number[] = []
  for (let i = 1; i < scan.samples.length; i++) {
    const at = clip.start + i * step
    if (nearCut(at)) continue
    for (const box of scan.samples[i]) {
      if (typeof box[5] === 'number') exprVals.push(box[5])
    }
  }
  if (exprVals.length >= 3) {
    const baseExpr = median(exprVals)
    const exprThreshold = Math.max(6.5, baseExpr * 2.1 + 3)
    let i = 1
    while (i < scan.samples.length) {
      const at = clip.start + i * step
      const faces = scan.samples[i]
      const gMotion = fm[i] ?? 0
      const peakExpr = faces.reduce((m, b) => Math.max(m, b[5] ?? 0), 0)
      const localized = peakExpr >= exprThreshold && peakExpr > gMotion * 1.15
      if (nearCut(at) || !faces.length || !localized) {
        i++
        continue
      }
      let j = i
      let peak = peakExpr
      let maxFaces = faces.length
      while (j + 1 < scan.samples.length) {
        const nextAt = clip.start + (j + 1) * step
        const nextFaces = scan.samples[j + 1]
        const nextExpr = nextFaces.reduce((m, b) => Math.max(m, b[5] ?? 0), 0)
        if (nearCut(nextAt) || nextExpr < exprThreshold * 0.78) break
        j++
        peak = Math.max(peak, nextExpr)
        maxFaces = Math.max(maxFaces, nextFaces.length)
      }
      const end = Math.min(clip.end, clip.start + (j + 1) * step)
      const silent = isSilent(at, end)
      const margin = (peak - exprThreshold) / Math.max(3, exprThreshold)
      const confidence = Number(Math.min(0.92, 0.54 + Math.min(0.38, margin * 0.35)).toFixed(3))
      found.push({
        at,
        end,
        kind: 'reaction',
        silent,
        score: Number(peak.toFixed(2)),
        confidence,
        uncertain: confidence < 0.65,
        reason: maxFaces > 1 ? 'group_reaction' : 'facial_reaction',
      })
      i = j + 1
    }
  }

  return found.sort((a, b) => a.at - b.at).slice(0, 12)
}

// Approximate a continuous path with as few keyframes as possible.
// Bridge brief 1-3 frame face dropouts smoothly while rejecting long gaps, sudden jumps and tight crops.
function follow(frames: Box[][], at: number, step: number, crop: number, limit: number) {
  if (crop >= 1 || frames.length < 5 || limit < 1) return
  const raw: (number | null)[] = []
  let valid = 0
  let gap = 0
  for (const faces of frames) {
    if (faces.length === 1 && faces[0][1] <= 0.7 * crop) {
      raw.push(faces[0][0])
      valid++
      gap = 0
    } else if (faces.length === 0) {
      raw.push(null)
      gap++
      if (gap > 3) return
    } else {
      return
    }
  }
  if (valid < Math.max(4, Math.ceil(frames.length * 0.75))) return
  const firstValid = raw.findIndex((v) => v !== null)
  const lastValid = raw.findLastIndex((v) => v !== null)
  if (firstValid < 0 || firstValid > 3 || frames.length - 1 - lastValid > 3) return
  for (let i = 0; i < firstValid; i++) raw[i] = raw[firstValid]
  for (let i = lastValid + 1; i < raw.length; i++) raw[i] = raw[lastValid]
  for (let i = firstValid; i <= lastValid; i++) {
    if (raw[i] !== null) continue
    let j = i + 1
    while (j <= lastValid && raw[j] === null) j++
    const prev = raw[i - 1]!,
      next = raw[j]!
    if (Math.abs(next - prev) > crop * 0.21 * (j - (i - 1))) return
    for (let k = i; k < j; k++) raw[k] = prev + ((next - prev) * (k - (i - 1))) / (j - (i - 1))
    i = j - 1
  }
  const points = []
  for (let i = 0; i < raw.length; i++) {
    const center = raw[i]!
    if (i && Math.abs(center - raw[i - 1]!) > crop * 0.21) return
    const x = Math.round(100 * Math.max(0, Math.min(1, (center - crop / 2) / (1 - crop))))
    points.push({ at: at + step * i, x, smooth: true })
  }
  const keep = new Set([0, points.length - 1])
  const ranges = [[0, points.length - 1]]
  while (ranges.length) {
    const [start, end] = ranges.pop()!
    let worst = 0,
      max = 0.09 * crop
    for (let i = start + 1; i < end; i++) {
      const expected =
        points[start].x + ((points[end].x - points[start].x) * (i - start)) / (end - start)
      const error = (Math.abs(points[i].x - expected) * (1 - crop)) / 100
      if (error > max) {
        worst = i
        max = error
      }
    }
    if (worst) {
      keep.add(worst)
      if (keep.size > limit + 1) return
      ranges.push([start, worst], [worst, end])
    }
  }
  return points.filter((_, i) => keep.has(i))
}

export function analyze(
  scan: Scan,
  clip: Edit,
  width: number,
  height: number,
  transcript: Cue[] = [],
) {
  const { start, end } = clip
  const crop = Math.min(1, (height * 1080) / ((clip.captionBand ? 1296 : 1920) * width))
  const cuts = scan.cuts.filter((c) => c > start && c < end)
  const views: View[] = []
  let zoom = 115
  const shots: NonNullable<Edit['shots']> = []
  for (const [index, at] of [start, ...cuts].entries()) {
    const until = cuts[index] ?? end
    const frames = scan.samples.slice(
      Math.ceil((at - start) / scan.step),
      Math.ceil((until - start) / scan.step),
    )
    const single = frames.filter((f) => f.length === 1).map((f) => f[0])
    const group = frames.filter((f) => f.length > 1).length
    const fallback = shotAt(clip, at)?.x ?? clip.x
    const center = median(single.map((f) => f[0]))
    const pan =
      crop === 1 ? 50 : Math.round(Math.min(1, Math.max(0, (center - crop / 2) / (1 - crop))) * 100)
    const offset = crop / 2 + (pan * (1 - crop)) / 100
    const extent = single.map(([x, w]) => 2 * Math.abs(x - offset) + w)
    const reason: View['reason'] =
      group && group >= frames.length * 0.15
        ? 'group'
        : single.length < Math.max(2, frames.length * 0.7)
          ? 'missing'
          : extent.filter((e) => e > crop * 0.94).length > single.length * 0.06
            ? 'motion'
            : 'single'
    const path =
      reason === 'motion'
        ? follow(frames, at, scan.step, crop, 60 - cuts.length - shots.length)
        : undefined
    const x = path?.[0].x ?? (reason === 'single' ? pan : fallback)
    views.push({ at, x, reason: path ? 'tracking' : reason })
    if (at > start) shots.push({ at, x })
    if (path) {
      shots.push(...path.slice(1))
      zoom = 100
    } else if (reason !== 'single') {
      zoom = 100
      for (const s of clip.shots ?? []) if (s.at > at && s.at < until) shots.push(s)
    } else {
      for (const [i, [, , y, h]] of single.entries()) {
        // Limit magnification by the tightest observed side or vertical margin.
        const fill = Math.max(extent[i] / crop, 1 - 2 * y, 2 * (y + h) - 1, h / 0.34)
        zoom = Math.min(zoom, Math.max(100, Math.floor(82 / fill)))
      }
    }
  }
  if (shots.length > 60) throw Error('TOO_MANY_SHOTS')
  const pauses = scan.pauses
    .map(([a, b]) => ({ start: Math.max(start, a), end: Math.min(end, b) }))
    .filter((s) => s.end - s.start >= 450000)
  const first = pauses.find((s) => s.start <= start + 20000)
  const last = pauses.find((s) => s.end >= end - 20000)
  const left = first ? first.end - 140000 : start
  const right = last ? last.start + 200000 : end
  const trim =
    (left > start || right < end) && right - left >= 500000 ? { start: left, end: right } : null
  // Suggest split-screen for stable two-person frames and blur-fit for wide/non-face action.
  const twoFace = scan.samples
    .filter((f) => f.length >= 2)
    .map((f) => [...f].sort((a, b) => a[0] - b[0]))
  const toPan = (center: number) =>
    crop >= 1 ? 50 : Math.round(Math.min(1, Math.max(0, (center - crop / 2) / (1 - crop))) * 100)
  let recommendedLayout: 'fill' | 'fit' | 'split' = 'fill'
  let split: { x: number; splitX: number } | undefined
  if (twoFace.length >= Math.max(2, scan.samples.length * 0.25)) {
    const leftCenter = median(twoFace.map((f) => f[0][0]))
    const rightCenter = median(twoFace.map((f) => f[f.length - 1][0]))
    if (rightCenter - leftCenter > crop * 0.45) {
      recommendedLayout = 'split'
      split = { x: toPan(leftCenter), splitX: toPan(rightCenter) }
    }
  } else if (
    width > height &&
    views.every((v) => v.reason === 'missing' || v.reason === 'motion')
  ) {
    recommendedLayout = 'fit'
  }
  const speakerShots = activeSpeakerPlan(scan, start, crop, toPan)
  const reviewChecks: ('faces' | 'wide_action' | 'embedded_text')[] = ['embedded_text']
  if (views.some((v) => v.reason === 'group' || v.reason === 'missing')) reviewChecks.push('faces')
  if (recommendedLayout === 'fit' || views.some((v) => v.reason === 'motion'))
    reviewChecks.push('wide_action')
  const cues = activityCues(scan, clip, transcript)
  return {
    views,
    framing: { x: views[0].x, shots },
    zoom,
    pauses,
    trim,
    recommendedLayout,
    ...(split ? { split } : {}),
    ...(speakerShots ? { speakerShots } : {}),
    activityCues: cues,
    reviewChecks,
  }
}
