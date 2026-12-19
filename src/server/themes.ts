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
