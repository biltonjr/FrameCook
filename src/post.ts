import { postChecksFor, type PostRules } from './campaign.ts'
import { hookSpans } from './hooks.ts'
import type { Platform } from './layout.ts'
import { platforms } from './layout.ts'
import type { Edit, PlatformPostOverride, Publication } from './model.ts'

export type PostPlatformWarning =
  'EMPTY_TITLE' | 'TITLE_TOO_LONG' | 'CAPTION_TOO_LONG' | 'TOO_MANY_HASHTAGS'

export interface PlatformPostSpec {
  platform: Platform
  mode: 'single' | 'split'
  maxTitle?: number
  maxBody: number
  foldChars?: number
  maxHashtags: number
}

export const platformPostSpecs: Record<Platform, PlatformPostSpec> = {
  tiktok: {
    platform: 'tiktok',
    mode: 'single',
    maxBody: 4000,
    foldChars: 120,
    maxHashtags: 10,
  },
  reels: {
    platform: 'reels',
    mode: 'single',
    maxBody: 2200,
    foldChars: 125,
    maxHashtags: 30,
  },
  shorts: {
    platform: 'shorts',
    mode: 'split',
    maxTitle: 100,
    maxBody: 5000,
    maxHashtags: 15,
  },
}

export interface TailoredPost {
  platform: Platform
  mode: 'single' | 'split'
  customized: boolean
  title: string
  description: string
  hashtags: string
  /** Copy-ready caption for single-field platforms, or description+hashtags for Shorts. */
  body: string
  /** Ready-to-save text file content for delivery archives. */
  fileText: string
  chars: {
    title: number
    body: number
    total: number
    titleLimit?: number
    bodyLimit: number
  }
  hashtagCount: number
  hashtagLimit: number
  overFold: boolean
  warnings: PostPlatformWarning[]
}

export function charCount(text: string) {
  return [...text.normalize('NFC')].length
}

export function countHashtags(text: string) {
  return (text.normalize('NFC').match(/#[\p{L}\p{N}_]+/gu) ?? []).length
}

export function basePost(
  clip: Pick<Edit, 'title' | 'post' | 'hook' | 'graphics'>,
  fallbackDescription?: string,
): Publication {
  if (clip.post) return clip.post
  const description =
    fallbackDescription ??
    hookSpans(clip as Edit)
      .map((s) => s.text)
      .join(' ')
  return { title: clip.title, description, hashtags: '' }
}

export function hasPlatformOverride(override?: PlatformPostOverride) {
  return Boolean(
    override &&
    (override.title !== undefined ||
      override.description !== undefined ||
      override.hashtags !== undefined),
  )
}

export function resolvePlatformPost(post: Publication, platform: Platform) {
  const override = post.platforms?.[platform]
  const customized = hasPlatformOverride(override)
  const title = (override?.title !== undefined ? override.title : post.title).trim()
  const description = (
    override?.description !== undefined ? override.description : post.description
  ).trim()
  const hashtags = (override?.hashtags !== undefined ? override.hashtags : post.hashtags).trim()
  return { title, description, hashtags, customized }
}

export function formatPlatformPost(post: Publication, platform: Platform): TailoredPost {
  const spec = platformPostSpecs[platform]
  const { title, description, hashtags, customized } = resolvePlatformPost(post, platform)
  let body: string
  let fileText: string
  if (spec.mode === 'split') {
    body = [description, hashtags].filter(Boolean).join('\n\n')
    const sections = [`Title:\n${title}`]
    if (body) sections.push(`Description:\n${body}`)
    fileText = sections.join('\n\n') + '\n'
  } else if (platform === 'tiktok') {
    const prose = [title, description].filter(Boolean).join('\n')
    body = [prose, hashtags].filter(Boolean).join('\n\n')
    fileText = (body ? body : '') + '\n'
  } else {
    body = [title, description, hashtags].filter(Boolean).join('\n\n')
    fileText = (body ? body : '') + '\n'
  }
  const titleChars = charCount(title)
  const bodyChars = charCount(body)
  const totalChars = spec.mode === 'split' ? titleChars + bodyChars : bodyChars
  const hashtagCount = countHashtags(
    spec.mode === 'split' ? [title, body].filter(Boolean).join('\n') : body,
  )
  const warnings: PostPlatformWarning[] = []
  if (spec.mode === 'split' && !title) warnings.push('EMPTY_TITLE')
  if (spec.maxTitle !== undefined && titleChars > spec.maxTitle) warnings.push('TITLE_TOO_LONG')
  if (bodyChars > spec.maxBody) warnings.push('CAPTION_TOO_LONG')
  if (hashtagCount > spec.maxHashtags) warnings.push('TOO_MANY_HASHTAGS')
  const overFold = spec.foldChars !== undefined && titleChars > spec.foldChars
  return {
    platform,
    mode: spec.mode,
    customized,
    title,
    description,
    hashtags,
    body,
    fileText,
    chars: {
      title: titleChars,
      body: bodyChars,
      total: totalChars,
      ...(spec.maxTitle !== undefined ? { titleLimit: spec.maxTitle } : {}),
      bodyLimit: spec.maxBody,
    },
    hashtagCount,
    hashtagLimit: spec.maxHashtags,
    overFold,
    warnings,
  }
}

export function tailorAllPosts(post: Publication): Record<Platform, TailoredPost> {
  return Object.fromEntries(platforms.map((p) => [p, formatPlatformPost(post, p)])) as Record<
    Platform,
    TailoredPost
  >
}

export interface CheckedTailoredPost extends TailoredPost {
  campaignChecks: string[]
}

export function tailorClipPosts(
  clip: Pick<Edit, 'title' | 'post' | 'hook' | 'graphics'>,
  rules?: PostRules,
  fallbackDescription?: string,
): Record<Platform, CheckedTailoredPost> {
  const post = basePost(clip, fallbackDescription)
  const all = tailorAllPosts(post)
  return Object.fromEntries(
    platforms.map((plat) => {
      const tailored = all[plat]
      const hasExplicitTitle = Boolean(
        clip.post?.title.trim() || clip.post?.platforms?.[plat]?.title?.trim(),
      )
      return [
        plat,
        {
          ...tailored,
          campaignChecks: postChecksFor(rules, tailored, { hasExplicitTitle }),
        },
      ]
    }),
  ) as Record<Platform, CheckedTailoredPost>
}

export function cleanPlatformOverrides(
  overrides?: Partial<Record<Platform, PlatformPostOverride>>,
): Partial<Record<Platform, PlatformPostOverride>> | undefined {
  if (!overrides) return undefined
  const next: Partial<Record<Platform, PlatformPostOverride>> = {}
  for (const p of platforms) {
    const o = overrides[p]
    if (!hasPlatformOverride(o)) continue
    const clean: PlatformPostOverride = {}
    if (o!.title !== undefined) clean.title = o!.title
    if (o!.description !== undefined) clean.description = o!.description
    if (o!.hashtags !== undefined) clean.hashtags = o!.hashtags
    next[p] = clean
  }
  return Object.keys(next).length ? next : undefined
}
