import { captionColor } from '../graphics.ts'
import { clipLayers, layerFrame, layerSampleAt, layerTime } from '../layers.ts'
import type { Edit } from '../model.ts'

export function LayerPreview({
  clip,
  outAt,
  pass,
}: {
  clip: Edit
  outAt: number
  pass: 'under' | 'over'
}) {
  const active = clipLayers(clip).filter(
    (l) =>
      l.kind !== 'motion' &&
      (pass === 'under' ? l.resolvedOrder < 50 : l.resolvedOrder >= 50) &&
      layerTime(l.outStart) <= outAt &&
      outAt < layerTime(l.outEnd),
  )
  if (!active.length) return null
  const accent = captionColor(clip)
  return (
    <svg
      className="layer-stage"
      viewBox="0 0 1080 1920"
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ zIndex: pass === 'under' ? 1 : 3 }}
    >
      {active.map((l) => (
        <g key={l.id + '-' + l.outStart}>
          {layerFrame(l, layerSampleAt(l.outStart, outAt), accent).map((d, i) =>
            d.kind === 'shape' ? (
              <polygon
                key={i}
                opacity={d.opacity}
                points={d.points.map((p) => p.join(',')).join(' ')}
                fill={d.color}
                stroke={d.stroke ? '#10141a' : undefined}
                strokeWidth={d.stroke}
                strokeLinejoin="round"
              />
            ) : (
              <text
                key={i}
                x={d.x}
                y={d.center ? d.y : d.y + 0.9 * d.size}
                dominantBaseline={d.center ? 'central' : undefined}
                textAnchor={d.center ? 'middle' : 'start'}
                opacity={d.opacity}
                fill={d.color}
                fontFamily="'DejaVu Sans', sans-serif"
                fontSize={d.size}
                fontWeight={d.bold ? 700 : 400}
              >
                {d.text}
              </text>
            ),
          )}
        </g>
      ))}
    </svg>
  )
}
