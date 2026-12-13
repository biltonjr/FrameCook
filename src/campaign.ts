import { hookSpans } from './hooks.ts'
import type { Project } from './model.ts'
import type { Mood, Track } from './music.ts'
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
export function checks(p: Project, index: number) {
  const c = p.clips[index],
    profile = p.campaign
  const flags: string[] = []
  if (!profile) return flags
  const seconds = (c.end - c.start) / 1e6
  if (seconds < profile.minSeconds || seconds > profile.maxSeconds) flags.push('DURATION')
  if (profile.requireTitle && !hookSpans(c).length) flags.push('TITLE')
  if (
    profile.requireCaptions &&
    (c.style === 'off' || !p.cues.some((t) => t.start < c.end && t.end > c.start))
  )
    flags.push('CAPTIONS')
  if (profile.requireLogo && (!c.overlay || (profile.logo && c.overlay !== profile.logo)))
    flags.push('LOGO')
  if (profile.audio === 'required' && !c.music?.enabled) flags.push('NEEDS_MUSIC')
  if (profile.audio === 'forbidden' && c.music?.enabled) flags.push('REMOVE_MUSIC')
  return flags
}
export function recommendation(profile: Campaign | null | undefined, tracks: Track[]) {
  return profile && profile.audio !== 'forbidden'
    ? tracks.find((t) => t.mood === profile.mood)
    : undefined
}
