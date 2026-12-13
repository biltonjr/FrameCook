import { z } from 'zod'
import { diffVariants } from './compare.ts'
import { hookMotions, hookStyles } from './hooks.ts'
import type { Edit, Project } from './model.ts'
import { clipBounds, clipSegments, minSegment, validSegments, type Segment } from './segments.ts'
import { hookSounds } from './sound.ts'

export const hookVariantSpec = z
  .object({
    label: z.string().trim().min(1).max(60).optional(),
    hook: z.string().trim().max(80).optional(),
    hookStyle: z.enum(hookStyles).optional(),
    hookMotion: z.enum(hookMotions).optional(),
    hookSound: z.enum(hookSounds).optional(),
    teaser: z
      .object({
        start: z.number().int().nonnegative(),
        end: z.number().int().positive(),
      })
      .strict()
      .refine((t) => t.end - t.start >= minSegment)
      .optional(),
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

// Move a teaser slice to the opening while keeping all source segments disjoint.
function prependTeaser(base: Edit, teaser: Segment, duration: number): Segment[] {
  if (teaser.start < 0 || teaser.end > duration || teaser.end - teaser.start < minSegment)
    throw Error('INVALID_RANGE')
  const rest: Segment[] = []
  for (const s of clipSegments(base)) {
    if (teaser.end <= s.start || teaser.start >= s.end) {
      rest.push({ start: s.start, end: s.end })
      continue
    }
    if (teaser.start - s.start >= minSegment) rest.push({ start: s.start, end: teaser.start })
    if (s.end - teaser.end >= minSegment) rest.push({ start: teaser.end, end: s.end })
  }
  const next: Segment[] = [{ start: teaser.start, end: teaser.end }, ...rest]
  if (!validSegments(next, duration)) throw Error('INVALID_RANGE')
  return next
}

export function buildHookVariants(p: Project, index: number, specs: HookVariantSpec[]) {
  const base = p.clips[index]
  if (!base) throw Error('INVALID_CLIP')
  if (p.clips.length + specs.length > 100) throw Error('TOO_MANY_CLIPS')
  return specs.map((spec, i) => {
    const suffix = String.fromCharCode(66 + i)
    const title = (spec.label ?? `${base.title} · ${suffix}`).slice(0, 120)
    const variant: Edit = {
      ...base,
      title,
      ...(spec.hook !== undefined ? { hook: spec.hook } : {}),
      ...(spec.hookStyle !== undefined ? { hookStyle: spec.hookStyle } : {}),
      ...(spec.hookMotion !== undefined ? { hookMotion: spec.hookMotion } : {}),
      ...(spec.hookSound !== undefined ? { hookSound: spec.hookSound } : {}),
    }
    if (spec.teaser) {
      const segments = prependTeaser(base, spec.teaser, p.duration)
      const bounds = clipBounds(segments)
      variant.start = bounds.start
      variant.end = bounds.end
      variant.segments = segments.length > 1 ? segments : undefined
      variant.holdAt = undefined
    }
    return { clip: variant, diff: diffVariants(base, variant) }
  })
}
