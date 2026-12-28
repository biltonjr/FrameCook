import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, Layers, Plus, Trash2, Upload } from 'lucide-react'
import {
  defaultLayerOrder,
  layerKinds,
  maskModes,
  maxLayers,
  pointerDirections,
  type Layer,
  type LayerKind,
  type MaskMode,
  type PointerDirection,
} from '../layers.ts'
import type { Edit } from '../model.ts'
import { motionAssetLimit, type MotionAsset } from '../motion-assets.ts'
import { sourceToOutput } from '../segments.ts'
import { clock, SECOND } from '../time.ts'
import type { Translate } from './timeline.tsx'
import './layers.css'

export { LayerPreview } from './layer-preview.tsx'
export { MotionLayerPreview } from './motion-preview.tsx'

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
  const [motionAssets, setMotionAssets] = useState<MotionAsset[]>([])
  const [selectedAsset, setSelectedAsset] = useState('')
  const [boxWidth, setBoxWidth] = useState(84)
  const [boxHeight, setBoxHeight] = useState(32)
  const [uploading, setUploading] = useState(false)
  const [uploadErr, setUploadErr] = useState(false)
  const motionFile = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/motion-assets')
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: MotionAsset[]) => {
        setMotionAssets(rows)
        if (rows[0]) setSelectedAsset((prev) => prev || rows[0].id)
      })
      .catch(() => {})
  }, [])

  function pickMotionAsset(id: string, list = motionAssets) {
    setSelectedAsset(id)
    const found = list.find((a) => a.id === id)
    if (!found) return
    setSeconds(found.duration / SECOND)
    setBoxWidth(Math.min(100, Math.max(12, Math.round((found.width / 1080) * 100))))
    setBoxHeight(Math.min(100, Math.max(10, Math.round((found.height / 1920) * 100))))
  }

  async function uploadMotion(file: File) {
    setUploading(true)
    setUploadErr(false)
    try {
      const data = new FormData()
      data.append('media', file)
      const res = await fetch('/api/motion-assets', { method: 'POST', body: data })
      if (!res.ok) throw Error('FAILED')
      const created: MotionAsset = await res.json()
      const next = [created, ...motionAssets.filter((a) => a.id !== created.id)]
      setMotionAssets(next)
      pickMotionAsset(created.id, next)
    } catch {
      setUploadErr(true)
    } finally {
      setUploading(false)
    }
  }

  const kindLabels: Record<LayerKind, string> = {
    explanation: t('Explicación', 'Explanation'),
    pointer: t('Puntero', 'Pointer'),
    mask: t('Máscara', 'Mask'),
    counter: t('Contador', 'Counter'),
    motion: t('Animación', 'Motion'),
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
    (kind !== 'motion' || !!selectedAsset) &&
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
      ...(kind === 'motion'
        ? {
            asset: selectedAsset,
            width: boxWidth,
            height: boxHeight,
            offset: 0,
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
            'Explicaciones, punteros, máscaras, contadores y animaciones con posición, escala y orden.',
            'Explanations, pointers, masks, counters and motion graphics with position, scale and z-order.',
          )}
        </small>
        <div className="choices" role="group" aria-label={t('Tipo de capa', 'Layer kind')}>
          {layerKinds.map((k) => (
            <button
              key={k}
              type="button"
              className={kind === k ? 'chosen' : ''}
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k)
                if (k === 'motion') pickMotionAsset(selectedAsset)
                else if (kind === 'motion') setSeconds(2.2)
              }}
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
        {kind === 'motion' && (
          <>
            <input
              ref={motionFile}
              type="file"
              hidden
              accept="video/quicktime,video/webm,image/png,image/webp,.mov,.webm,.png,.webp"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void uploadMotion(f)
              }}
            />
            <button
              type="button"
              className="layers-add"
              disabled={uploading}
              onClick={() => motionFile.current?.click()}
            >
              <Upload />
              {uploading
                ? t('Importando animación…', 'Importing motion…')
                : t(
                    'Importar HyperFrames / alfa (.mov, .webm, .png)',
                    'Import HyperFrames / alpha (.mov, .webm, .png)',
                  )}
            </button>
            {uploadErr && (
              <small role="alert">
                {t(
                  'No se pudo importar. Usa .mov, .webm o .png de 0,2–180 s.',
                  'Import failed. Use .mov, .webm or .png (0.2–180 s).',
                )}
              </small>
            )}
            {!!motionAssets.length && (
              <select
                aria-label={t('Animación transparente', 'Transparent motion asset')}
                value={selectedAsset}
                onChange={(e) => pickMotionAsset(e.target.value)}
              >
                {motionAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.width}×{a.height} · {(a.duration / SECOND).toFixed(1)} s)
                  </option>
                ))}
              </select>
            )}
            <div className="layers-grid">
              <label>
                {t('Ancho', 'Width')} · {boxWidth}%
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={boxWidth}
                  onChange={(e) => setBoxWidth(+e.target.value)}
                />
              </label>
              <label>
                {t('Alto', 'Height')} · {boxHeight}%
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={boxHeight}
                  onChange={(e) => setBoxHeight(+e.target.value)}
                />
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
              min={kind === 'motion' ? 0.2 : 0.4}
              max={
                kind === 'motion'
                  ? Math.min(
                      totalDuration,
                      motionAssets.find((a) => a.id === selectedAsset)?.duration ??
                        motionAssetLimit,
                    ) / SECOND
                  : 6
              }
              step={kind === 'motion' ? 0.01 : 0.2}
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
                    <span>
                      {item.title ??
                        item.label ??
                        (item.asset
                          ? motionAssets.find((a) => a.id === item.asset)?.name
                          : undefined) ??
                        kindLabels[item.kind]}
                    </span>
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
