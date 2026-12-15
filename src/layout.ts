import { calloutWidthPx, clipCallouts } from './callouts.ts'
import { hookSpans, hookTop } from './hooks.ts'
import type { Edit } from './model.ts'

export const layouts = ['fill', 'fit', 'split', 'split-photo'] as const
export type Layout = (typeof layouts)[number]

// A split-photo clip stacks video over a private still panel instead of a second source crop.
export function usesSplitPhoto(clip: Pick<Edit, 'layout' | 'shots'>) {
  return (
    clip.layout === 'split-photo' || !!clip.shots?.some((s) => s.layout === 'split-photo')
  )
}

export const platforms = ['tiktok', 'reels', 'shorts'] as const
export type Platform = (typeof platforms)[number]

export interface SafeZone {
  platform: Platform
  top: number // percent from top reserved by platform chrome
  bottom: number // percent from bottom reserved by caption/buttons
  right: number // percent from right reserved by action icons
}

const zones: Record<Platform, SafeZone> = {
  tiktok: { platform: 'tiktok', top: 13, bottom: 24, right: 14 },
  reels: { platform: 'reels', top: 14, bottom: 25, right: 14 },
  shorts: { platform: 'shorts', top: 12, bottom: 22, right: 15 },
}

export function safeZone(platform: Platform): SafeZone {
  return zones[platform]
}

export function safeAreaWarnings(clip: Edit, platform?: Platform) {
  const target = platform ?? clip.safePlatform
  if (!target) return []
  const zone = safeZone(target)
  const warnings: string[] = []
  if (clip.style !== 'off' && clip.position < zone.bottom) warnings.push('SAFE_BOTTOM_CAPTIONS')
  const spans = hookSpans(clip)
  const titleEnd = spans.at(-1)?.end ?? 0
  if (spans.length) {
    const topPct = hookTop(clip) / 19.2
    if (topPct < zone.top) warnings.push('SAFE_TOP_TITLE')
  }
  const placed = clipCallouts(clip)
  if (placed.length) {
    const maxSafeWidth = Math.round(1080 * (1 - (2 * zone.right) / 100))
    const maxLeftWidth = Math.round(1080 * (1 - zone.right / 100)) - 64
    if (
      placed.some((c) =>
        c.style === 'lower' ? calloutWidthPx(c) > maxLeftWidth : calloutWidthPx(c) > maxSafeWidth,
      )
    )
      warnings.push('SAFE_CALLOUT_RIGHT')
    if (titleEnd > 0 && placed.some((c) => c.position === 'top' && c.outStart < titleEnd))
      warnings.push('SAFE_CALLOUT_OVERLAP')
  }
  return warnings
}

export function fitHeight(width: number, height: number, picture: number) {
  if (!width || !height) return Math.min(picture, 864)
  const scaled = Math.round((1080 * height) / width)
  return Math.max(240, Math.min(picture, Math.floor(scaled / 2) * 2))
}
