import type { Cue } from './captions.ts'
import { wordHits, focused } from './emphasis.ts'
import { zoomSpans } from './zoom.ts'
import type { Edit } from './model.ts'
import { hookSpans } from './hooks.ts'
import { clipDuration, sourceToOutput } from './segments.ts'
import { SECOND } from './time.ts'

export const hookSounds = ['off', 'tap', 'air'] as const
export const sampleRate = 48000
export const defaultLevel = -27

export function soundAt(clip: Edit) {
  if (!clip.hookSound || clip.hookSound === 'off') return
  const span = hookSpans(clip).at(-1)
  if (span) return span.start + 40000
}

// Deterministic damped tap and filtered air. Preview and mix use identical PCM.
export function accentSamples(clip: Edit) {
  const at = soundAt(clip)
  if (at === undefined) return
  return synth(at, clip.hookSound === 'tap', clip.hookLevel ?? defaultLevel)
}
function synth(at: number, tap: boolean, level: number) {
  const samples = new Float32Array(tap ? 5760 : 9600)
  let peak = 0,
    seed = 42,
    slow = 0,
    fast = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate
    const phase = i / (samples.length - 1)
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    fast += 0.23 * (noise - fast)
    slow += 0.065 * (noise - slow)
    const tone =
      Math.sin(2 * Math.PI * (330 * t + 1.8 * (1 - Math.exp(-95 * t)))) +
      0.31 * Math.sin(2 * Math.PI * 720 * t)
    const sample = tap
      ? tone * Math.min(1, i / 120) * Math.exp(-53 * t) * (1 - phase)
      : (fast - slow) * Math.sin(Math.PI * phase) ** 2
    samples[i] = sample
    peak = Math.max(peak, Math.abs(sample))
  }
  const gain = 10 ** (level / 20) / peak
  for (let i = 0; i < samples.length; i++) samples[i] *= gain
  return { samples, offset: Math.round((at * sampleRate) / SECOND) }
}

export const wordLevelDefault = -29

export function wordSounds(clip: import('./direction.ts').Playback, track: Cue[]) {
  const mode = clip.wordSound
  const total = clipDuration(clip)
  const events = (clip.pins ?? []).flatMap((p) => {
    if (!p.sound) return []
    const outAt = sourceToOutput(clip, p.at)
    if (outAt === undefined) return []
    return [{ at: outAt - (p.sound === 'air' ? 100000 : 0), tap: p.sound === 'tap' }]
  })
  if (!mode || mode === 'off' || !clip.keywords?.length || clip.style !== 'karaoke') return events
  const hook = soundAt(clip)
  const zooms = zoomSpans(clip)
  for (const hit of wordHits(clip, track)) {
    if (!focused(clip, hit.key)) continue
    const zooming = zooms.some((z) => z.at <= hit.at && hit.at < z.end)
    const tap = mode === 'tap' || (mode === 'auto' && !zooming)
    const at = hit.outAt - (tap ? 0 : 100000)
    if (at < 0 || at + (tap ? 120000 : 200000) > total) continue
    if (hook !== undefined && Math.abs(at - hook) < 900000) continue
    if (events.length >= 12) break
    if (events.some((e) => Math.abs(at - e.at) < 2500000)) continue
    events.push({ at, tap })
  }
  return events.sort((a, b) => a.at - b.at)
}
export function mixAccents(clip: Edit, track: Cue[]) {
  const hook = accentSamples(clip)
  const list = wordSounds(clip, track).map((e) =>
    synth(e.at, e.tap, clip.wordLevel ?? wordLevelDefault),
  )
  if (hook) list.push(hook)
  return list.sort((a, b) => a.offset - b.offset)
}
