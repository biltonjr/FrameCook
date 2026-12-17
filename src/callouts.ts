import { z } from 'zod'
import type { Edit } from './model.ts'
import { clipDuration, sourceToOutput } from './segments.ts'

export const captionThemes = ['classic', 'pill', 'highlight', 'punch', 'editorial'] as const
export type CaptionTheme = (typeof captionThemes)[number]

export const captionFonts = ['auto', 'modern', 'bold', 'serif', 'mono'] as const
export type CaptionFont = (typeof captionFonts)[number]

export function captionFontSpec(font: CaptionFont | undefined, theme: CaptionTheme) {
  switch (font) {
    case 'modern':
      return {
        ass: 'Open Sans',
        css: "'Open Sans', 'Manrope Variable', 'DejaVu Sans', sans-serif",
        serif: false,
      }
    case 'bold':
      return {
        ass: 'Open Sans Condensed',
        css: "'Open Sans Condensed', 'DejaVu Sans Condensed', 'DejaVu Sans', sans-serif",
        serif: false,
      }
    case 'serif':
      return {
        ass: 'Noto Serif',
        css: "'Noto Serif', 'DejaVu Serif', Georgia, serif",
        serif: true,
      }
    case 'mono':
      return {
        ass: 'DejaVu Sans Mono',
        css: "'IBM Plex Mono', 'DejaVu Sans Mono', monospace",
        serif: false,
      }
    default:
      if (theme === 'punch')
        return {
          ass: 'DejaVu Sans Condensed',
          css: "'DejaVu Sans Condensed', 'DejaVu Sans', sans-serif",
          serif: false,
        }
      if (theme === 'editorial')
        return {
          ass: 'DejaVu Serif',
          css: "'DejaVu Serif', Georgia, serif",
          serif: true,
        }
      return {
        ass: 'DejaVu Sans',
        css: "'DejaVu Sans', sans-serif",
        serif: false,
      }
  }
}

export const calloutStyles = ['stat', 'quote', 'alert', 'lower'] as const
export type CalloutStyle = (typeof calloutStyles)[number]

export const calloutPositions = ['top', 'middle', 'bottom'] as const
export type CalloutPosition = (typeof calloutPositions)[number]

export const maxCallouts = 8

export const calloutSchema = z
  .object({
    at: z.number().int().nonnegative(),
    duration: z.number().int().min(400000).max(6000000),
    text: z.string().trim().min(1).max(48),
    subtext: z.string().trim().max(72).optional(),
    style: z.enum(calloutStyles).default('stat'),
    position: z.enum(calloutPositions).default('top'),
  })
  .strict()

export type Callout = z.infer<typeof calloutSchema>

export interface PlacedCallout extends Callout {
  outStart: number
  outEnd: number
}

// Project source-clock callouts onto the ordered output clock so segment reorders carry them cleanly.
export function clipCallouts(
  clip: Pick<Edit, 'start' | 'end' | 'segments' | 'callouts'>,
): PlacedCallout[] {
  if (!clip.callouts?.length) return []
  const total = clipDuration(clip)
  const placed: PlacedCallout[] = []
  for (const c of clip.callouts) {
    const outStart = sourceToOutput(clip, c.at)
    if (outStart === undefined || outStart >= total) continue
    const outEnd = Math.min(total, outStart + c.duration)
    if (outEnd - outStart < 200000) continue
    placed.push({ ...c, outStart, outEnd })
  }
  return placed.sort((a, b) => a.outStart - b.outStart)
}

export function calloutTopPct(position: CalloutPosition) {
  return position === 'middle' ? 38 : position === 'bottom' ? 64 : 19
}

export function calloutMarginV(position: CalloutPosition) {
  return Math.round(19.2 * calloutTopPct(position))
}

export const captionScaleRange = [75, 150] as const

export function captionSize(clip: Pick<Edit, 'captionTheme' | 'captionBand' | 'captionScale'>) {
  return Math.round((baseCaptionSize(clip) * (clip.captionScale ?? 100)) / 100)
}

function baseCaptionSize({
  captionTheme,
  captionBand,
}: Pick<Edit, 'captionTheme' | 'captionBand'>) {
  switch (captionTheme) {
    case 'punch':
      return captionBand ? 94 : 82
    case 'pill':
      return captionBand ? 76 : 66
    case 'highlight':
      return captionBand ? 84 : 74
    case 'editorial':
      return captionBand ? 72 : 64
    default:
      return captionBand ? 83 : 71
  }
}

export const calloutSubSize = 38
export const calloutMetrics: Record<CalloutStyle, { size: number; pad: number }> = {
  stat: { size: 76, pad: 36 },
  alert: { size: 66, pad: 32 },
  quote: { size: 56, pad: 32 },
  lower: { size: 50, pad: 44 },
}

function textWidthPx(text: string, size: number) {
  let units = 0
  for (const ch of text) {
    if (/[ iIl1.,:;¡!|·'"()[\]/]/u.test(ch)) units += 0.3
    else if (/[MW@%]/u.test(ch)) units += 0.84
    else if (/\p{Lu}/u.test(ch)) units += 0.6
    else units += 0.54
  }
  return Math.round(units * size)
}

export function calloutWidthPx(item: Pick<Callout, 'text' | 'subtext' | 'style'>) {
  const { size, pad } = calloutMetrics[item.style]
  const main = textWidthPx(item.text, size)
  const sub = item.subtext ? textWidthPx(item.subtext, calloutSubSize) : 0
  return Math.max(main, sub) + pad
}
