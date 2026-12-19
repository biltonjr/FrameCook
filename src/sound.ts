import { sfxKinds } from './sfx.ts'
import type { Cue } from './captions.ts'
import { wordHits, focused } from './emphasis.ts'
import { zoomSpans } from './zoom.ts'
import type { Edit } from './model.ts'
import { hookSpans } from './hooks.ts'
import { clipDuration, segmentJoins, sourceToOutput } from './segments.ts'
import { SECOND } from './time.ts'

export { sfxKinds }
export type SfxKind = (typeof sfxKinds)[number]
export const hookSounds = ['off', ...sfxKinds] as const
export const hookSoundTimings = ['auto', 'open', 'turn', 'both'] as const
export type HookSoundTiming = (typeof hookSoundTimings)[number]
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
  if (kind === 'rewind') return 220000
  if (kind === 'whoosh') return 140000
  if (kind === 'air') return 100000
  if (kind === 'glitch') return 40000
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
    case 'rewind':
      return 380000
    case 'boom':
      return 620000
    case 'glitch':
      return 190000
    case 'chime':
      return 460000
  }
}

export function hookSoundTimes(clip: Edit): number[] {
  if (!clip.hookSound || clip.hookSound === 'off') return []
  const mode = clip.hookSoundAt ?? 'auto'
  const spans = hookSpans(clip)
  const turnAt = (start: number) =>
    clip.hookSound === 'riser' ? Math.max(0, start - 400000) : start + 40000
  if (mode === 'open') return [0]
  if (mode === 'both') {
    if (spans.length > 1) return [0, turnAt(spans.at(-1)!.start)]
    return [0]
  }
  const span = spans.at(-1)
  if (!span) return []
  return [turnAt(span.start)]
}

export function soundAt(clip: Edit) {
  return hookSoundTimes(clip)[0]
}

// Deterministic procedural SFX. Preview and mix render identical PCM.
export function accentSamples(clip: Edit) {
  return hookAccents(clip)[0]
}

function hookEvents(clip: Edit) {
  const kind = clip.hookSound
  if (!kind || kind === 'off') return []
  return hookSoundTimes(clip).map((at) => ({ at, kind, level: clip.hookLevel ?? defaultLevel }))
}

export function hookAccents(clip: Edit) {
  return hookEvents(clip).map(({ at, kind, level }) => synth(at, kind, level))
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
    } else if (kind === 'rewind') {
      const arch = Math.sin(Math.PI * phase)
      const freq = 260 + 1280 * arch * arch
      oscPhase += (2 * Math.PI * freq) / sampleRate
      const flutter = 0.65 + 0.35 * Math.sin(2 * Math.PI * 38 * t)
      const zip = Math.sin(oscPhase) * 0.65 + (fast - slow) * 0.85
      sample = zip * flutter * Math.sin(Math.PI * phase) ** 1.2
    } else if (kind === 'boom') {
      const freq = 31 + 68 * Math.exp(-11 * t)
      oscPhase += (2 * Math.PI * freq) / sampleRate
      const attack = Math.min(1, i / 120)
      const sub = Math.tanh(1.8 * Math.sin(oscPhase)) * Math.exp(-4.6 * t)
      const thump = Math.sin(2 * Math.PI * 170 * t) * Math.exp(-36 * t) * 0.45
      sample = (sub + thump) * attack * (1 - phase ** 5)
    } else if (kind === 'glitch') {
      const slice = Math.floor(t / 0.009)
      const gate = slice % 3 === 1 ? 0.25 : 1
      const freq = 320 + ((slice * 197) % 1100)
      oscPhase += (2 * Math.PI * freq) / sampleRate
      const crush = Math.round((Math.sin(oscPhase) * 0.6 + (fast - slow) * 0.9) * 4) / 4
      const env = Math.min(1, i / 36) * (1 - phase ** 3)
      sample = crush * gate * env
    } else if (kind === 'chime') {
      const n1 = Math.sin(2 * Math.PI * 1046.5 * t) * Math.exp(-11 * t)
      const t2 = Math.max(0, t - 0.075)
      const n2 =
        t >= 0.075
          ? (Math.sin(2 * Math.PI * 1568 * t2) +
              0.35 * Math.sin(2 * Math.PI * 3136 * t2) * Math.exp(-8 * t2)) *
            Math.min(1, t2 / 0.004) *
            Math.exp(-7.5 * t2)
          : 0
      sample = (0.7 * n1 + n2) * Math.min(1, i / 60) * (1 - phase ** 5)
    }
    samples[i] = sample
    peak = Math.max(peak, Math.abs(sample))
  }
  const gain = peak > 0 ? 10 ** (level / 20) / peak : 0
  for (let i = 0; i < samples.length; i++) samples[i] *= gain
  return { samples, offset: Math.round((at * sampleRate) / SECOND) }
}

export const wordLevelDefault = -29

export function joinSoundEvents(clip: Edit): { at: number; kind: SfxKind }[] {
  const total = clipDuration(clip)
  const out: { at: number; kind: SfxKind }[] = []
  for (const j of segmentJoins(clip)) {
    if (j.sound === 'off') continue
    const kind = j.sound
    const at = Math.max(0, j.at - soundLeadUs(kind))
    if (at + soundDurationUs(kind) <= total + 150000) out.push({ at, kind })
  }
  return out
}

function joinEvents(clip: Edit) {
  return joinSoundEvents(clip).map((e) => ({ ...e, level: clip.hookLevel ?? defaultLevel }))
}

export function joinAccents(clip: Edit) {
  return joinEvents(clip).map(({ at, kind, level }) => synth(at, kind, level))
}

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
  const hookTimes = hookSoundTimes(clip)
  const joinTimes = joinSoundEvents(clip).map((j) => j.at)
  const zooms = zoomSpans(clip)
  for (const hit of wordHits(clip, track)) {
    if (!focused(clip, hit.key)) continue
    const zooming = zooms.some((z) => z.at <= hit.at && hit.at < z.end)
    const kind: SfxKind = mode === 'auto' ? (zooming ? 'air' : 'tap') : mode
    const at = hit.outAt - soundLeadUs(kind)
    if (at < 0 || at + soundDurationUs(kind) > total) continue
    if (hookTimes.some((h) => Math.abs(at - h) < 900000)) continue
    if (joinTimes.some((j) => Math.abs(at - j) < 600000)) continue
    if (events.length >= 12) break
    if (events.some((e) => Math.abs(at - e.at) < 2500000)) continue
    events.push(
      kind === 'tap' || kind === 'air' ? { at, tap: kind === 'tap' } : { at, tap: false, kind },
    )
  }
  return events.sort((a, b) => a.at - b.at)
}

// Share the final schedule with review without allocating PCM for inspection.
export function accentEvents(clip: Edit, track: Cue[]) {
  return [
    ...wordSounds(clip, track).map((e) => ({
      at: e.at,
      kind: e.kind ?? (e.tap ? ('tap' as const) : ('air' as const)),
      level: clip.wordLevel ?? wordLevelDefault,
      origin: 'focus' as const,
    })),
    ...hookEvents(clip).map((e) => ({ ...e, origin: 'hook' as const })),
    ...joinEvents(clip).map((e) => ({ ...e, origin: 'join' as const })),
  ]
}

export function mixAccents(clip: Edit, track: Cue[]) {
  return accentEvents(clip, track)
    .map(({ at, kind, level }) => synth(at, kind, level))
    .sort((a, b) => a.offset - b.offset)
}

export type AccentChunk = { offset: number; samples: Float32Array }

// Sum overlapping SFX chunks while keeping sparse gaps intact for fast PCM writes.
export function packAccents(accents: AccentChunk[]): AccentChunk[] {
  const sorted = [...accents].sort((a, b) => a.offset - b.offset)
  const out: AccentChunk[] = []
  let i = 0
  while (i < sorted.length) {
    const start = sorted[i].offset
    let end = start + sorted[i].samples.length
    let j = i + 1
    while (j < sorted.length && sorted[j].offset < end) {
      end = Math.max(end, sorted[j].offset + sorted[j].samples.length)
      j++
    }
    if (j === i + 1) {
      out.push(sorted[i])
    } else {
      const merged = new Float32Array(end - start)
      for (let k = i; k < j; k++) {
        const delta = sorted[k].offset - start
        const src = sorted[k].samples
        for (let s = 0; s < src.length; s++) merged[delta + s] += src[s]
      }
      out.push({ offset: start, samples: merged })
    }
    i = j
  }
  return out
}
