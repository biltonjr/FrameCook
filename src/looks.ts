import { captionMotions } from './emphasis.ts'
import { z } from 'zod'
import { designs, defaults } from './graphics.ts'
import { hookMotions, hookStyles } from './hooks.ts'
import type { Edit } from './model.ts'

export const visualFields = {
  captionMotion: z.enum(captionMotions).optional(),
  graphics: z
    .object({
      template: z.enum(designs),
      color: z.string().regex(/^#[a-f0-9]{6}$/i),
      pace: z.number().min(0.6).max(1.6),
      matchCaptions: z.boolean(),
      focus: z.number().int().min(0).max(79).optional(),
    })
    .strict()
    .optional(),
  wordWindow: z.union([z.literal(1), z.literal(2), z.literal(4)]).optional(),
  style: z.enum(['gold', 'white', 'karaoke', 'off']),
  position: z.number().min(10).max(45),
  hookMotion: z.enum(hookMotions).optional(),
  hookStyle: z.enum(hookStyles).optional(),
  hookDuration: z.number().int().min(500000).max(5000000).optional(),
  hookTop: z.number().min(3).max(40).optional(),
}
// Word emphasis belongs to the destination text. Keep assets, geometry and audio out of presets.
const lookSchema = z.object({
  ...visualFields,
  graphics: visualFields.graphics.unwrap().omit({ focus: true }).strip().optional(),
})
export type Look = z.infer<typeof lookSchema>
export const lookOf = (clip: Edit) => lookSchema.parse(clip)
const library = z.array(z.object({ name: z.string().trim().min(1).max(48), look: lookSchema }))
export type Library = z.infer<typeof library>

export function readLibrary(raw: string | null): Library {
  if (!raw) return []
  try {
    return library.parse(JSON.parse(raw))
  } catch {
    return []
  }
}

export const starters = [
  {
    name: 'Podcast',
    look: {
      graphics: defaults.marker,
      hookStyle: 'split',
      hookDuration: 3200000,
      style: 'karaoke',
      wordWindow: 2,
      position: 16,
    },
  },
  {
    name: 'Gaming',
    look: {
      captionMotion: 'all',
      graphics: defaults.impact,
      hookStyle: 'classic',
      hookDuration: 1800000,
      style: 'karaoke',
      wordWindow: 1,
      position: 22,
    },
  },
  {
    name: 'Editorial',
    look: {
      graphics: defaults.editorial,
      hookStyle: 'classic',
      hookDuration: 3500000,
      style: 'white',
      position: 18,
    },
  },
] satisfies Library

export function applyLook(clip: Edit, look: Look): Edit {
  const { graphics, hookStyle, hookDuration, hookMotion, hookTop, style, position, wordWindow } =
    look
  const hidden = clip.hookStyle === 'off'
  return {
    ...clip,
    captionMotion: look.captionMotion,
    graphics: graphics && { ...graphics, focus: clip.graphics?.focus },
    hookStyle: hidden ? 'off' : hookStyle,
    hookMotion,
    hookDuration,
    hookTop,
    style: clip.style === 'off' ? 'off' : style,
    position,
    wordWindow,
  }
}
