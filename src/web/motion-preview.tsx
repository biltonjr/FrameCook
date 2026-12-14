import { useEffect, useRef } from 'react'
import { clipLayers, motionGeometry, type PlacedLayer } from '../layers.ts'
import type { Edit } from '../model.ts'
import { SECOND } from '../time.ts'

function MotionVideo({
  layer,
  outAt,
  playing,
  zIndex,
}: {
  layer: PlacedLayer
  outAt: number
  playing: boolean
  zIndex: number
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const time = ((layer.offset ?? 0) + (outAt - layer.outStart)) / SECOND
  const box = motionGeometry(layer, outAt)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!playing) el.pause()
    if (!playing || Math.abs(el.currentTime - time) > 0.08) el.currentTime = Math.max(0, time)
    if (playing && el.paused && !el.ended) void el.play().catch(() => {})
  }, [time, playing])
  return (
    <video
      ref={ref}
      className="motion-layer-preview"
      muted
      playsInline
      preload="auto"
      src={'/api/motion-assets/' + layer.asset + '/preview'}
      onLoadedMetadata={(e) => {
        e.currentTarget.currentTime = Math.max(0, time)
      }}
      aria-hidden="true"
      style={{
        position: 'absolute',
        pointerEvents: 'none',
        objectFit: 'contain',
        left: (box.left / 1080) * 100 + '%',
        top: (box.top / 1920) * 100 + '%',
        width: (box.width / 1080) * 100 + '%',
        height: (box.height / 1920) * 100 + '%',
        opacity: layer.resolvedOpacity,
        zIndex,
      }}
    />
  )
}

export function MotionLayerPreview({
  clip,
  outAt,
  playing,
  pass,
}: {
  clip: Edit
  outAt: number
  playing: boolean
  pass: 'under' | 'over'
}) {
  const active = clipLayers(clip).filter(
    (l) =>
      l.kind === 'motion' &&
      !!l.asset &&
      (pass === 'under' ? l.resolvedOrder < 50 : l.resolvedOrder >= 50) &&
      l.outStart <= outAt &&
      outAt < l.outEnd,
  )
  if (!active.length) return null
  const zIndex = pass === 'under' ? 1 : 3
  return (
    <>
      {active.map((layer) => (
        <MotionVideo
          key={layer.id + '-' + layer.outStart}
          layer={layer}
          outAt={outAt}
          playing={playing}
          zIndex={zIndex}
        />
      ))}
    </>
  )
}
