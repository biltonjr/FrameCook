import { useLayoutEffect, useRef, type RefObject } from 'react'
import { fitHeight } from '../layout.ts'
import { layoutAt, panAt, splitXAt, type Edit, type Project } from '../model.ts'
import { segmentClip, type RenderSpan } from '../segments.ts'
import { zoomAt } from '../zoom.ts'

export function pictureFrame(
  source: Pick<Project, 'width' | 'height'>,
  clip: Edit,
  spans: RenderSpan[],
  at: number,
) {
  const span = spans.find((s) => at >= s.start && at < s.end)
  const layout = span?.layout ?? layoutAt(clip, at)
  const splitX = span?.splitX ?? splitXAt(clip, at)
  const edit = span ? segmentClip(clip, span) : clip
  if (layout === 'fit') {
    const picture = clip.captionBand ? 1296 : 1920
    const height = fitHeight(source.width, source.height, picture)
    return {
      layout,
      splitX,
      style: {
        top: (50 * (picture - height)) / picture + '%',
        height: (100 * height) / picture + '%',
        objectFit: 'fill' as const,
      },
    }
  }
  return {
    layout,
    splitX,
    style: {
      objectPosition: panAt(edit, at) + '% center',
      transform: layout === 'fill' ? 'scale(' + zoomAt(edit, at) / 100 + ')' : undefined,
    },
  }
}

// Sample the displayed frame. An independently playing video drifts at seeks and shot changes.
export function SecondView({
  video,
  layout,
  splitX,
  band,
}: {
  video: RefObject<HTMLVideoElement | null>
  layout: 'split' | 'fit'
  splitX: number
  band?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fit = layout === 'fit'
  const width = fit ? 90 : 1080
  const height = fit ? 160 : band ? 648 : 960
  const x = fit ? 50 : splitX
  useLayoutEffect(() => {
    const source = video.current
    const ctx = canvas.current!.getContext('2d')
    if (!source || !ctx) return
    const draw = () => {
      if (source.readyState < 2) return
      const w = source.videoWidth
      const h = source.videoHeight
      const scale = Math.min(w / width, h / height)
      const sw = width * scale
      const sh = height * scale
      ctx.drawImage(source, ((w - sw) * x) / 100, (h - sh) / 2, sw, sh, 0, 0, width, height)
    }
    const supportsFrames = typeof source.requestVideoFrameCallback === 'function'
    const request = (next: () => void) =>
      supportsFrames ? source.requestVideoFrameCallback(next) : requestAnimationFrame(next)
    function next() {
      draw()
      frame = request(next)
    }
    draw()
    let frame = request(next)
    source.addEventListener('loadeddata', draw)
    source.addEventListener('seeked', draw)
    return () => {
      if (supportsFrames) source.cancelVideoFrameCallback(frame)
      else cancelAnimationFrame(frame)
      source.removeEventListener('loadeddata', draw)
      source.removeEventListener('seeked', draw)
    }
  }, [video, width, height, x])
  return (
    <canvas
      ref={canvas}
      width={width}
      height={height}
      className={fit ? 'bg-blur' : 'split-bottom'}
      aria-hidden="true"
    />
  )
}
