import { gainOffset, gainCurveSchema } from './gain.ts'
import { z } from 'zod'
import type { Edit } from './model.ts'
import { clipDuration, sourceToOutput } from './segments.ts'

export const audioAssetId = z.string().regex(/^[a-f0-9]{64}$/)
export const audioAnchors = ['output', 'source'] as const
export type AudioAnchor = (typeof audioAnchors)[number]

export const minAudioClipDuration = 50_000
export const maxAudioClipDuration = 120_000_000
export const maxAudioClips = 16

const us = z.number().int().nonnegative()

// A replacement on the output clock. Gaps retain the synchronous recording.
export const sourceAudioSchema = z.object({ at: us, start: us, end: us }).strict()
export type SourceAudio = z.infer<typeof sourceAudioSchema>

export function validSourceAudio(items: SourceAudio[], duration: number, length: number) {
  let cursor = 0
  if (items.length > maxAudioClips) return false
  for (const { at, start, end } of items) {
    if (
      ![at, start, end].every(Number.isSafeInteger) ||
      at < cursor ||
      start < 0 ||
      end > duration ||
      end - start < minAudioClipDuration ||
      end - start > length - at
    )
      return false
    cursor = at + (end - start)
  }
  return true
}

export interface AudioAsset {
  id: string
  name: string
  duration: number
}

export const audioClipSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{1,40}$/),
    asset: audioAssetId,
    at: us,
    anchor: z.enum(audioAnchors).optional(),
    offset: us.max(maxAudioClipDuration).default(0),
    duration: us.min(minAudioClipDuration).max(maxAudioClipDuration),
    gain: z.number().min(-48).max(6).optional(),
    gainCurve: gainCurveSchema.optional(),
    fadeIn: us.max(5_000_000).optional(),
    fadeOut: us.max(5_000_000).optional(),
    muted: z.boolean().optional(),
  })
  .strict()

export type AudioClip = z.infer<typeof audioClipSchema>

export interface PlacedAudioClip extends AudioClip {
  index: number
  outStart: number
  outEnd: number
  resolvedGain: number
  resolvedFadeIn: number
  resolvedFadeOut: number
}

export function hasActiveAudioClips(clip: Pick<Edit, 'audioClips'>): boolean {
  return !!clip.audioClips?.some((c) => !c.muted)
}

export function clipAudioClips(
  clip: Pick<Edit, 'start' | 'end' | 'segments' | 'audioClips'>,
): PlacedAudioClip[] {
  if (!clip.audioClips?.length) return []
  const total = clipDuration(clip)
  if (total <= 0) return []
  const placed: PlacedAudioClip[] = []
  for (const [index, item] of clip.audioClips.entries()) {
    if (item.muted) continue
    const anchor = item.anchor ?? 'output'
    const outStart = anchor === 'source' ? sourceToOutput(clip, item.at) : item.at
    if (outStart === undefined || outStart < 0 || outStart >= total) continue
    const outEnd = Math.min(total, outStart + item.duration)
    if (outEnd - outStart < 40_000) continue
    placed.push({
      ...item,
      index,
      outStart,
      outEnd,
      resolvedGain: item.gain ?? -6,
      resolvedFadeIn: item.fadeIn ?? 0,
      resolvedFadeOut: item.fadeOut ?? 0,
    })
  }
  return placed.sort((a, b) => a.outStart - b.outStart || a.index - b.index)
}

export function audioClipGainAt(
  item: Pick<PlacedAudioClip, 'resolvedGain' | 'gainCurve' | 'resolvedFadeIn' | 'resolvedFadeOut'>,
  elapsedUs: number,
  durationUs: number,
): number {
  if (elapsedUs < 0 || elapsedUs > durationUs || durationUs <= 0) return 0
  let env = 1
  if (item.resolvedFadeIn > 0 && elapsedUs < item.resolvedFadeIn) {
    env = Math.min(env, elapsedUs / item.resolvedFadeIn)
  }
  const rem = durationUs - elapsedUs
  if (item.resolvedFadeOut > 0 && rem < item.resolvedFadeOut) {
    env = Math.min(env, rem / item.resolvedFadeOut)
  }
  return Math.max(0, env) * 10 ** ((item.resolvedGain + gainOffset(item.gainCurve, elapsedUs)) / 20)
}
