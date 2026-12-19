import { sampleRate } from '../sound.ts'

const tau = 2 * Math.PI

// Render a single original gesture. Keep noise repeatable across auditions.
export function gesture(ms: number, sample: (t: number, noise: number) => number) {
  let seed = 17
  return Float32Array.from({ length: Math.round((ms * sampleRate) / 1000) }, (_, i) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return sample(i / sampleRate, seed / 2147483648 - 1)
  })
}

export function register() {
  // A drawer, latch, then a pair of slightly inharmonic metal strikes.
  return gesture(1120, (t, noise) => {
    let x = 0
    for (const start of [0, 0.056, 0.094, 0.21]) {
      const s = t - start
      if (s >= 0) x += (noise * 0.44 + 0.36 * Math.sin(tau * 255 * s)) * Math.exp(-130 * s)
    }
    for (const start of [0.092, 0.217]) {
      const s = t - start
      if (s < 0) continue
      const phase = tau * (start < 0.1 ? 1109 : 1479) * s
      const ring = Math.sin(phase) + 0.31 * Math.sin(phase * 2.71) + 0.12 * Math.sin(phase * 4.12)
      x += 0.28 * ring * Math.min(1, s * 900) * Math.exp(-6.5 * s)
    }
    return x
  })
}

export function impact() {
  let low = 0
  return gesture(1800, (t, noise) => {
    low += (noise - low) * 0.055
    const phase = tau * (51 * t + 5 * (1 - Math.exp(-32 * t)))
    const drum = Math.sin(phase) + 0.38 * Math.sin(phase * 2.02) + 0.2 * Math.sin(phase * 3.07)
    const crack = noise * Math.exp(-120 * t)
    return 0.6 * drum * Math.exp(-4.5 * t) + 0.52 * crack + 1.3 * low * Math.exp(-3.3 * t)
  })
}
