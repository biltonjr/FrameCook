import { keywordZooms } from './zoom.ts'
import type { Cue } from './captions.ts'
import { hookSounds, hookSoundTimings, voicePresets, wordSoundModes } from './sound.ts'
import { captionMotions, focused, wordHits, suggestKeys } from './emphasis.ts'
import { z } from 'zod'
import { captionFonts, captionScaleRange, captionThemes } from './callouts.ts'
import { designs, defaults } from './graphics.ts'
import { hookMotions, hookStyles } from './hooks.ts'
import type { Edit } from './model.ts'

export const visualFields = {
  captionMotion: z.enum(captionMotions).optional(),
  captionTheme: z.enum(captionThemes).optional(),
  captionScale: z.number().int().min(captionScaleRange[0]).max(captionScaleRange[1]).optional(),
  captionFont: z.enum(captionFonts).optional(),
  highlightColor: z
    .string()
    .regex(/^#[a-f0-9]{6}$/i)
    .optional(),
  keywordColor: z
    .string()
    .regex(/^#[a-f0-9]{6}$/i)
    .optional(),
  progressBar: z.boolean().optional(),
  graphics: z
    .object({
      template: z.enum(designs),
      color: z.string().regex(/^#[a-f0-9]{6}$/i),
      pace: z.number().min(0.6).max(1.6),
      matchCaptions: z.boolean(),
      focus: z.number().int().min(0).max(79).optional(),
      badge: z.string().trim().max(32).optional(),
    })
    .strict()
    .optional(),
  wordWindow: z.union([z.literal(1), z.literal(2), z.literal(4)]).optional(),
  style: z.enum(['gold', 'white', 'karaoke', 'off']),
  position: z.number().min(10).max(60),
  hookMotion: z.enum(hookMotions).optional(),
  hookStyle: z.enum(hookStyles).optional(),
  hookDuration: z.number().int().min(500000).max(5000000).optional(),
  hookTop: z.number().min(3).max(50).optional(),
}
// Word emphasis belongs to the destination text. Keep assets, geometry and audio out of presets.
const lookSchema = z.object({
  ...visualFields,
  graphics: visualFields.graphics.unwrap().omit({ focus: true, badge: true }).strip().optional(),
})
export type Look = z.infer<typeof lookSchema>
export const lookOf = (clip: Edit) => lookSchema.parse(clip)
const level = z.number().int().min(-36).max(-18)
const treatment = z.object({
  keys: z.number().int().min(0).max(12),
  boost: z.number().int().min(0).max(15),
  hookSound: z.enum(hookSounds),
  hookSoundAt: z.enum(hookSoundTimings).optional(),
  hookLevel: level,
  wordSound: z.enum(wordSoundModes),
  wordLevel: level,
  voice: z.enum(voicePresets).optional(),
})
const library = z.array(
  z.object({
    name: z.string().trim().min(1).max(48),
    look: lookSchema,
    treatment: treatment.optional(),
  }),
)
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
    treatment: {
      keys: 3,
      boost: 5,
      hookSound: 'tap',
      hookLevel: -30,
      wordSound: 'auto',
      wordLevel: -31,
    },
    look: {
      captionMotion: 'keys',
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
    treatment: {
      keys: 5,
      boost: 10,
      hookSound: 'air',
      hookLevel: -24,
      wordSound: 'auto',
      wordLevel: -25,
    },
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
    treatment: {
      keys: 2,
      boost: 3,
      hookSound: 'off',
      hookLevel: -30,
      wordSound: 'off',
      wordLevel: -30,
    },
    look: {
      graphics: defaults.editorial,
      hookStyle: 'classic',
      hookDuration: 3500000,
      style: 'white',
      captionTheme: 'editorial',
      position: 18,
    },
  },
  {
    name: 'Finance',
    treatment: {
      keys: 3,
      boost: 4,
      hookSound: 'ding',
      hookLevel: -28,
      wordSound: 'tap',
      wordLevel: -30,
      voice: 'clean',
    },
    look: {
      captionMotion: 'keys',
      captionTheme: 'pill',
      progressBar: true,
      graphics: defaults.editorial,
      hookStyle: 'split',
      hookDuration: 3000000,
      style: 'karaoke',
      wordWindow: 2,
      position: 18,
    },
  },
  {
    name: 'Sports',
    treatment: {
      keys: 5,
      boost: 11,
      hookSound: 'hit',
      hookLevel: -23,
      wordSound: 'whoosh',
      wordLevel: -25,
      voice: 'punch',
    },
    look: {
      captionMotion: 'all',
      captionTheme: 'punch',
      progressBar: true,
      graphics: defaults.impact,
      hookStyle: 'classic',
      hookDuration: 1800000,
      style: 'karaoke',
      wordWindow: 1,
      position: 22,
    },
  },
  {
    name: 'Comedy',
    treatment: {
      keys: 4,
      boost: 6,
      hookSound: 'pop',
      hookLevel: -26,
      wordSound: 'pop',
      wordLevel: -28,
      voice: 'punch',
    },
    look: {
      captionMotion: 'keys',
      captionTheme: 'pill',
      graphics: defaults.marker,
      hookStyle: 'split',
      hookDuration: 2600000,
      style: 'karaoke',
      wordWindow: 2,
      position: 19,
    },
  },
] satisfies Library

export function applyLook(clip: Edit, look: Look): Edit {
  const {
    graphics,
    hookStyle,
    hookDuration,
    hookMotion,
    hookTop,
    style,
    position,
    wordWindow,
    captionTheme,
    captionFont,
    captionScale,
    highlightColor,
    keywordColor,
    progressBar,
  } = look
  const hidden = clip.hookStyle === 'off'
  return {
    ...clip,
    captionMotion: look.captionMotion,
    captionTheme,
    captionFont,
    captionScale,
    highlightColor,
    keywordColor,
    progressBar,
    graphics: graphics && {
      ...graphics,
      focus: clip.graphics?.focus,
      ...(clip.graphics?.badge ? { badge: clip.graphics.badge } : {}),
    },
    hookStyle: hidden ? 'off' : hookStyle,
    hookMotion,
    hookDuration,
    hookTop,
    style: clip.style === 'off' ? 'off' : style,
    position,
    wordWindow,
  }
}

export function presetOf(name: string, clip: Edit): Library[number] {
  return {
    name,
    look: lookOf(clip),
    treatment: {
      keys: clip.keywords?.length ?? 0,
      boost: clip.zoomBeats?.[0]?.amount ?? 0,
      hookSound: clip.hookSound ?? 'off',
      ...(clip.hookSoundAt && clip.hookSoundAt !== 'auto' ? { hookSoundAt: clip.hookSoundAt } : {}),
      hookLevel: clip.hookLevel ?? -27,
      wordSound: clip.wordSound ?? 'off',
      wordLevel: clip.wordLevel ?? -29,
      ...(clip.voice && clip.voice !== 'off' ? { voice: clip.voice } : {}),
    },
  }
}

// Compute the proposed edit from the destination transcript. Never borrow another clip's anchors.
export function applyTemplate(clip: Edit, preset: Library[number], cues: Cue[]): Edit {
  const result = applyLook(clip, preset.look)
  const options = preset.treatment
  if (!options) return result
  const { keys, boost, hookSound, hookSoundAt, hookLevel, wordSound, wordLevel, voice } = options
  const suggestions = keys && !clip.keywords ? suggestKeys(clip, cues).slice(0, keys) : []
  const keywords = clip.keywords ?? (suggestions.length ? suggestions : undefined)
  // Keep the reserved artwork gap on clips using a separate footer or a lower panel.
  if ((clip.captionBand && clip.overlay) || clip.layout === 'split-photo')
    result.position = clip.position
  const next = {
    ...result,
    keywords,
    hookSound,
    ...(hookSoundAt ? { hookSoundAt } : {}),
    hookLevel,
    wordSound,
    wordLevel,
    ...(voice ? { voice } : {}),
  }
  if (!boost || clip.zoomBeats?.length || !keywords?.length) return next
  const hits = wordHits(next, cues).filter((h) => focused(next, h.key))
  next.zoomBeats = keywordZooms(next, hits).map((z) => ({ ...z, amount: boost }))
  return next
}
