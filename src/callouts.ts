import { z } from 'zod'
import type { Edit } from './model.ts'
import { clipDuration, sourceToOutput } from './segments.ts'

export const captionThemes = ['classic', 'pill', 'punch', 'editorial'] as const
export type CaptionTheme = (typeof captionThemes)[number]

export const calloutStyles = ['stat', 'quote', 'alert'] as const
export type CalloutStyle = (typeof calloutStyles)[number]

export const calloutPositions = ['top', 'middle'] as const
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
  return position === 'middle' ? 38 : 19
}

export function calloutMarginV(position: CalloutPosition) {
  return Math.round(19.2 * calloutTopPct(position))
}
