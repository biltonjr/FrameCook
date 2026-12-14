import { captionColor, readableOn } from '../graphics.ts'
import {
  clipLayers,
  counterGeometry,
  counterValueAt,
  explanationGeometry,
  layerMotionAt,
  maskGeometry,
  pointerGeometry,
  type PlacedLayer,
} from '../layers.ts'
import type { Edit } from '../model.ts'

const centisecond = (us: number) => Math.round(us / 10000) * 10000
const fontFamily = "'DejaVu Sans', sans-serif"

function renderSvgLayer(layer: PlacedLayer, outAt: number, clipAccent: string) {
  const accent = layer.color ?? clipAccent
  const motion = layerMotionAt(layer, outAt)
  const opacity = motion.alpha
  if (opacity <= 0.01) return null

  if (layer.kind === 'mask') {
    const g = maskGeometry(layer, outAt)
    const cx = (g.box.left + g.box.right) / 2
    const cy = (g.box.top + g.box.bottom) / 2
    const transform =
      motion.scaleMul !== 1 || motion.offsetX || motion.offsetY
        ? `translate(${cx + motion.offsetX} ${cy + motion.offsetY}) scale(${motion.scaleMul}) translate(${-cx} ${-cy})`
        : undefined
    return (
      <g key={layer.id + '-' + layer.outStart} opacity={opacity} transform={transform}>
        {g.mode === 'spotlight' && (
          <>
            {g.strips.map((s, i) => (
              <rect key={i} x={s.left} y={s.top} width={s.width} height={s.height} fill="#000000" />
            ))}
            <rect
              x={g.box.left + g.border / 2}
              y={g.box.top + g.border / 2}
              width={Math.max(0, g.box.width - g.border)}
              height={Math.max(0, g.box.height - g.border)}
              fill="none"
              stroke={accent}
              strokeWidth={g.border}
            />
          </>
        )}
        {g.mode === 'highlight' && (
          <>
            <rect
              x={g.box.left}
              y={g.box.top}
              width={g.box.width}
              height={g.box.height}
              fill={accent}
              fillOpacity={0.2}
            />
            <rect
              x={g.box.left + g.border / 2}
              y={g.box.top + g.border / 2}
              width={Math.max(0, g.box.width - g.border)}
              height={Math.max(0, g.box.height - g.border)}
              fill="none"
              stroke={accent}
              strokeWidth={g.border}
            />
          </>
        )}
        {g.mode === 'obscure' && (
          <rect
            x={g.box.left}
            y={g.box.top}
            width={g.box.width}
            height={g.box.height}
            fill={layer.color ?? '#10141a'}
          />
        )}
      </g>
    )
  }

  if (layer.kind === 'explanation') {
    const g = explanationGeometry(layer, outAt)
    const cx = (g.box.left + g.box.right) / 2
    const cy = (g.box.top + g.box.bottom) / 2
    const transform =
      motion.scaleMul !== 1 || motion.offsetX || motion.offsetY
        ? `translate(${cx + motion.offsetX} ${cy + motion.offsetY}) scale(${motion.scaleMul}) translate(${-cx} ${-cy})`
        : undefined
    const textX = g.box.left + g.accentWidth + g.padX
    let y = g.box.top + g.padY
    return (
      <g key={layer.id + '-' + layer.outStart} opacity={opacity} transform={transform}>
        <rect
          x={g.box.left}
          y={g.box.top}
          width={g.box.width}
          height={g.box.height}
          fill="#10141a"
          fillOpacity={0.92}
        />
        <rect
          x={g.box.left}
          y={g.box.top}
          width={g.accentWidth}
          height={g.box.height}
          fill={accent}
        />
        {g.tagLines.map((line, i) => {
          const ty = y + g.tagSize * 0.9
          y += g.tagSize * 1.45
          return (
            <text
              key={'tag-' + i}
              x={textX}
              y={ty}
              fill={accent}
              fontFamily={fontFamily}
              fontSize={g.tagSize}
              fontWeight={700}
            >
              {line}
            </text>
          )
        })}
        {g.titleLines.map((line, i) => {
          const ty = y + g.titleSize * 0.9
          y += g.titleSize * 1.24
          return (
            <text
              key={'title-' + i}
              x={textX}
              y={ty}
              fill="#ffffff"
              fontFamily={fontFamily}
              fontSize={g.titleSize}
              fontWeight={700}
            >
              {line}
            </text>
          )
        })}
        {g.bodyLines.map((line, i) => {
          if (i === 0) y += 10 * layer.resolvedScale
          const ty = y + g.bodySize * 0.9
          y += g.bodySize * 1.28
          return (
            <text
              key={'body-' + i}
              x={textX}
              y={ty}
              fill="#d6dae4"
              fontFamily={fontFamily}
              fontSize={g.bodySize}
              fontWeight={400}
            >
              {line}
            </text>
          )
        })}
      </g>
    )
  }

  if (layer.kind === 'pointer') {
    const g = pointerGeometry(layer, outAt)
    const transform =
      motion.scaleMul !== 1 || motion.offsetX || motion.offsetY
        ? `translate(${g.tip.x + motion.offsetX} ${g.tip.y + motion.offsetY}) scale(${motion.scaleMul}) translate(${-g.tip.x} ${-g.tip.y})`
        : undefined
    return (
      <g key={layer.id + '-' + layer.outStart} opacity={opacity} transform={transform}>
        <polygon
          points={g.polygon.map(([px, py]) => `${px},${py}`).join(' ')}
          fill={accent}
          stroke="#10141a"
          strokeWidth={4}
          strokeLinejoin="round"
        />
        {g.labelBox && layer.label && (
          <>
            <rect
              x={g.labelBox.left}
              y={g.labelBox.top}
              width={g.labelBox.width}
              height={g.labelBox.height}
              fill={accent}
            />
            <text
              x={(g.labelBox.left + g.labelBox.right) / 2}
              y={(g.labelBox.top + g.labelBox.bottom) / 2}
              dominantBaseline="central"
              textAnchor="middle"
              fill={readableOn(accent)}
              fontFamily={fontFamily}
              fontSize={g.labelSize}
              fontWeight={700}
            >
              {layer.label}
            </text>
          </>
        )}
      </g>
    )
  }

  const g = counterGeometry(layer, outAt)
  const cx = (g.box.left + g.box.right) / 2
  const cy = (g.box.top + g.box.bottom) / 2
  const transform =
    motion.scaleMul !== 1 || motion.offsetX || motion.offsetY
      ? `translate(${cx + motion.offsetX} ${cy + motion.offsetY}) scale(${motion.scaleMul}) translate(${-cx} ${-cy})`
      : undefined
  return (
    <g key={layer.id + '-' + layer.outStart} opacity={opacity} transform={transform}>
      <rect
        x={g.box.left}
        y={g.box.top}
        width={g.box.width}
        height={g.box.height}
        fill="#10141a"
        fillOpacity={0.92}
      />
      <rect x={g.box.left} y={g.box.top} width={g.box.width} height={g.barHeight} fill={accent} />
      <text
        x={cx}
        y={g.numCenterY}
        dominantBaseline="central"
        textAnchor="middle"
        fill={accent}
        fontFamily={fontFamily}
        fontSize={g.numSize}
        fontWeight={700}
      >
        {counterValueAt(layer, outAt)}
      </text>
      {layer.label && g.labelCenterY !== undefined && (
        <text
          x={cx}
          y={g.labelCenterY}
          dominantBaseline="central"
          textAnchor="middle"
          fill="#ffffff"
          fontFamily={fontFamily}
          fontSize={g.labelSize}
          fontWeight={700}
        >
          {layer.label}
        </text>
      )}
    </g>
  )
}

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
      (pass === 'under' ? l.resolvedOrder < 50 : l.resolvedOrder >= 50) &&
      centisecond(l.outStart) <= outAt &&
      outAt < centisecond(l.outEnd),
  )
  if (!active.length) return null
  const clipAccent = captionColor(clip)
  return (
    <svg
      className="layer-stage"
      viewBox="0 0 1080 1920"
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ zIndex: pass === 'under' ? 1 : 3 }}
    >
      {active.map((l) => renderSvgLayer(l, outAt, clipAccent))}
    </svg>
  )
}
