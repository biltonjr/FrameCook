import { hookSpans } from './hooks.ts'
import type { Edit, Project } from './model.ts'
import type { Mood, Track } from './music.ts'
export const overlayRoles = ['title', 'logo', 'both'] as const
export type OverlayRole = (typeof overlayRoles)[number]
export interface OverlayDeclaration {
  overlay: string
  role: OverlayRole
}
export type OverlayStatus = 'none' | 'undeclared' | 'verified' | 'stale'
export interface Campaign {
  name: string
  briefDate: string
  minSeconds: number
  maxSeconds: number
  requireTitle: boolean
  requireCaptions: boolean
  requireLogo: boolean
  logo?: string
  audio: 'optional' | 'required' | 'forbidden'
  mood: Mood
  notes: string
}
export const decisions = ['pending', 'changes', 'keep', 'skip'] as const
export interface Decision {
  state: (typeof decisions)[number]
  note: string
  seconds: number
  version: number
}
export interface BatchRow {
  index: number
  flags: string[]
  job?: string
  decision?: Decision
}
// Bind an overlay declaration to its content hash so swapping the image invalidates it.
export function overlayStatus(clip: Pick<Edit, 'overlay' | 'overlayDeclaration'>): {
  status: OverlayStatus
  role?: OverlayRole
} {
  if (!clip.overlay) return { status: 'none' }
  if (!clip.overlayDeclaration) return { status: 'undeclared' }
  if (clip.overlayDeclaration.overlay !== clip.overlay) return { status: 'stale' }
  return { status: 'verified', role: clip.overlayDeclaration.role }
}
export function checks(p: Project, index: number) {
  const c = p.clips[index],
    profile = p.campaign
  const flags: string[] = []
  if (!profile) return flags
  const seconds = (c.end - c.start) / 1e6
  if (seconds < profile.minSeconds || seconds > profile.maxSeconds) flags.push('DURATION')
  const overlay = overlayStatus(c)
  const hasFixedTitle =
    overlay.status === 'verified' && (overlay.role === 'title' || overlay.role === 'both')
  if (profile.requireTitle && !hookSpans(c).length && !hasFixedTitle) flags.push('TITLE')
  if (
    profile.requireCaptions &&
    (c.style === 'off' || !p.cues.some((t) => t.start < c.end && t.end > c.start))
  )
    flags.push('CAPTIONS')
  const lacksLogo =
    !c.overlay ||
    (profile.logo && c.overlay !== profile.logo) ||
    overlay.status === 'stale' ||
    (overlay.status === 'verified' && overlay.role === 'title')
  if (profile.requireLogo && lacksLogo) flags.push('LOGO')
  if (overlay.status === 'stale') flags.push('OVERLAY_UNVERIFIED')
  if (profile.audio === 'required' && !c.music?.enabled) flags.push('NEEDS_MUSIC')
  if (profile.audio === 'forbidden' && c.music?.enabled) flags.push('REMOVE_MUSIC')
  return flags
}
export function recommendation(profile: Campaign | null | undefined, tracks: Track[]) {
  return profile && profile.audio !== 'forbidden'
    ? tracks.find((t) => t.mood === profile.mood)
    : undefined
}
