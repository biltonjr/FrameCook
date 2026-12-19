import { hookSpans } from './hooks.ts'
import type { Edit, Project } from './model.ts'
import type { Mood, Track } from './music.ts'
import { clipCues, clipDuration } from './segments.ts'
export const overlayRoles = ['title', 'logo', 'both'] as const
export type OverlayRole = (typeof overlayRoles)[number]
export interface OverlayDeclaration {
  overlay: string
  role: OverlayRole
}
export type OverlayStatus = 'none' | 'undeclared' | 'verified' | 'stale'
export interface PostRules {
  requireTitle?: boolean
  strictTitle?: boolean
  titlePrefix?: string
  allowedVerbs?: string[]
  source?: string
  hashtags?: string[]
  finalMention?: string
}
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
  vocabulary?: import('./vocabulary.ts').Vocabulary
  postRules?: PostRules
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
  postFlags: string[]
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
  const seconds = clipDuration(c) / 1e6
  if (seconds < profile.minSeconds || seconds > profile.maxSeconds) flags.push('DURATION')
  const overlay = overlayStatus(c)
  const hasFixedTitle =
    overlay.status === 'verified' && (overlay.role === 'title' || overlay.role === 'both')
  if (profile.requireTitle && !hookSpans(c).length && !hasFixedTitle) flags.push('TITLE')
  if (profile.requireCaptions && (c.style === 'off' || !clipCues(c, p.cues).length))
    flags.push('CAPTIONS')
  const hasBrandOverlay = !!c.brandOverlay && (!profile.logo || c.brandOverlay === profile.logo)
  const lacksLogo =
    !hasBrandOverlay &&
    (!c.overlay ||
      (profile.logo && c.overlay !== profile.logo) ||
      overlay.status === 'stale' ||
      (overlay.status === 'verified' && overlay.role === 'title'))
  if (profile.requireLogo && lacksLogo) flags.push('LOGO')
  if (overlay.status === 'stale') flags.push('OVERLAY_UNVERIFIED')
  if (profile.audio === 'required' && !c.music?.enabled) flags.push('NEEDS_MUSIC')
  if (profile.audio === 'forbidden' && c.music?.enabled) flags.push('REMOVE_MUSIC')
  return flags
}
const wordChar = /[\p{L}\p{N}]/u
const normalize = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
function afterPrefix(title: string, prefix: string) {
  const t = normalize(title),
    pre = normalize(prefix)
  if (!t.startsWith(pre)) return null
  const rest = t.slice(pre.length)
  if (wordChar.test(pre.slice(-1)) && rest && wordChar.test(rest[0])) return null
  return rest.trim()
}
function containsPhrase(text: string, phrase: string) {
  const hay = normalize(text),
    needle = normalize(phrase)
  if (!needle) return false
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const start = wordChar.test(needle[0]) ? '(?<![\\p{L}\\p{N}])' : ''
  const end = wordChar.test(needle.slice(-1)) ? '(?![\\p{L}\\p{N}])' : ''
  return new RegExp(start + escaped + end, 'u').test(hay)
}
function endsWithMention(text: string, mention: string) {
  const tokens = text.normalize('NFC').trim().split(/\s+/).filter(Boolean)
  const last = tokens.at(-1)
  if (!last) return false
  const target = mention.normalize('NFC').toLowerCase()
  const cleaned = last
    .replace(/[,!?;:…)]+$/u, '')
    .replace(target.endsWith('.') ? /^$/ : /\.+$/u, '')
    .toLowerCase()
  return cleaned === target
}
// Validate publication copy separately from on-screen text and rendered media.
export function postChecksFor(
  rules: PostRules | undefined,
  post: { title: string; description: string; hashtags: string },
  options?: { hasExplicitTitle?: boolean },
) {
  if (!rules) return []
  const flags: string[] = []
  const explicitTitle = options?.hasExplicitTitle ?? true
  if ((rules.requireTitle || rules.strictTitle) && (!explicitTitle || !post.title.trim()))
    flags.push('POST_TITLE')
  const rest = rules.titlePrefix ? afterPrefix(post.title, rules.titlePrefix) : undefined
  if (rules.titlePrefix && rest === null) flags.push('POST_TITLE_PREFIX')
  if (rules.allowedVerbs?.length) {
    const scope = rest !== undefined && rest !== null ? rest : post.title
    const valid = rules.allowedVerbs.some((verb) =>
      rules.strictTitle
        ? rest !== null && afterPrefix(scope, verb) !== null
        : containsPhrase(scope, verb),
    )
    if (!valid) flags.push('POST_TITLE_VERB')
  }
  const prose = rules.strictTitle
    ? post.title
    : [post.title, post.description].filter(Boolean).join(' ')
  if (rules.source && !containsPhrase(prose, rules.source)) flags.push('POST_SOURCE')
  const full = [post.title, post.description, post.hashtags].filter(Boolean).join('\n')
  if (rules.hashtags?.length) {
    const found = new Set(
      (full.normalize('NFC').match(/#[\p{L}\p{N}_]+/gu) ?? []).map((t) => t.toLowerCase()),
    )
    if (!rules.hashtags.every((t) => found.has(t.normalize('NFC').toLowerCase())))
      flags.push('POST_HASHTAGS')
  }
  if (rules.finalMention && rules.strictTitle) {
    if (!endsWithMention(post.title, rules.finalMention)) flags.push('POST_FINAL_MENTION')
  } else if (rules.finalMention) {
    const body = [post.title, post.description].filter(Boolean).join('\n')
    const tags = post.hashtags.trim()
    const onlyTags =
      !tags || tags.split(/\s+/).every((token) => /^#[\p{L}\p{N}_]+$/u.test(token.normalize('NFC')))
    if (
      !endsWithMention(full, rules.finalMention) &&
      !(onlyTags && endsWithMention(body, rules.finalMention))
    )
      flags.push('POST_FINAL_MENTION')
  }
  return flags
}
export function postChecks(p: Project, index: number) {
  const rules = p.campaign?.postRules
  if (!rules) return []
  const c = p.clips[index]
  const post = c.post ?? { title: c.title, description: '', hashtags: '' }
  return postChecksFor(rules, post, { hasExplicitTitle: !!c.post?.title.trim() })
}
export function postManualChecks(p: Project) {
  // Clickable mention resolution can only be verified on the destination social network.
  return p.campaign?.postRules?.finalMention ? ['VERIFY_MENTION_CLICKABLE'] : []
}
export function recommendation(profile: Campaign | null | undefined, tracks: Track[]) {
  return profile && profile.audio !== 'forbidden'
    ? tracks.find((t) => t.mood === profile.mood)
    : undefined
}
