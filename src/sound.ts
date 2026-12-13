import type { Cue } from './captions.ts'
import { wordHits, focused } from './emphasis.ts'
import { zoomSpans } from './zoom.ts'
import type { Edit } from './model.ts'
import { hookSpans } from './hooks.ts'
import { clipDuration, sourceToOutput } from './segments.ts'
import { SECOND } from './time.ts'

export const sfxKinds = ['tap', 'air', 'whoosh', 'riser', 'hit', 'pop', 'ding'] as const
export type SfxKind = (typeof sfxKinds)[number]
export const hookSounds = ['off', ...sfxKinds] as const
export const wordSoundModes = ['off', 'auto', ...sfxKinds] as const
export type WordSoundMode = (typeof wordSoundModes)[number]
export const voicePresets = ['off', 'clean', 'punch'] as const
export type VoicePreset = (typeof voicePresets)[number]
export const sampleRate = 48000
export const defaultLevel = -27

// Speech-only mastering chain applied before music bed and SFX mixing.
export function voiceFilter(preset?: VoicePreset) {
  if (preset === 'clean')
    return 'highpass=f=80,acompressor=threshold=-20dB:ratio=2.5:attack=10:release=120:makeup=2,loudnorm=I=-14:TP=-1.5:LRA=11'
  if (preset === 'punch')
    return 'highpass=f=85,equalizer=f=3200:t=q:w=1.2:g=2.5,acompressor=threshold=-18dB:ratio=3.5:attack=8:release=100:makeup=3,loudnorm=I=-14:TP=-1.2:LRA=7'
  return ''
}

export function soundLeadUs(kind: SfxKind) {
  if (kind === 'riser') return 480000
  if (kind === 'whoosh') return 140000
  if (kind === 'air') return 100000
  return 0
}

export function soundDurationUs(kind: SfxKind) {
  switch (kind) {
    case 'tap':
      return 120000
    case 'air':
      return 200000
    case 'whoosh':
      return 320000
    case 'riser':
      return 550000
    case 'hit':
      return 380000
    case 'pop':
      return 85000
    case 'ding':
      return 420000
  }
}

export function soundAt(clip: Edit) {
  if (!clip.hookSound || clip.hookSound === 'off') return
  const span = hookSpans(clip).at(-1)
  if (!span) return
  if (clip.hookSound === 'riser') return Math.max(0, span.start - 400000)
  return span.start + 40000
}

// Deterministic procedural SFX. Preview and mix render identical PCM.
export function accentSamples(clip: Edit) {
  const at = soundAt(clip)
  if (at === undefined || !clip.hookSound || clip.hookSound === 'off') return
  return synth(at, clip.hookSound, clip.hookLevel ?? defaultLevel)
}

export function synth(at: number, kind: SfxKind, level: number) {
  const count = Math.round((soundDurationUs(kind) * sampleRate) / SECOND)
  const samples = new Float32Array(count)
  let peak = 0,
    seed = 42,
    slow = 0,
    fast = 0,
    bp = 0,
    lp = 0,
    oscPhase = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate
    const phase = i / (samples.length - 1)
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    fast += 0.23 * (noise - fast)
    slow += 0.065 * (noise - slow)
    let sample = 0
    if (kind === 'tap') {
      const tone =
        Math.sin(2 * Math.PI * (330 * t + 1.8 * (1 - Math.exp(-95 * t)))) +
        0.31 * Math.sin(2 * Math.PI * 720 * t)
      sample = tone * Math.min(1, i / 120) * Math.exp(-53 * t) * (1 - phase)
    } else if (kind === 'air') {
      sample = (fast - slow) * Math.sin(Math.PI * phase) ** 2
    } else if (kind === 'whoosh') {
      const sweep = 0.04 + 0.34 * Math.sin(Math.PI * phase) ** 1.4
      lp += sweep * (noise - lp)
      bp += sweep * 0.35 * (lp - bp)
      oscPhase += (2 * Math.PI * (140 - 75 * phase)) / sampleRate
      const env = Math.sin(Math.PI * phase) ** 1.6
      sample = ((lp - bp) * 1.4 + 0.18 * Math.sin(oscPhase)) * env
    } else if (kind === 'riser') {
      const freq = 180 * 4 ** phase
      oscPhase += (2 * Math.PI * freq) / sampleRate
      const cut = 0.03 + 0.42 * phase * phase
      lp += cut * (noise - lp)
      const tail = phase > 0.96 ? (1 - phase) / 0.04 : 1
      const env = phase ** 2.2 * tail
      sample = (0.55 * Math.sin(oscPhase) + 0.65 * (noise - lp)) * env
    } else if (kind === 'hit') {
      const freq = 42 + 110 * Math.exp(-26 * t)
      oscPhase += (2 * Math.PI * freq) / sampleRate
      const attack = Math.min(1, i / 96)
      const body = Math.sin(oscPhase) * Math.exp(-9.5 * t)
      const click = (fast - slow) * Math.exp(-90 * t) * 0.75
      sample = (body + click) * attack * (1 - phase ** 6)
    } else if (kind === 'pop') {
      const freq = 260 + 520 * (1 - Math.exp(-48 * t))
      oscPhase += (2 * Math.PI * freq) / sampleRate
      sample = Math.sin(oscPhase) * Math.min(1, i / 48) * Math.exp(-40 * t) * (1 - phase)
    } else if (kind === 'ding') {
      const bell =
        Math.sin(2 * Math.PI * 1046.5 * t) +
        0.42 * Math.sin(2 * Math.PI * 2093 * t) * Math.exp(-6 * t) +
        0.18 * Math.sin(2 * Math.PI * 3136 * t) * Math.exp(-12 * t)
      sample = bell * Math.min(1, i / 80) * Math.exp(-8.5 * t) * (1 - phase ** 5)
    }
    samples[i] = sample
    peak = Math.max(peak, Math.abs(sample))
  }
  const gain = peak > 0 ? 10 ** (level / 20) / peak : 0
  for (let i = 0; i < samples.length; i++) samples[i] *= gain
  return { samples, offset: Math.round((at * sampleRate) / SECOND) }
}

export const wordLevelDefault = -29

export function wordSounds(clip: import('./direction.ts').Playback, track: Cue[]) {
  const mode = clip.wordSound
  const total = clipDuration(clip)
  const events: { at: number; tap: boolean; kind?: SfxKind }[] = (clip.pins ?? []).flatMap((p) => {
    if (!p.sound) return []
    const outAt = sourceToOutput(clip, p.at)
    if (outAt === undefined) return []
    const kind: SfxKind = p.sound
    const at = Math.max(0, outAt - soundLeadUs(kind))
    return [
      kind === 'tap' || kind === 'air' ? { at, tap: kind === 'tap' } : { at, tap: false, kind },
    ]
  })
  if (!mode || mode === 'off' || !clip.keywords?.length || clip.style !== 'karaoke') return events
  const hook = soundAt(clip)
  const zooms = zoomSpans(clip)
  for (const hit of wordHits(clip, track)) {
    if (!focused(clip, hit.key)) continue
    const zooming = zooms.some((z) => z.at <= hit.at && hit.at < z.end)
    const kind: SfxKind = mode === 'auto' ? (zooming ? 'air' : 'tap') : mode
    const at = hit.outAt - soundLeadUs(kind)
    if (at < 0 || at + soundDurationUs(kind) > total) continue
    if (hook !== undefined && Math.abs(at - hook) < 900000) continue
    if (events.length >= 12) break
    if (events.some((e) => Math.abs(at - e.at) < 2500000)) continue
    events.push(
      kind === 'tap' || kind === 'air' ? { at, tap: kind === 'tap' } : { at, tap: false, kind },
    )
  }
  return events.sort((a, b) => a.at - b.at)
}

export function mixAccents(clip: Edit, track: Cue[]) {
  const hook = accentSamples(clip)
  const list = wordSounds(clip, track).map((e) =>
    synth(e.at, e.kind ?? (e.tap ? 'tap' : 'air'), clip.wordLevel ?? wordLevelDefault),
  )
  if (hook) list.push(hook)
  return list.sort((a, b) => a.offset - b.offset)
}
