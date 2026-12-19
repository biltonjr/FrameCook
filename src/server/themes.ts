import { score } from './score.ts'

export function reunion(seconds: number) {
  // Open fifths give way to a higher answering line over a string swell.
  const chords = [
    [38, 57, 62, 66, 76],
    [45, 56, 61, 64, 73],
    [47, 54, 59, 62, 69],
    [43, 55, 59, 62, 71],
    [38, 54, 57, 64, 69],
    [42, 57, 61, 66, 73],
    [43, 55, 59, 66, 74],
    [45, 57, 62, 64, 76],
  ]
  return score(seconds, 72, (play, bar, progress) => {
    const [root, a, b, c, top] = chords[bar % 8]
    play('keys', 0, root, 0.28)
    for (const [i, p] of [a, b, c].entries()) {
      play('strings', 0.025 * i, p, 0.105)
      play('keys', 0.49 + i * 0.51, p, 0.14 - i * 0.017)
    }
    if (progress < 0.85) play('keys', bar % 2 ? 1.75 : 2.5, top, 0.108)
    if (bar % 4 === 2) play('keys', 3.25, c + 12, 0.086)
  })
}

export function mischief(seconds: number) {
  // Syncopated mallets answer short plucked bass phrases. Leave the fourth bar open.
  const figures = [
    [48, 67, 76, 74],
    [45, 64, 72, 71],
    [41, 69, 72, 76],
    [43, 67, 71, 74],
  ]
  return score(seconds, 116, (play, bar) => {
    const [root, a, b, c] = figures[bar % 4]
    play('pizzicato', 0, root, 0.3)
    play('marimba', 0.57, a, 0.21)
    if (bar % 4 === 3) return
    play('pizzicato', 1.55, root + 12, 0.14)
    play('pizzicato', 2, root + 7, 0.24)
    play('marimba', bar % 2 ? 2.3 : 2.55, b, 0.17)
    play('marimba', 3.03, c, 0.13)
    if (bar % 2) play('marimba', 3.58, a, 0.105)
  })
}

export function countdown(seconds: number) {
  // Keep the tonal centre unresolved. The ticking doubles towards the deadline.
  return score(seconds, 92, (play, bar, progress) => {
    const root = [38, 38, 34, 33][bar % 4]
    play('strings', 0, root + 12, 0.16)
    play('strings', 0.15, bar % 2 ? 63 : 62, 0.073)
    for (let i = 0; i < 4; i++) {
      play('kick', i, root, i === 0 ? 0.34 : 0.2)
      play('pizzicato', i + 0.33, root + 12, 0.115)
      play('hat', i, 76, 0.072)
      if (progress > 0.48) play('hat', i + 0.5, 80, 0.042)
    }
    if (bar % 2) play('keys', 2.33, 69, 0.083)
  })
}

export function pursuit(seconds: number) {
  // Off-beat bass and a backbeat. Drop the drums before the phrase repeats.
  return score(seconds, 128, (play, bar) => {
    const root = [40, 43, 38, 45, 40, 43, 38, 36][bar % 8]
    for (let i = 0; i < 4; i++) {
      if (bar % 4 === 3 && i >= 3) break
      play('kick', i, 33, i === 0 ? 0.38 : 0.3)
      play('pizzicato', i + 0.5, root, 0.33)
      play('hat', i + 0.5, 80, 0.155)
      if (i % 2) play('snare', i, 53, 0.25)
      if (bar % 2) play('hat', i + 0.77, 80, 0.08)
    }
    for (const [i, interval] of [12, 19, 24].entries()) {
      play('keys', i * 0.75, root + interval, 0.106)
    }
  })
}

export function horizon(seconds: number) {
  // Rising broken chords leave a little room before each change of landscape.
  const chords = [
    [36, 55, 60, 64, 71],
    [40, 55, 59, 64, 74],
    [41, 57, 60, 64, 72],
    [43, 55, 62, 69, 71],
  ]
  return score(seconds, 100, (play, bar, progress) => {
    const [root, a, b, c, d] = chords[bar % 4]
    play('keys', 0, root, 0.26)
    play('strings', 0, a, 0.16)
    play('strings', 0.1, c, 0.13)
    for (const [i, p] of [a, b, c, d, c, b].entries()) {
      play('marimba', i * 0.5, p, 0.135 - i * 0.009)
    }
    if (progress > 0.25) {
      play('kick', 0, 36, 0.19)
      play('hat', 1.5, 76, 0.07)
      play('keys', 2.5, d, 0.11)
    }
  })
}
