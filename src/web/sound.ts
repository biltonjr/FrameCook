import { useMemo, useEffect, useRef, type RefObject } from 'react'
import { clipAudioClips } from '../audio.ts'
import type { Cue } from '../captions.ts'
import { mixAccents, sampleRate } from '../sound.ts'
import { sourceToOutput } from '../segments.ts'
import { SECOND } from '../time.ts'
import type { Edit } from '../model.ts'

// Schedule against media time and cancel pending notes on pause, buffering or seeking.
export function useHookAudio(
  vid: RefObject<HTMLVideoElement | null>,
  clip: Edit,
  track: Cue[],
  disabled: boolean,
) {
  const accents = useMemo(() => mixAccents(clip, track), [clip, track])
  const custom = useMemo(() => clipAudioClips(clip), [clip])
  const context = useRef<AudioContext | null>(null)
  const decoded = useRef<Map<string, AudioBuffer>>(new Map())
  useEffect(
    () => () => {
      void context.current?.close()
      context.current = null
      decoded.current.clear()
    },
    [],
  )
  useEffect(() => {
    const video = vid.current
    if (!video || disabled || (!accents.length && !custom.length)) return
    let alive = true
    const sources: AudioBufferSourceNode[] = []
    function stop() {
      for (const node of sources.splice(0)) {
        try {
          node.stop()
        } catch {
          // Ignore already stopped nodes
        }
      }
    }
    async function loadAsset(ctx: AudioContext, id: string) {
      const hit = decoded.current.get(id)
      if (hit) return hit
      const res = await fetch('/api/audio/' + id)
      if (!res.ok) return
      const buf = await ctx.decodeAudioData(await res.arrayBuffer())
      decoded.current.set(id, buf)
      return buf
    }
    const schedule = () => {
      stop()
      const ctx = context.current
      if (!ctx || video.paused || video.seeking || video.muted) return
      const nowOut = sourceToOutput(clip, video.currentTime * SECOND)
      if (nowOut === undefined) return
      for (const accent of accents) {
        const time = accent.offset / sampleRate - nowOut / SECOND
        if (time <= -accent.samples.length / sampleRate) continue
        const buffer = ctx.createBuffer(1, accent.samples.length, sampleRate)
        buffer.copyToChannel(accent.samples, 0)
        const node = ctx.createBufferSource()
        node.buffer = buffer
        node.connect(ctx.destination)
        node.start(ctx.currentTime + Math.max(0, time), Math.max(0, -time))
        sources.push(node)
      }
      if (!custom.length) return
      void Promise.all(
        custom.map(async (item) => {
          const buf = await loadAsset(ctx, item.asset).catch(() => undefined)
          if (!alive || !buf || video.paused || video.seeking || video.muted) return
          const curOut = sourceToOutput(clip, video.currentTime * SECOND)
          if (curOut === undefined) return
          const durSec = (item.outEnd - item.outStart) / SECOND
          const relStart = (item.outStart - curOut) / SECOND
          if (relStart + durSec <= 0) return
          const offsetSec = item.offset / SECOND + Math.max(0, -relStart)
          const playDur = durSec - Math.max(0, -relStart)
          if (playDur <= 0 || offsetSec >= buf.duration) return
          const node = ctx.createBufferSource()
          node.buffer = buf
          const gainNode = ctx.createGain()
          const linear = 10 ** (item.resolvedGain / 20)
          const t0 = ctx.currentTime + Math.max(0, relStart)
          const fadeInSec = item.resolvedFadeIn / SECOND
          const fadeOutSec = item.resolvedFadeOut / SECOND
          if (fadeInSec > 0 && relStart >= 0) {
            gainNode.gain.setValueAtTime(0.0001, t0)
            gainNode.gain.linearRampToValueAtTime(linear, t0 + Math.min(fadeInSec, playDur))
          } else {
            gainNode.gain.setValueAtTime(linear, t0)
          }
          if (fadeOutSec > 0 && playDur > 0.02) {
            const outStart = t0 + Math.max(0, playDur - fadeOutSec)
            gainNode.gain.setValueAtTime(linear, outStart)
            gainNode.gain.linearRampToValueAtTime(0.0001, t0 + playDur)
          }
          node.connect(gainNode)
          gainNode.connect(ctx.destination)
          node.start(t0, offsetSec, Math.min(playDur, buf.duration - offsetSec))
          sources.push(node)
        }),
      )
    }
    const cancel = ['pause', 'waiting', 'seeking', 'ended']
    cancel.forEach((e) => video.addEventListener(e, stop))
    video.addEventListener('playing', schedule)
    if (!video.paused) schedule()
    return () => {
      alive = false
      stop()
      cancel.forEach((e) => video.removeEventListener(e, stop))
      video.removeEventListener('playing', schedule)
    }
  }, [vid, clip, disabled, accents, custom])
  return () => {
    if ((!accents.length && !custom.length) || !window.AudioContext) return
    context.current ??= new AudioContext()
    void context.current.resume()
  }
}
