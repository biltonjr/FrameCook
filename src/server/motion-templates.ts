import { resolve } from 'node:path'
import { z } from 'zod'
import { fps } from '../graphics.ts'
import { minMotionAssetDuration, motionAssetLimit } from '../motion-assets.ts'
import { SECOND } from '../time.ts'
import type { SceneOptions } from './scenes.ts'

const accent = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .default('#ffd76a')
const text = z.string().trim().min(1).max(70)
const stamp = z.int().min(0).max(motionAssetLimit)
const cue = z.strictObject({ start: stamp, end: stamp, text, emphasis: z.boolean().optional() })
const captions = z.strictObject({ accent, cues: z.array(cue).min(1).max(600) })
const label = z.strictObject({ accent, title: text, subtitle: text.optional() })

// Only resolve known names. Data goes through composition's encoded props channel.
export function motionTemplate(name: string, options: SceneOptions) {
  const file = name === '@captions' ? 'captions' : name === '@lower-third' ? 'lower-third' : null
  if (!file) throw Error('UNKNOWN_MOTION_TEMPLATE')
  const props = file === 'captions' ? captions.parse(options.props) : label.parse(options.props)
  const durationUs =
    options.durationUs ??
    ('cues' in props
      ? Math.max(
          minMotionAssetDuration,
          (Math.ceil((props.cues.at(-1)!.end * fps) / SECOND) * SECOND) / fps,
        )
      : 3 * SECOND)
  if ('cues' in props) {
    const frame = (us: number) => Math.ceil((us * fps) / SECOND)
    for (const [i, c] of props.cues.entries()) {
      if (
        c.start < (props.cues[i - 1]?.end ?? 0) ||
        frame(c.end) <= frame(c.start) ||
        frame(c.end) > Math.round((durationUs * fps) / SECOND)
      )
        throw Error('INVALID_TEMPLATE_TIMING')
    }
  }
  return {
    entry: resolve(import.meta.dirname, '../../motion/' + file + '.html'),
    options: { width: 920, height: 240, ...options, props, durationUs: Math.round(durationUs) },
  }
}
