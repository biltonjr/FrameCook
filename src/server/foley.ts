import { sampleRate } from '../sound.ts'

const tau = 2 * Math.PI

// Render a single original gesture. Keep noise repeatable across auditions.
function gesture(ms: number, sample: (t: number, noise: number) => number) {
  let seed = 17
  const pcm = new Float32Array(Math.round((ms * sampleRate) / 1000))
  for (let i = 0; i < pcm.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    pcm[i] = sample(i / sampleRate, seed / 2147483648 - 1)
  }
  return pcm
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

// Move the passband up as the sweep approaches the cut, then let it disperse.
export function sweep() {
  let fast = 0,
    slow = 0
  return gesture(950, (t, noise) => {
    const proximity = Math.exp(-Math.abs(t - 0.38) * 11)
    fast += (noise - fast) * (0.04 + 0.41 * proximity)
    slow += (fast - slow) * (0.013 + 0.092 * proximity)
    return (fast - slow) * proximity
  })
}

export function suspense() {
  let low = 0
  return gesture(2050, (t, noise) => {
    low += 0.07 * (noise - low)
    const env = t < 1.9 ? (t / 1.9) ** 2 : Math.exp(-45 * (t - 1.9))
    const phase = tau * (94 * t + 38 * t * t)
    return env * (1.35 * low + 0.22 * Math.sin(phase) + 0.17 * Math.sin(phase * 1.04))
  })
}

export function doubleTake() {
  // Two hollow, descending woodblock notes with a short space between them.
  return gesture(550, (t, noise) => {
    const s = t < 0.179 ? t : t - 0.179
    const phase = tau * (s * (t < 0.179 ? 784 : 392) + 0.44 * (1 - Math.exp(-58 * s)))
    return (
      0.48 * Math.exp(-22 * s) * (Math.sin(phase) + 0.32 * Math.sin(phase * 2.68)) +
      noise * 0.26 * Math.exp(-230 * s)
    )
  })
}

export function glimmer() {
  const notes = [659.25, 987.77, 1234.71, 1479.98]
  return gesture(2100, (t) => {
    let x = 0
    for (const [i, hz] of notes.entries()) {
      const s = t - i * 0.085
      if (s < 0) break
      const phase = tau * hz * s
      const tone = Math.sin(phase) + 0.65 * Math.sin(phase * 1.003) + 0.16 * Math.sin(phase * 3.02)
      x += 0.15 * tone * Math.min(s * 50, 1) * Math.exp(-3.6 * s)
    }
    return x
  })
}
