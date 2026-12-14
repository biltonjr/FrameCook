import { z } from 'zod'
import { panAt, panYAt, type Edit, type Shot } from './model.ts'

export const trackTargetSchema = z
  .object({
    x: z.number().min(0).max(0.95),
    y: z.number().min(0).max(0.95),
    w: z.number().min(0.04).max(1),
    h: z.number().min(0.04).max(1),
  })
  .strict()
  .refine((r) => r.x + r.w <= 1.001 && r.y + r.h <= 1.001)

export type TrackTarget = z.infer<typeof trackTargetSchema>

export type TrackState = 'tracked' | 'occluded' | 'lost' | 'cut'

export interface RawTrackSample {
  at: number
  box: [number, number, number, number] | null
  confidence: number
  state: TrackState
}

export interface RawTrackScan {
  step: number
  cuts: number[]
  samples: RawTrackSample[]
}

export interface TrackSample {
  at: number
  bounds: TrackTarget | null
  confidence: number
  state: TrackState
}

export interface TrackUncertainty {
  start: number
  end: number
  reason: 'occluded' | 'low_confidence' | 'cut' | 'lost'
}

export interface TrackOcclusion {
  start: number
  end: number
  recovered: boolean
}

const highConfidence = 0.62

function simplifyPath(points: { at: number; x: number; y: number }[], crop: number, limit: number) {
  if (points.length <= 2) return points
  const keep = new Set([0, points.length - 1])
  const ranges = [[0, points.length - 1]]
  while (ranges.length) {
    const [start, end] = ranges.pop()!
    let worst = 0
    let max = Math.max(0.04, 0.08 * crop)
    for (let i = start + 1; i < end; i++) {
      const frac = (i - start) / (end - start)
      const ex = points[start].x + (points[end].x - points[start].x) * frac
      const ey = points[start].y + (points[end].y - points[start].y) * frac
      const errX = (Math.abs(points[i].x - ex) * (1 - crop)) / 100
      const errY = Math.abs(points[i].y - ey) / 200
      const err = Math.max(errX, errY)
      if (err > max) {
        worst = i
        max = err
      }
    }
    if (worst) {
      keep.add(worst)
      if (keep.size >= limit) break
      ranges.push([start, worst], [worst, end])
    }
  }
  return points.filter((_, i) => keep.has(i))
}

// Convert raw object tracking samples into timestamped bounds, uncertainty intervals and
// conservative framing suggestions that preserve manual framing during occlusions and cuts.
export function planObjectTrack(raw: RawTrackScan, clip: Edit, width: number, height: number) {
  const step = Math.max(1, raw.step)
  const cuts = raw.cuts.filter((c) => c > clip.start && c < clip.end)
  const firstCut = cuts.find((c) => c > clip.start + step / 2) ?? null

  const normalized: TrackSample[] = raw.samples.map((s) => {
    const cutStopped = s.state === 'cut' || (firstCut !== null && s.at >= firstCut - step / 2)
    if (cutStopped) {
      return { at: s.at, bounds: null, confidence: 0, state: 'cut' }
    }
    const bounds = s.box ? { x: s.box[0], y: s.box[1], w: s.box[2], h: s.box[3] } : null
    const state: TrackState =
      bounds && s.confidence >= highConfidence
        ? 'tracked'
        : s.state === 'lost'
          ? 'lost'
          : 'occluded'
    return {
      at: s.at,
      bounds: state === 'tracked' ? bounds : null,
      confidence: Number(s.confidence.toFixed(4)),
      state,
    }
  })

  // Distinguish transient occlusions (recovered later) from unrecovered loss before a cut/end.
  const lastTrackedIdx = normalized.findLastIndex((s) => s.state === 'tracked')
  for (let i = 0; i < normalized.length; i++) {
    if (normalized[i].state === 'occluded' && i > lastTrackedIdx) {
      normalized[i] = { ...normalized[i], state: 'lost' }
    }
  }

  const occlusions: TrackOcclusion[] = []
  const uncertain: TrackUncertainty[] = []
  const segments: { start: number; end: number; avgConfidence: number; minConfidence: number }[] =
    []

  let i = 0
  while (i < normalized.length) {
    const st = normalized[i].state
    let j = i + 1
    while (j < normalized.length && normalized[j].state === st) j++
    const spanStart = normalized[i].at
    const spanEnd = Math.min(clip.end, normalized[j - 1].at + step)
    if (st === 'tracked') {
      const confs = normalized.slice(i, j).map((s) => s.confidence)
      const avg = confs.reduce((a, b) => a + b, 0) / confs.length
      segments.push({
        start: spanStart,
        end: spanEnd,
        avgConfidence: Number(avg.toFixed(4)),
        minConfidence: Number(Math.min(...confs).toFixed(4)),
      })
    } else if (st === 'occluded') {
      occlusions.push({ start: spanStart, end: spanEnd, recovered: true })
      uncertain.push({ start: spanStart, end: spanEnd, reason: 'occluded' })
    } else if (st === 'lost') {
      const prevConf = normalized[i].confidence
      const reason = prevConf > 0.2 ? 'low_confidence' : 'lost'
      occlusions.push({ start: spanStart, end: spanEnd, recovered: false })
      uncertain.push({ start: spanStart, end: spanEnd, reason })
    } else if (st === 'cut') {
      uncertain.push({ start: spanStart, end: spanEnd, reason: 'cut' })
    }
    i = j
  }

  const crop = Math.min(1, (height * 1080) / ((clip.captionBand ? 1296 : 1920) * width))
  const toPanX = (center: number) =>
    crop >= 1 ? 50 : Math.round(Math.max(0, Math.min(1, (center - crop / 2) / (1 - crop))) * 100)
  const toPanY = (center: number) => Math.round(Math.max(0, Math.min(1, center)) * 100)

  // Preserve manual framing outside high-confidence tracked spans.
  const shots: Shot[] = []
  const manualShots = clip.shots ?? []
  const trackedSpans: {
    start: number
    end: number
    points: { at: number; x: number; y: number }[]
  }[] = []

  let k = 0
  while (k < normalized.length) {
    if (normalized[k].state !== 'tracked') {
      k++
      continue
    }
    let m = k
    const pts: { at: number; x: number; y: number }[] = []
    while (m < normalized.length && normalized[m].state === 'tracked') {
      const b = normalized[m].bounds!
      pts.push({
        at: normalized[m].at,
        x: toPanX(b.x + b.w / 2),
        y: toPanY(b.y + b.h / 2),
      })
      m++
    }
    if (pts.length >= 2) {
      trackedSpans.push({
        start: pts[0].at,
        end: Math.min(clip.end, pts.at(-1)!.at + step),
        points: pts,
      })
    }
    k = m
  }

  const coveredByTrack = (at: number) => trackedSpans.some((s) => at >= s.start && at < s.end)
  for (const s of manualShots) {
    if (s.at > clip.start && s.at < clip.end && !coveredByTrack(s.at)) shots.push(s)
  }

  let baseX = clip.x
  let baseY = clip.y
  for (const span of trackedSpans) {
    const simplified = simplifyPath(
      span.points,
      crop,
      Math.max(4, Math.floor(40 / trackedSpans.length)),
    )
    for (const [idx, pt] of simplified.entries()) {
      if (pt.at === clip.start) {
        baseX = pt.x
        baseY = pt.y
      } else {
        shots.push({ at: pt.at, x: pt.x, y: pt.y, smooth: idx > 0 })
      }
    }
    // Restore manual framing immediately after a tracked span ends into occlusion, loss or cut.
    if (span.end < clip.end && !coveredByTrack(span.end)) {
      const manualX = Math.round(panAt(clip, span.end))
      const manualY = Math.round(panYAt(clip, span.end))
      if (!shots.some((s) => s.at === span.end)) {
        shots.push({
          at: span.end,
          x: manualX,
          ...(clip.y !== undefined || baseY !== undefined ? { y: manualY } : {}),
        })
      }
    }
  }

  const orderedShots = shots
    .filter((s) => s.at > clip.start && s.at < clip.end)
    .sort((a, b) => a.at - b.at)
    .filter((s, idx, arr) => !idx || s.at > arr[idx - 1].at)
    .slice(0, 60)

  const trackedCount = normalized.filter((s) => s.state === 'tracked').length
  const trackedRatio = normalized.length ? Number((trackedCount / normalized.length).toFixed(3)) : 0

  return {
    timebase: 'source microseconds' as const,
    step,
    cuts,
    stoppedAtCut: firstCut,
    trackedRatio,
    samples: normalized,
    segments,
    occlusions,
    uncertain,
    preservedManualFraming: uncertain.length > 0 || trackedSpans.length === 0,
    framing: {
      x: trackedSpans.length ? baseX : clip.x,
      ...(trackedSpans.length && baseY !== undefined
        ? { y: baseY }
        : clip.y !== undefined
          ? { y: clip.y }
          : {}),
      shots: trackedSpans.length ? orderedShots : manualShots,
    },
  }
}
