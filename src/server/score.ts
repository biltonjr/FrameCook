import { sampleRate } from '../sound.ts'

type Voice = 'keys' | 'strings' | 'pizzicato' | 'marimba' | 'kick' | 'hat' | 'snare'
type Play = (voice: Voice, beat: number, pitch: number, gain: number) => void
type Bar = (play: Play, bar: number, progress: number) => void

// Synthesize each pitch once per take, then sequence notes on the absolute beat grid.
function instrument(voice: Voice, pitch: number) {
  const hz = 440 * 2 ** ((pitch - 69) / 12)
  const seconds = {
    keys: 3,
    strings: 4,
    pizzicato: 0.56,
    marimba: 0.86,
    kick: 0.48,
    hat: 0.17,
    snare: 0.26,
  }[voice]
  const samples = new Float32Array(seconds * sampleRate)
  let seed = 29,
    low = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate
    const p = 2 * Math.PI * hz * t
    const onset = Math.min(1, t * 330)
    const fade = Math.min(1, (seconds - t) * 22)
    let x
    if (voice === 'kick') {
      const phase = p + 16 * (1 - Math.exp(-57 * t))
      x = (Math.sin(phase) + 0.35 * Math.sin(2 * phase)) * Math.exp(-12 * t)
    } else if (voice === 'hat' || voice === 'snare') {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const noise = seed / 2147483648 - 1
      low += (noise - low) * (voice === 'hat' ? 0.66 : 0.19)
      x =
        voice === 'hat'
          ? (noise - low) * Math.exp(-46 * t) * 1.8
          : (low * 1.6 + 0.52 * Math.sin(p)) * Math.exp(-21 * t)
    } else if (voice === 'strings') {
      const swell = Math.sin((Math.PI * t) / seconds) ** 1.6
      const vibrato = 0.12 * Math.sin(31 * t)
      x =
        swell *
        (0.6 * Math.sin(p + vibrato) +
          0.36 * Math.sin(1.004 * p) +
          0.32 * Math.sin(1.996 * p) +
          0.17 * Math.sin(3.006 * p))
    } else if (voice === 'keys') {
      const hammer = Math.exp(-8 * t) * (0.36 * Math.sin(p * 3.007) + 0.22 * Math.sin(p * 5.035))
      x = Math.exp(-1.72 * t) * (Math.sin(p) + 0.46 * Math.sin(p * 2.002) + hammer)
    } else if (voice === 'pizzicato') {
      const bend = p + 0.25 * (1 - Math.exp(-75 * t))
      x =
        Math.exp(-10 * t) * (Math.sin(bend) + 0.55 * Math.sin(bend * 2) + 0.23 * Math.sin(bend * 3))
    } else {
      x = Math.exp(-6 * t) * Math.sin(p) + Math.exp(-24 * t) * 0.47 * Math.sin(p * 3.98)
    }
    samples[i] = x * onset * fade
  }
  return samples
}

export function score(seconds: number, bpm: number, arrange: Bar) {
  const pcm = new Float32Array(Math.round(seconds * sampleRate))
  const notes = new Map<string, Float32Array>()
  const beats = (seconds * bpm) / 60
  for (let bar = 0; bar * 4 < beats; bar++) {
    const play: Play = (voice, beat, pitch, gain) => {
      const start = Math.round(((bar * 4 + beat) * 60 * sampleRate) / bpm)
      if (start >= pcm.length - 0.25 * sampleRate) return
      const key = voice + pitch
      const note = notes.get(key) ?? instrument(voice, pitch)
      notes.set(key, note)
      const count = Math.min(pcm.length - start, note.length)
      for (let i = 0; i < count; i++) pcm[start + i] += note[i] * gain
    }
    arrange(play, bar, (bar * 4) / beats)
  }
  // Two unequal reflections soften close attacks. Fade after the echoes.
  for (const delay of [0.073, 0.127]) {
    const offset = Math.round(sampleRate * delay)
    for (let i = offset; i < pcm.length; i++) pcm[i] += pcm[i - offset] * 0.18
  }
  const release = Math.round(Math.min(1.5, seconds / 4) * sampleRate)
  for (let i = 0; i < release; i++) pcm[pcm.length - 1 - i] *= i / release
  return pcm
}
