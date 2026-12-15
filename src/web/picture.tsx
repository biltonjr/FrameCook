import { useLayoutEffect, useRef, type RefObject } from 'react'
import { fitHeight, usesSplitPhoto } from '../layout.ts'
import {
  layoutAt,
  panAt,
  panYAt,
  splitRatioAt,
  splitXAt,
  type CamRect,
  type Edit,
  type Project,
} from '../model.ts'
import { segmentClip, type RenderSpan } from '../segments.ts'
import { zoomAt, zoomBoostAt } from '../zoom.ts'

export function pictureFrame(
  source: Pick<Project, 'width' | 'height'>,
  clip: Edit,
  spans: RenderSpan[],
  at: number,
): {
  layout: import('../layout.ts').Layout
  splitX: number
  splitRatio: number
  panY: number
  style: {
    top?: string
    height?: string
    objectFit?: 'fill' | 'cover'
    objectPosition?: string
    transform?: string
  }
} {
  const span = spans.find((s) => at >= s.start && at < s.end)
  const layout = span?.layout ?? layoutAt(clip, at)
  const splitX = span?.splitX ?? splitXAt(clip, at)
  const splitRatio = span?.splitRatio ?? splitRatioAt(clip, at)
  const edit = span ? segmentClip(clip, span) : clip
  const panY = panYAt(edit, at)
  const fx = zoomBoostAt(edit, at)
  const band = clip.captionBand && !usesSplitPhoto(clip)
  const shakeShift =
    fx.dxPx || fx.dyPx
      ? ` translate(${((fx.dxPx / 1080) * 100).toFixed(3)}%, ${((fx.dyPx / 1920) * 100).toFixed(3)}%)`
      : ''
  if (layout === 'split-photo') {
    const scale = zoomAt(edit, at) / 100
    const shake =
      fx.dxPx || fx.dyPx
        ? ` translate(${((fx.dxPx / 1080) * 100).toFixed(3)}%, ${((fx.dyPx / 960) * 100).toFixed(3)}%)`
        : ''
    const transform =
      scale !== 1 || shake ? `scale(${scale})${shake}` : undefined
    return {
      layout,
      splitX,
      splitRatio: 50,
      panY,
      style: {
        top: '0%',
        height: '50%',
        objectFit: 'cover',
        objectPosition: panAt(edit, at) + '% ' + panY + '%',
        ...(transform ? { transform } : {}),
      },
    }
  }
  if (layout === 'split') {
    const height = Math.floor(((band ? 1296 : 1920) * splitRatio) / 200) * 2
    const scale = 1 + fx.boost / 100
    const shift = (px: number, size: number) =>
      Math.sign(px) * Math.min(Math.abs(px / size), (scale - 1) / 2) * 100
    const transform = fx.boost
      ? `translate(${shift(fx.dxPx, 1080)}%, ${shift(fx.dyPx, height)}%) scale(${scale})`
      : undefined
    return {
      layout,
      splitX,
      splitRatio,
      panY,
      style: {
        height: splitRatio + '%',
        objectPosition: panAt(edit, at) + '% ' + panY + '%',
        transform,
      },
    }
  }
  if (layout === 'fit') {
    const picture = band ? 1296 : 1920
    const height = fitHeight(source.width, source.height, picture)
    const fitTransform =
      fx.boost > 0 || shakeShift ? `scale(${(100 + fx.boost) / 100})${shakeShift}` : undefined
    return {
      layout,
      splitX,
      splitRatio,
      panY,
      style: {
        top: (50 * (picture - height)) / picture + '%',
        height: (100 * height) / picture + '%',
        objectFit: 'fill' as const,
        ...(fitTransform ? { transform: fitTransform } : {}),
      },
    }
  }
  return {
    layout,
    splitX,
    splitRatio,
    panY,
    style: {
      objectPosition: panAt(edit, at) + '% ' + (panY === 50 ? 'center' : panY + '%'),
      transform: 'scale(' + zoomAt(edit, at) / 100 + ')' + shakeShift,
    },
  }
}

// Sample the displayed frame. An independently playing video drifts at seeks and shot changes.
export function SecondView({
  video,
  layout,
  splitX,
  splitRatio = 50,
  panY = 50,
  camRect,
  topTransform,
  band,
  panelImage,
}: {
  video: RefObject<HTMLVideoElement | null>
  layout: 'split' | 'fit' | 'split-photo'
  splitX: number
  splitRatio?: number
  panY?: number
  camRect?: CamRect
  topTransform?: string
  band?: boolean
  panelImage?: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const topCanvas = useRef<HTMLCanvasElement>(null)
  const fit = layout === 'fit'
  const photo = layout === 'split-photo'
  const picH = band ? 1296 : 1920
  const topH = Math.max(2, Math.floor((picH * splitRatio) / 200) * 2)
  const botH = picH - topH
  const width = fit ? 90 : 1080
  const height = fit ? 160 : botH
  const x = fit ? 50 : splitX
  useLayoutEffect(() => {
    if (photo) return
    const source = video.current
    const ctx = canvas.current?.getContext('2d')
    const topCtx = topCanvas.current?.getContext('2d')
    if (!source || !ctx) return
    const draw = () => {
      if (source.readyState < 2) return
      const w = source.videoWidth
      const h = source.videoHeight
      const scale = Math.min(w / width, h / height)
      const sw = width * scale
      const sh = height * scale
      ctx.drawImage(
        source,
        ((w - sw) * x) / 100,
        ((h - sh) * (fit ? 50 : panY)) / 100,
        sw,
        sh,
        0,
        0,
        width,
        height,
      )
      if (!fit && camRect && topCtx) {
        const rx = w * camRect.x
        const ry = h * camRect.y
        const rw = w * camRect.w
        const rh = h * camRect.h
        const tScale = Math.min(rw / 1080, rh / topH)
        const tsw = 1080 * tScale
        const tsh = topH * tScale
        topCtx.drawImage(
          source,
          rx + (rw - tsw) / 2,
          ry + (rh - tsh) / 2,
          tsw,
          tsh,
          0,
          0,
          1080,
          topH,
        )
      }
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
  }, [video, width, height, x, fit, photo, panY, camRect, topH])
  if (photo)
    return panelImage ? (
      <img
        className="split-photo"
        src={'/api/panels/' + panelImage}
        alt=""
        aria-hidden="true"
      />
    ) : null
  return (
    <>
      {!fit && camRect && (
        <canvas
          ref={topCanvas}
          width={1080}
          height={topH}
          className="split-top"
          style={{ height: splitRatio + '%', transform: topTransform }}
          aria-hidden="true"
        />
      )}
      <canvas
        ref={canvas}
        width={width}
        height={height}
        className={fit ? 'bg-blur' : 'split-bottom'}
        style={fit ? undefined : { top: splitRatio + '%', height: 100 - splitRatio + '%' }}
        aria-hidden="true"
      />
    </>
  )
}
