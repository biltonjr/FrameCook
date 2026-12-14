import { useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, Layers, Plus, Trash2 } from 'lucide-react'
import { captionColor, readableOn } from '../graphics.ts'
import {
  clipLayers,
  counterGeometry,
  counterValueAt,
  defaultLayerOrder,
  explanationGeometry,
  layerKinds,
  layerMotionAt,
  maskGeometry,
  maskModes,
  maxLayers,
  pointerDirections,
  pointerGeometry,
  type Layer,
  type LayerKind,
  type MaskMode,
  type PlacedLayer,
  type PointerDirection,
} from '../layers.ts'
import type { Edit } from '../model.ts'
import { sourceToOutput } from '../segments.ts'
import { clock, SECOND } from '../time.ts'
import type { Translate } from './timeline.tsx'
import './layers.css'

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

export function LayersPanel({
  clip,
  outAt,
  totalDuration,
  t,
  change,
  seekOutput,
}: {
  clip: Edit
  outAt: number
  totalDuration: number
  t: Translate
  change: (patch: Partial<Edit>) => void
  seekOutput: (outUs: number) => void
}) {
  const items = clip.layers ?? []
  const [kind, setKind] = useState<LayerKind>('explanation')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [label, setLabel] = useState('')
  const [direction, setDirection] = useState<PointerDirection>('down')
  const [mode, setMode] = useState<MaskMode>('spotlight')
  const [fromVal, setFromVal] = useState('0')
  const [toVal, setToVal] = useState('100')
  const [suffix, setSuffix] = useState('%')
  const [x, setX] = useState(50)
  const [y, setY] = useState(40)
  const [scale, setScale] = useState(1)
  const [seconds, setSeconds] = useState(2.2)

  const kindLabels: Record<LayerKind, string> = {
    explanation: t('Explicación', 'Explanation'),
    pointer: t('Puntero', 'Pointer'),
    mask: t('Máscara', 'Mask'),
    counter: t('Contador', 'Counter'),
  }
  const modeLabels: Record<MaskMode, string> = {
    spotlight: t('Foco', 'Spotlight'),
    highlight: t('Marco', 'Highlight'),
    obscure: t('Ocultar', 'Obscure'),
  }
  const dirLabels: Record<PointerDirection, string> = {
    up: '↑',
    down: '↓',
    left: '←',
    right: '→',
  }

  function nextId(prefix: string) {
    let n = items.length + 1
    while (items.some((l) => l.id === `${prefix}_${n}`)) n++
    return `${prefix}_${n}`
  }

  const canAdd =
    items.length < maxLayers &&
    totalDuration >= 200_000 &&
    (kind !== 'explanation' || !!title.trim()) &&
    (kind !== 'counter' || Number.isFinite(Number(toVal)))

  function add() {
    if (!canAdd) return
    const dur = Math.round(seconds * SECOND)
    const start = Math.max(0, Math.min(totalDuration - 200_000, Math.round(outAt)))
    const end = Math.min(totalDuration, start + Math.max(200_000, dur))
    if (end - start < 200_000) return
    const base: Layer = {
      id: nextId(kind.slice(0, 4)),
      kind,
      anchor: 'output',
      start,
      end,
      x,
      y,
      scale: scale === 1 ? undefined : scale,
      visible: true,
      order: defaultLayerOrder(kind),
      ...(kind === 'explanation'
        ? {
            title: title.trim().slice(0, 60),
            ...(body.trim() ? { body: body.trim().slice(0, 140) } : {}),
          }
        : {}),
      ...(kind === 'pointer'
        ? {
            direction,
            ...(label.trim() ? { label: label.trim().slice(0, 44) } : {}),
          }
        : {}),
      ...(kind === 'mask' ? { mode, width: 40, height: 22 } : {}),
      ...(kind === 'counter'
        ? {
            from: Number.isFinite(Number(fromVal)) ? Number(fromVal) : 0,
            to: Number(toVal),
            ...(suffix.trim() ? { suffix: suffix.trim().slice(0, 16) } : {}),
            ...(label.trim() ? { label: label.trim().slice(0, 44) } : {}),
          }
        : {}),
    }
    change({ layers: [...items, base] })
    setTitle('')
    setBody('')
    setLabel('')
  }

  function patchLayer(i: number, part: Partial<Layer>) {
    change({ layers: items.map((l, idx) => (idx === i ? { ...l, ...part } : l)) })
  }

  return (
    <section className="layers-panel">
      <details>
        <summary>
          <Layers />
          {t('Capas animadas', 'Animated layers')}
          {items.length > 0 && <small> ({items.length})</small>}
        </summary>
        <small className="hint">
          {t(
            'Explicaciones, punteros, máscaras y contadores con posición, escala y orden.',
            'Explanations, pointers, masks and counters with position, scale and z-order.',
          )}
        </small>
        <div className="choices" role="group" aria-label={t('Tipo de capa', 'Layer kind')}>
          {layerKinds.map((k) => (
            <button
              key={k}
              type="button"
              className={kind === k ? 'chosen' : ''}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {kindLabels[k]}
            </button>
          ))}
        </div>
        {kind === 'explanation' && (
          <>
            <label>
              {t('Título', 'Title')}
              <input
                maxLength={60}
                placeholder={t('Ej. Por qué falló', 'e.g. Why it failed')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              {t('Detalle (opcional)', 'Body (optional)')}
              <input
                maxLength={140}
                placeholder={t('Explicación breve', 'Short explanation')}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>
          </>
        )}
        {kind === 'pointer' && (
          <>
            <div className="choices" role="group" aria-label={t('Dirección', 'Direction')}>
              {pointerDirections.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={direction === d ? 'chosen' : ''}
                  aria-pressed={direction === d}
                  onClick={() => setDirection(d)}
                >
                  {dirLabels[d]}
                </button>
              ))}
            </div>
            <label>
              {t('Etiqueta (opcional)', 'Label (optional)')}
              <input
                maxLength={44}
                placeholder={t('Ej. Mira aquí', 'e.g. Look here')}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
          </>
        )}
        {kind === 'mask' && (
          <div className="choices" role="group" aria-label={t('Modo de máscara', 'Mask mode')}>
            {maskModes.map((m) => (
              <button
                key={m}
                type="button"
                className={mode === m ? 'chosen' : ''}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {modeLabels[m]}
              </button>
            ))}
          </div>
        )}
        {kind === 'counter' && (
          <>
            <div className="layers-grid">
              <label>
                {t('Desde', 'From')}
                <input type="number" value={fromVal} onChange={(e) => setFromVal(e.target.value)} />
              </label>
              <label>
                {t('Hasta', 'To')}
                <input type="number" value={toVal} onChange={(e) => setToVal(e.target.value)} />
              </label>
            </div>
            <div className="layers-grid">
              <label>
                {t('Sufijo', 'Suffix')}
                <input maxLength={16} value={suffix} onChange={(e) => setSuffix(e.target.value)} />
              </label>
              <label>
                {t('Etiqueta', 'Label')}
                <input maxLength={44} value={label} onChange={(e) => setLabel(e.target.value)} />
              </label>
            </div>
          </>
        )}
        <div className="layers-grid">
          <label>
            X · {x}%
            <input
              type="range"
              min={10}
              max={90}
              value={x}
              onChange={(e) => setX(+e.target.value)}
            />
          </label>
          <label>
            Y · {y}%
            <input
              type="range"
              min={10}
              max={90}
              value={y}
              onChange={(e) => setY(+e.target.value)}
            />
          </label>
        </div>
        <div className="layers-grid">
          <label>
            {t('Escala', 'Scale')} · {scale.toFixed(1)}×
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.1}
              value={scale}
              onChange={(e) => setScale(+e.target.value)}
            />
          </label>
          <label>
            {t('Duración', 'Duration')} · {seconds.toFixed(1)} s
            <input
              type="range"
              min={0.4}
              max={6}
              step={0.2}
              value={seconds}
              onChange={(e) => setSeconds(+e.target.value)}
            />
          </label>
        </div>
        <button type="button" className="layers-add" disabled={!canAdd} onClick={add}>
          <Plus />
          {t('Añadir capa aquí', 'Add layer here')}
        </button>
        {!!items.length && (
          <div className="layer-list">
            {items.map((item, i) => {
              const hidden = item.visible === false
              const ord = item.order ?? defaultLayerOrder(item.kind)
              const out = item.anchor === 'source' ? sourceToOutput(clip, item.start) : item.start
              return (
                <div className={'layer-row' + (hidden ? ' hidden-layer' : '')} key={item.id}>
                  <button type="button" className="layer-jump" onClick={() => seekOutput(out ?? 0)}>
                    <time>{clock(out ?? item.start, true)}</time>
                    <span>{item.title ?? item.label ?? kindLabels[item.kind]}</span>
                    <small>z{ord}</small>
                  </button>
                  <button
                    type="button"
                    aria-label={t('Subir orden', 'Raise layer') + ' ' + item.id}
                    onClick={() => patchLayer(i, { order: Math.min(100, ord + 5) })}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    type="button"
                    aria-label={t('Bajar orden', 'Lower layer') + ' ' + item.id}
                    onClick={() => patchLayer(i, { order: Math.max(0, ord - 5) })}
                  >
                    <ArrowDown />
                  </button>
                  <button
                    type="button"
                    aria-label={
                      (hidden ? t('Mostrar capa', 'Show layer') : t('Ocultar capa', 'Hide layer')) +
                      ' ' +
                      item.id
                    }
                    onClick={() => patchLayer(i, { visible: hidden })}
                  >
                    {hidden ? <EyeOff /> : <Eye />}
                  </button>
                  <button
                    type="button"
                    aria-label={t('Quitar capa', 'Remove layer') + ' ' + item.id}
                    onClick={() => {
                      const next = items.filter((_, idx) => idx !== i)
                      change({ layers: next.length ? next : undefined })
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </details>
    </section>
  )
}
