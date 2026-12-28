import { z } from 'zod'

export const motionAssetId = z.string().regex(/^[a-f0-9]{64}$/)
export const minMotionAssetDuration = 200_000
export const motionAssetLimit = 180_000_000

export interface MotionAsset {
  id: string
  name: string
  width: number
  height: number
  duration: number
  hasAlpha: boolean
}
