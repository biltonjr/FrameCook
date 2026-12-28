import { z } from 'zod'

export const maxGainPoints = 64
export const gainCurveSchema = z
  .array(
    z.strictObject({
      at: z.int().nonnegative(),
      db: z.number().min(-60).max(0),
    }),
  )
  .min(1)
  .max(maxGainPoints)
  .refine((points) => points.every((p, i) => !i || p.at > points[i - 1].at))
export type GainCurve = z.infer<typeof gainCurveSchema>

// Linear in dB. Hold the nearest endpoint outside the authored range.
// Export calls this once per sample, including for long, looping beds.
export function gainOffset(points: GainCurve | undefined, elapsed: number) {
  if (!points?.length) return 0
  let lo = 0,
    hi = points.length - 1
  if (elapsed <= points[lo].at) return points[lo].db
  if (elapsed >= points[hi].at) return points[hi].db
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (points[mid].at <= elapsed) lo = mid
    else hi = mid
  }
  const a = points[lo],
    b = points[hi]
  return a.db + ((b.db - a.db) * (elapsed - a.at)) / (b.at - a.at)
}
