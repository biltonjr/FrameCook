import { gainOffset, type GainCurve } from './gain.ts'
import type { Cue } from './captions.ts'
import { SECOND } from './time.ts'

export const moods = ['neutral', 'calm', 'focus', 'energy'] as const
export type Mood = (typeof moods)[number]
export interface Track {
  id: string
  name: string
  mood: Mood
  duration: number
}
export interface Mix {
  track: string
  start: number
  end: number
  gain: number
  gainCurve?: GainCurve
  duck: number
  fadeIn: number
  fadeOut: number
  enabled: boolean
}
export type Window = Pick<Cue, 'start' | 'end'>
export const maxMusicDuration = 300 * SECOND

export function mixFor(track: Track): Mix {
  return {
    track: track.id,
    start: 0,
    end: track.duration,
    gain: -16,
    duck: 8,
    fadeIn: 400000,
    fadeOut: 900000,
    enabled: true,
  }
}

export function trackTime(m: Mix, elapsed: number) {
  return m.start + (Math.max(0, elapsed) % (m.end - m.start))
}

// Join short gaps to avoid pumping between adjacent words. All times are clip-relative.
export function speechWindows(cues: Window[], start: number, end: number) {
  const windows: Window[] = []
  for (const c of cues) {
    if (c.end <= start || c.start >= end) continue
    const previous = windows.at(-1)
    const a = Math.max(0, c.start - start),
      b = Math.min(end, c.end) - start
    if (previous && previous.end + 600000 >= a) previous.end = Math.max(previous.end, b)
    else windows.push({ start: a, end: b })
  }
  return windows
}

export function musicGain(m: Mix, windows: Window[], elapsed: number, duration: number) {
  if (!m.enabled || elapsed < 0 || elapsed >= duration) return 0
  let lo = 0,
    hi = windows.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (windows[mid].end + 440000 <= elapsed) lo = mid + 1
    else hi = mid
  }
  const speech = windows[lo]
  const duck = speech
    ? Math.max(
        0,
        Math.min(
          1,
          (elapsed - speech.start + 120000) / 120000,
          (speech.end + 440000 - elapsed) / 440000,
        ),
      )
    : 0
  const fade = Math.min(
    1,
    m.fadeIn ? elapsed / m.fadeIn : 1,
    m.fadeOut ? (duration - elapsed) / m.fadeOut : 1,
  )
  // Smooth a loop splice even when the trim point is far from a zero crossing.
  const phase = elapsed % (m.end - m.start)
  const seam = Math.min(
    1,
    elapsed > phase ? phase / 6000 : 1,
    m.end - m.start - phase + elapsed < duration ? (m.end - m.start - phase) / 6000 : 1,
  )
  return fade * seam * 10 ** ((m.gain + gainOffset(m.gainCurve, elapsed) - m.duck * duck) / 20)
}
