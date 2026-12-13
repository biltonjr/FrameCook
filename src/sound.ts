import type { Edit } from './model.ts'
import { hookSpans } from './hooks.ts'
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
  const tap = clip.hookSound === 'tap'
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
  const gain = 10 ** ((clip.hookLevel ?? defaultLevel) / 20) / peak
  for (let i = 0; i < samples.length; i++) samples[i] *= gain
  return { samples, offset: Math.round((at * sampleRate) / SECOND) }
}
