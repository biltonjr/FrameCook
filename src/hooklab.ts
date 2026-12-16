import { z } from 'zod'
import { minAudioClipDuration, validSourceAudio } from './audio.ts'
import { defaults } from './graphics.ts'
import { visualFields } from './looks.ts'
import { diffVariants, sourceAudioChanged } from './compare.ts'
import { hookMotions, hookStyles, hookSpans } from './hooks.ts'
import type { Edit, Project } from './model.ts'
import {
  clipBounds,
  clipDuration,
  clipSegments,
  promoteRange,
  minSegment,
  validSegments,
  type Segment,
} from './segments.ts'
import { hookSounds, hookSoundTimes, hookSoundTimings } from './sound.ts'

const range = z
  .object({ start: z.number().int().nonnegative(), end: z.number().int().positive() })
  .strict()
const picture = range.refine((t) => t.end - t.start >= minSegment)

export const hookVariantSpec = z
  .object({
    label: z.string().trim().min(1).max(60).optional(),
    hook: z.string().trim().max(80).optional(),
    graphics: visualFields.graphics
      .unwrap()
      .pick({ template: true, badge: true })
      .partial()
      .optional(),
    hookStyle: z.enum(hookStyles).optional(),
    hookMotion: z.enum(hookMotions).optional(),
    hookSound: z.enum(hookSounds).optional(),
    hookSoundAt: z.enum(hookSoundTimings).optional(),
    teaser: picture.optional(),
    openingPicture: picture.optional(),
    openingAudio: range.refine((t) => t.end - t.start >= minAudioClipDuration).optional(),
    creative: z.boolean().optional(),
  })
  .strict()

export const hookLabRequest = z
  .object({
    version: z.number().int().positive(),
    index: z.number().int().nonnegative(),
    variants: z.array(hookVariantSpec).min(1).max(5),
    render: z.boolean().optional(),
  })
  .strict()

export type HookVariantSpec = z.infer<typeof hookVariantSpec>

export function hookSettings(base: Edit, spec: HookVariantSpec): Edit {
  const change = spec.graphics
  const result: Edit = {
    ...base,
    ...(spec.hook !== undefined ? { hook: spec.hook } : {}),
    ...(spec.hookStyle !== undefined ? { hookStyle: spec.hookStyle } : {}),
    ...(spec.hookMotion !== undefined ? { hookMotion: spec.hookMotion } : {}),
    ...(spec.hookSound !== undefined ? { hookSound: spec.hookSound } : {}),
    ...(spec.hookSoundAt !== undefined ? { hookSoundAt: spec.hookSoundAt } : {}),
  }
  if (change?.template || change?.badge || (base.graphics?.badge && change?.badge === '')) {
    const current = base.graphics ?? {
      ...defaults[change.template ?? 'marker'],
      matchCaptions: false,
    }
    result.graphics = { ...current, ...change }
    if (change.badge === '') delete result.graphics.badge
  }
  return result
}

// Move a teaser slice to the opening while keeping all source segments disjoint.
function prependTeaser(base: Edit, teaser: Segment, duration: number): Segment[] {
  if (teaser.start < 0 || teaser.end > duration || teaser.end - teaser.start < minSegment)
    throw Error('INVALID_RANGE')
  const next = promoteRange(base, teaser)
  if (!validSegments(next, duration)) throw Error('INVALID_RANGE')
  return next
}

// Substitute an equal amount of output time. A teaser, in contrast, moves footage.
function replaceOpening(base: Edit, shot: Segment, duration: number): Segment[] {
  const length = shot.end - shot.start
  const placed = clipSegments(base)
  const first = placed[0]
  if (length > clipDuration(base)) throw Error('INVALID_RANGE')
  if (shot.start === first.start && shot.end <= first.end && !first.speed)
    return placed.map(({ index, outStart, outEnd, ...s }) => s)
  const next: Segment[] = [shot]
  for (const { index, outStart, outEnd, ...s } of placed) {
    if (outEnd <= length) continue
    const skip = Math.max(0, length - outStart)
    next.push({ ...s, start: s.start + Math.round(skip * (s.speed ?? 1)) })
  }
  if (
    !validSegments(next, duration) ||
    clipDuration({ ...base, segments: next }) !== clipDuration(base)
  )
    throw Error('INVALID_RANGE')
  return next
}

// Check before saving or enqueueing the batch, with the same feedback in Studio.
export function variantIssue(base: Edit, variant: Edit, diff = diffVariants(base, variant)) {
  if (diff.identical) return 'IDENTICAL_VARIANT'
  if (!diff.singleVariable) return 'MULTIPLE_VARIABLES'
  if (diff.changedVariables[0] === 'hook' && !hookSpans(base).length && !hookSpans(variant).length)
    return 'INACTIVE_HOOK'
  if (
    diff.changedVariables[0] === 'audio' &&
    !sourceAudioChanged(base, variant) &&
    !hookSpans(base).length &&
    !hookSpans(variant).length &&
    !hookSoundTimes(base).length &&
    !hookSoundTimes(variant).length
  )
    return 'INACTIVE_HOOK'
}

export function buildHookVariants(p: Project, index: number, specs: HookVariantSpec[]) {
  const base = p.clips[index]
  if (!base) throw Error('INVALID_CLIP')
  if (p.clips.length + specs.length > 100) throw Error('TOO_MANY_CLIPS')
  return specs.map((spec, i) => {
    const suffix = String.fromCharCode(66 + i)
    const title = (spec.label ?? `${base.title} · ${suffix}`).slice(0, 120)
    const variant: Edit = {
      ...hookSettings(base, spec),
      title,
    }
    if (spec.teaser && spec.openingPicture) throw Error('INVALID_RANGE')
    if (spec.teaser || spec.openingPicture) {
      const segments = spec.teaser
        ? prependTeaser(base, spec.teaser, p.duration)
        : replaceOpening(base, spec.openingPicture!, p.duration)
      const bounds = clipBounds(segments)
      variant.start = bounds.start
      variant.end = bounds.end
      variant.segments = segments.length > 1 || segments[0].speed ? segments : undefined
      if (
        spec.teaser ||
        (base.holdAt !== undefined &&
          !segments.some((s) => s.start <= base.holdAt! && base.holdAt! < s.end))
      )
        variant.holdAt = undefined
    }
    if (spec.openingAudio) {
      variant.sourceAudio = [
        { at: 0, ...spec.openingAudio },
        ...(base.sourceAudio ?? []).filter((s) => s.at !== 0),
      ]
    }
    if (
      variant.sourceAudio &&
      !validSourceAudio(variant.sourceAudio, p.duration, clipDuration(variant))
    )
      throw Error('INVALID_RANGE')
    const diff = diffVariants(base, variant)
    const issue = variantIssue(base, variant, diff)
    const creative =
      spec.creative &&
      spec.openingPicture &&
      spec.openingAudio &&
      spec.hookSound === undefined &&
      spec.hookSoundAt === undefined &&
      sourceAudioChanged(base, variant) &&
      diff.changedVariables.includes('timing') &&
      diff.changedVariables.includes('audio') &&
      diff.changedVariables.length === 2
    if (issue && !(creative && issue === 'MULTIPLE_VARIABLES')) throw Error(issue)
    return { clip: variant, diff }
  })
}
