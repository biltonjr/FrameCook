import { shotAt, type Edit } from './model.ts'

type Box = [center: number, width: number, top: number, height: number, motion?: number]
export type Scan = { samples: Box[][]; step: number; cuts: number[]; pauses: [number, number][] }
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
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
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

export function analyze(scan: Scan, clip: Edit, width: number, height: number) {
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
  return {
    views,
    framing: { x: views[0].x, shots },
    zoom,
    pauses,
    trim,
    recommendedLayout,
    ...(split ? { split } : {}),
    ...(speakerShots ? { speakerShots } : {}),
    reviewChecks,
  }
}
