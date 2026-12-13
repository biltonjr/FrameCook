import { useEffect, useRef, type RefObject } from 'react'
import { accentSamples, sampleRate, soundAt } from '../sound.ts'
import { SECOND } from '../time.ts'
import type { Edit } from '../model.ts'

// Schedule against media time and cancel pending notes on pause, buffering or seeking.
export function useHookAudio(
  vid: RefObject<HTMLVideoElement | null>,
  clip: Edit,
  disabled: boolean,
) {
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
    if (!video || disabled || soundAt(clip) === undefined) return
    let source: AudioBufferSourceNode | undefined
    function stop() {
      source?.stop()
      source = undefined
    }
    const schedule = () => {
      stop()
      const ctx = context.current
      if (!ctx || video.paused || video.seeking || video.muted) return
      const time = (clip.start + soundAt(clip)!) / SECOND - video.currentTime
      if (time < -0.06) return
      const accent = accentSamples(clip)!
      const buffer = ctx.createBuffer(1, accent.samples.length, sampleRate)
      buffer.copyToChannel(accent.samples, 0)
      source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(ctx.destination)
      source.start(ctx.currentTime + Math.max(0, time))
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
  }, [vid, clip, disabled])
  return () => {
    if (soundAt(clip) === undefined || !window.AudioContext) return
    context.current ??= new AudioContext()
    void context.current.resume()
  }
}
