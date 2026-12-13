import { useMemo, useEffect, useRef, type RefObject } from 'react'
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
  const context = useRef<AudioContext | null>(null)
  useEffect(
    () => () => {
      void context.current?.close()
      context.current = null
    },
    [],
  )
  useEffect(() => {
    const video = vid.current
    if (!video || disabled || !accents.length) return
    const sources: AudioBufferSourceNode[] = []
    function stop() {
      for (const node of sources.splice(0)) node.stop()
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
    }
    const cancel = ['pause', 'waiting', 'seeking', 'ended']
    cancel.forEach((e) => video.addEventListener(e, stop))
    video.addEventListener('playing', schedule)
    if (!video.paused) schedule()
    return () => {
      stop()
      cancel.forEach((e) => video.removeEventListener(e, stop))
      video.removeEventListener('playing', schedule)
    }
  }, [vid, clip, disabled, accents])
  return () => {
    if (!accents.length || !window.AudioContext) return
    context.current ??= new AudioContext()
    void context.current.resume()
  }
}
