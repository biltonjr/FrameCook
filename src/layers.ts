import { z } from 'zod'
import { captionColor, readableOn } from './graphics.ts'
import type { Edit } from './model.ts'
import { clipDuration, clipSegments, segmentSpeed } from './segments.ts'
import { clock, SECOND } from './time.ts'

export const layerKinds = ['explanation', 'pointer', 'mask', 'counter'] as const
export type LayerKind = (typeof layerKinds)[number]

export const layerAnchors = ['output', 'source'] as const
export type LayerAnchor = (typeof layerAnchors)[number]

export const layerMotions = ['pop', 'slide', 'fade', 'none'] as const
export type LayerMotion = (typeof layerMotions)[number]

export const pointerDirections = ['up', 'down', 'left', 'right'] as const
export type PointerDirection = (typeof pointerDirections)[number]

export const maskModes = ['spotlight', 'highlight', 'obscure'] as const
export type MaskMode = (typeof maskModes)[number]

export const counterEasings = ['linear', 'easeOut', 'easeInOut'] as const
export type CounterEasing = (typeof counterEasings)[number]

export const maxLayers = 16
export const minLayerDuration = 200_000
export const maxLayerPathPoints = 60

const us = z.number().int().nonnegative()
const pct = z.number().min(0).max(100)
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i)

export const layerPointSchema = z
  .object({
    at: us,
    x: pct,
    y: pct,
  })
  .strict()

export type LayerPoint = z.infer<typeof layerPointSchema>

export const layerSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{1,40}$/),
    kind: z.enum(layerKinds),
    anchor: z.enum(layerAnchors).optional(),
    start: us,
    end: us,
    x: pct,
    y: pct,
    scale: z.number().min(0.4).max(2.5).optional(),
    visible: z.boolean().optional(),
    order: z.number().int().min(0).max(100).optional(),
    color: hexColor.optional(),
    opacity: z.number().min(0.05).max(1).optional(),
    motion: z.enum(layerMotions).optional(),
    path: z
      .array(layerPointSchema)
      .min(2)
      .max(maxLayerPathPoints)
      .refine((pts) => pts.every((p, i) => !i || p.at > pts[i - 1].at))
      .optional(),
    // explanation fields
    title: z.string().trim().min(1).max(60).optional(),
    body: z.string().trim().max(140).optional(),
    tag: z.string().trim().max(28).optional(),
    // shared box / pointer sizing
    width: z.number().min(6).max(96).optional(),
    height: z.number().min(4).max(90).optional(),
    // pointer fields
    direction: z.enum(pointerDirections).optional(),
    label: z.string().trim().max(44).optional(),
    length: z.number().min(6).max(30).optional(),
    // mask fields
    mode: z.enum(maskModes).optional(),
    // counter fields
    from: z.number().finite().optional(),
    to: z.number().finite().optional(),
    prefix: z.string().max(16).optional(),
    suffix: z.string().max(16).optional(),
    decimals: z.number().int().min(0).max(3).optional(),
    easing: z.enum(counterEasings).optional(),
    holdTail: z.number().min(0).max(0.7).optional(),
  })
  .strict()
  .superRefine((layer, ctx) => {
    if (layer.end <= layer.start || layer.end - layer.start < minLayerDuration) {
      ctx.addIssue({ code: 'custom', message: 'INVALID_LAYER_RANGE', path: ['end'] })
    }
    if (layer.kind === 'explanation' && !layer.title) {
      ctx.addIssue({ code: 'custom', message: 'MISSING_TITLE', path: ['title'] })
    }
    if (layer.kind === 'counter' && layer.to === undefined) {
      ctx.addIssue({ code: 'custom', message: 'MISSING_COUNTER_TARGET', path: ['to'] })
    }
  })

export type Layer = z.infer<typeof layerSchema>

export interface PlacedLayer extends Layer {
  index: number
  outStart: number
  outEnd: number
  resolvedOrder: number
  resolvedScale: number
  resolvedOpacity: number
  resolvedMotion: LayerMotion
  outPath?: LayerPoint[]
}

export function defaultLayerOrder(kind: LayerKind): number {
  switch (kind) {
    case 'mask':
      return 20
    case 'pointer':
      return 60
    case 'explanation':
      return 65
    case 'counter':
      return 70
  }
}

export function defaultLayerMotion(kind: LayerKind): LayerMotion {
  switch (kind) {
    case 'mask':
      return 'fade'
    case 'pointer':
      return 'slide'
    default:
      return 'pop'
  }
}

export function defaultLayerOpacity(layer: Pick<Layer, 'kind' | 'mode'>): number {
  if (layer.kind === 'mask') {
    if (layer.mode === 'obscure') return 0.96
    if (layer.mode === 'highlight') return 0.92
    return 0.68
  }
  return 1
}

export function hasVisibleLayers(clip: Pick<Edit, 'layers'>): boolean {
  return !!clip.layers?.some((l) => l.visible !== false)
}

export function clipLayers(
  clip: Pick<Edit, 'start' | 'end' | 'segments' | 'layers'>,
): PlacedLayer[] {
  if (!clip.layers?.length) return []
  const total = clipDuration(clip)
  if (total <= 0) return []
  const segs = clipSegments(clip)
  const placed: PlacedLayer[] = []

  for (const [index, layer] of clip.layers.entries()) {
    if (layer.visible === false) continue
    const anchor = layer.anchor ?? 'output'
    const baseMeta = {
      index,
      resolvedOrder: layer.order ?? defaultLayerOrder(layer.kind),
      resolvedScale: layer.scale ?? 1,
      resolvedOpacity: layer.opacity ?? defaultLayerOpacity(layer),
      resolvedMotion: layer.motion ?? defaultLayerMotion(layer.kind),
    }

    if (anchor === 'output') {
      const outStart = Math.max(0, Math.min(total, layer.start))
      const outEnd = Math.max(outStart, Math.min(total, layer.end))
      if (outEnd - outStart < 100_000) continue
      placed.push({
        ...layer,
        ...baseMeta,
        outStart,
        outEnd,
        ...(layer.path ? { outPath: layer.path } : {}),
      })
      continue
    }

    // Source-anchored layers follow segment reorders and scale cleanly with segment speed.
    for (const seg of segs) {
      const a = Math.max(layer.start, seg.start)
      const b = Math.min(layer.end, seg.end)
      if (b <= a) continue
      const speed = segmentSpeed(seg)
      const outStart = seg.outStart + Math.round((a - seg.start) / speed)
      const outEnd = Math.min(seg.outEnd, seg.outStart + Math.round((b - seg.start) / speed))
      if (outEnd - outStart < 100_000) continue
      let outPath: LayerPoint[] | undefined
      if (layer.path?.length) {
        const mapped = layer.path
          .filter((p) => p.at >= seg.start && p.at <= seg.end)
          .map((p) => ({
            at: seg.outStart + Math.round((p.at - seg.start) / speed),
            x: p.x,
            y: p.y,
          }))
        if (mapped.length >= 2) outPath = mapped
      }
      placed.push({
        ...layer,
        ...baseMeta,
        outStart,
        outEnd,
        ...(outPath ? { outPath } : {}),
      })
    }
  }

  return placed.sort(
    (a, b) => a.resolvedOrder - b.resolvedOrder || a.index - b.index || a.outStart - b.outStart,
  )
}

export function layerPositionAt(layer: PlacedLayer, outUs: number): { x: number; y: number } {
  const path = layer.outPath
  if (!path?.length) {
    return { x: layer.x * 10.8, y: layer.y * 19.2 }
  }
  if (outUs <= path[0].at) {
    return { x: path[0].x * 10.8, y: path[0].y * 19.2 }
  }
  const last = path[path.length - 1]
  if (outUs >= last.at) {
    return { x: last.x * 10.8, y: last.y * 19.2 }
  }
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]
    const b = path[i + 1]
    if (outUs >= a.at && outUs <= b.at) {
      const span = Math.max(1, b.at - a.at)
      const u = (outUs - a.at) / span
      return {
        x: (a.x + (b.x - a.x) * u) * 10.8,
        y: (a.y + (b.y - a.y) * u) * 19.2,
      }
    }
  }
  return { x: layer.x * 10.8, y: layer.y * 19.2 }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const easeOutCubic = (t: number) => 1 - (1 - clamp01(t)) ** 3
const easeInOutCubic = (t: number) => {
  const u = clamp01(t)
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
}

export function layerMotionAt(layer: PlacedLayer, outUs: number) {
  const dur = Math.max(1, layer.outEnd - layer.outStart)
  const age = Math.max(0, outUs - layer.outStart)
  const rem = Math.max(0, layer.outEnd - outUs)
  const inUs = Math.min(180_000, Math.floor(dur * 0.35))
  const outUsDur = Math.min(140_000, Math.floor(dur * 0.25))
  const fadeOut = outUsDur > 0 ? clamp01(rem / outUsDur) : 1
  if (layer.resolvedMotion === 'none') {
    return { alpha: layer.resolvedOpacity, scaleMul: 1, offsetX: 0, offsetY: 0 }
  }
  // Lead by one 30 fps frame so a newly placed layer is immediately visible when paused on its first frame.
  const p = inUs > 0 ? easeOutCubic((age + 33_333) / inUs) : 1
  if (layer.resolvedMotion === 'fade') {
    return { alpha: layer.resolvedOpacity * p * fadeOut, scaleMul: 1, offsetX: 0, offsetY: 0 }
  }
  if (layer.resolvedMotion === 'slide') {
    const shift = Math.round(34 * (1 - p) * layer.resolvedScale)
    const dir = layer.direction ?? 'down'
    const offsetX = dir === 'left' ? shift : dir === 'right' ? -shift : 0
    const offsetY = dir === 'up' ? shift : dir === 'down' ? -shift : -shift
    return { alpha: layer.resolvedOpacity * p * fadeOut, scaleMul: 1, offsetX, offsetY }
  }
  // 'pop'
  const scaleMul = 0.86 + 0.14 * p
  return { alpha: layer.resolvedOpacity * p * fadeOut, scaleMul, offsetX: 0, offsetY: 0 }
}

export function counterValueAt(
  layer: Pick<
    PlacedLayer,
    'outStart' | 'outEnd' | 'from' | 'to' | 'prefix' | 'suffix' | 'decimals' | 'easing' | 'holdTail'
  >,
  outUs: number,
): string {
  const from = layer.from ?? 0
  const to = layer.to ?? 0
  const dur = Math.max(1, layer.outEnd - layer.outStart)
  const hold = layer.holdTail ?? 0.25
  const rampDur = Math.max(1, dur * (1 - hold))
  const raw = clamp01((outUs - layer.outStart) / rampDur)
  const easing = layer.easing ?? 'easeOut'
  const t =
    easing === 'linear' ? raw : easing === 'easeInOut' ? easeInOutCubic(raw) : easeOutCubic(raw)
  const val = from + (to - from) * t
  const decimals = layer.decimals ?? 0
  const fixed = Math.abs(val) < 1e-9 ? (0).toFixed(decimals) : val.toFixed(decimals)
  const [intPart, fracPart] = fixed.split('.')
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return (
    (layer.prefix ?? '') +
    (fracPart !== undefined ? `${grouped}.${fracPart}` : grouped) +
    (layer.suffix ?? '')
  )
}

export function counterSteps(layer: PlacedLayer): { start: number; end: number; text: string }[] {
  const stepUs = Math.round(SECOND / 30)
  const out: { start: number; end: number; text: string }[] = []
  for (let t = layer.outStart; t < layer.outEnd; t += stepUs) {
    const end = Math.min(layer.outEnd, t + stepUs)
    const text = counterValueAt(layer, t)
    const prev = out.at(-1)
    if (prev && prev.text === text) prev.end = end
    else out.push({ start: t, end, text })
  }
  return out
}

export function wrapText(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const lines: string[] = []
  let current = ''
  for (const w of words) {
    if (!current) {
      current = w
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ' ' + w
    } else {
      lines.push(current)
      current = w
    }
  }
  if (current) lines.push(current)
  return lines
}

export interface RectBox {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export interface ExplanationGeom {
  box: RectBox
  accentWidth: number
  padX: number
  padY: number
  tagSize: number
  titleSize: number
  bodySize: number
  tagLines: string[]
  titleLines: string[]
  bodyLines: string[]
}

export function explanationGeometry(layer: PlacedLayer, outUs: number): ExplanationGeom {
  const { x: cx, y: cy } = layerPositionAt(layer, outUs)
  const s = layer.resolvedScale
  const rawW = Math.round((layer.width ?? 76) * 10.8 * s)
  const width = Math.max(240, Math.min(980, rawW))
  const accentWidth = Math.max(8, Math.round(12 * s))
  const padX = Math.round(28 * s)
  const padY = Math.round(24 * s)
  const tagSize = Math.round(26 * s)
  const titleSize = Math.round(46 * s)
  const bodySize = Math.round(33 * s)
  const innerW = Math.max(120, width - accentWidth - padX * 2)
  const titleLines = wrapText(
    layer.title ?? '',
    Math.max(10, Math.floor(innerW / (titleSize * 0.54))),
  )
  const bodyLines = layer.body
    ? wrapText(layer.body, Math.max(14, Math.floor(innerW / (bodySize * 0.52))))
    : []
  const tagLines = layer.tag ? [layer.tag.toUpperCase()] : []
  const height = Math.round(
    padY * 2 +
      (tagLines.length ? tagSize * 1.45 : 0) +
      titleLines.length * titleSize * 1.24 +
      (bodyLines.length ? 10 * s + bodyLines.length * bodySize * 1.28 : 0),
  )
  const left = Math.round(Math.max(24, Math.min(1080 - 24 - width, cx - width / 2)))
  const top = Math.round(Math.max(24, Math.min(1920 - 24 - height, cy - height / 2)))
  return {
    box: { left, top, right: left + width, bottom: top + height, width, height },
    accentWidth,
    padX,
    padY,
    tagSize,
    titleSize,
    bodySize,
    tagLines,
    titleLines,
    bodyLines,
  }
}

export interface MaskGeom {
  mode: MaskMode
  box: RectBox
  border: number
  strips: RectBox[]
}

export function maskGeometry(layer: PlacedLayer, outUs: number): MaskGeom {
  const { x: cx, y: cy } = layerPositionAt(layer, outUs)
  const s = layer.resolvedScale
  const w = Math.max(40, Math.min(1080, Math.round((layer.width ?? 40) * 10.8 * s)))
  const h = Math.max(40, Math.min(1920, Math.round((layer.height ?? 22) * 19.2 * s)))
  const left = Math.round(Math.max(0, Math.min(1080 - w, cx - w / 2)))
  const top = Math.round(Math.max(0, Math.min(1920 - h, cy - h / 2)))
  const right = left + w
  const bottom = top + h
  const mode = layer.mode ?? 'spotlight'
  const border = Math.max(4, Math.round(7 * s))
  const strips: RectBox[] = []
  if (mode === 'spotlight') {
    if (top > 0)
      strips.push({ left: 0, top: 0, right: 1080, bottom: top, width: 1080, height: top })
    if (bottom < 1920)
      strips.push({
        left: 0,
        top: bottom,
        right: 1080,
        bottom: 1920,
        width: 1080,
        height: 1920 - bottom,
      })
    if (left > 0 && bottom > top)
      strips.push({ left: 0, top, right: left, bottom, width: left, height: bottom - top })
    if (right < 1080 && bottom > top)
      strips.push({
        left: right,
        top,
        right: 1080,
        bottom,
        width: 1080 - right,
        height: bottom - top,
      })
  }
  return { mode, box: { left, top, right, bottom, width: w, height: h }, border, strips }
}

export interface PointerGeom {
  tip: { x: number; y: number }
  tail: { x: number; y: number }
  polygon: [number, number][]
  labelBox?: RectBox
  labelSize: number
  direction: PointerDirection
}

export function pointerGeometry(layer: PlacedLayer, outUs: number): PointerGeom {
  const { x: tipX, y: tipY } = layerPositionAt(layer, outUs)
  const s = layer.resolvedScale
  const dir = layer.direction ?? 'down'
  const len = Math.round((layer.length ?? 13) * 10.8 * s)
  const headLen = Math.round(Math.min(len * 0.48, 54 * s))
  const headHalfW = Math.round(28 * s)
  const shaftHalfW = Math.round(9 * s)
  // Unit vector pointing FROM tip TOWARD tail
  const ux = dir === 'right' ? -1 : dir === 'left' ? 1 : 0
  const uy = dir === 'down' ? -1 : dir === 'up' ? 1 : 0
  // Perpendicular vector
  const px = -uy
  const py = ux
  const pt = (along: number, perp: number): [number, number] => [
    Math.round(tipX + ux * along + px * perp),
    Math.round(tipY + uy * along + py * perp),
  ]
  const polygon: [number, number][] = [
    pt(0, 0),
    pt(headLen, headHalfW),
    pt(headLen, shaftHalfW),
    pt(len, shaftHalfW),
    pt(len, -shaftHalfW),
    pt(headLen, -shaftHalfW),
    pt(headLen, -headHalfW),
  ]
  const tail = { x: Math.round(tipX + ux * len), y: Math.round(tipY + uy * len) }
  const labelSize = Math.round(34 * s)
  let labelBox: RectBox | undefined
  if (layer.label) {
    const padX = Math.round(22 * s)
    const padY = Math.round(14 * s)
    const w = Math.min(720, Math.round(layer.label.length * labelSize * 0.58 + padX * 2))
    const h = Math.round(labelSize * 1.25 + padY * 2)
    const gap = Math.round(12 * s)
    const cx =
      dir === 'left' ? tail.x + gap + w / 2 : dir === 'right' ? tail.x - gap - w / 2 : tail.x
    const cy = dir === 'up' ? tail.y + gap + h / 2 : dir === 'down' ? tail.y - gap - h / 2 : tail.y
    const left = Math.round(Math.max(20, Math.min(1080 - 20 - w, cx - w / 2)))
    const top = Math.round(Math.max(20, Math.min(1920 - 20 - h, cy - h / 2)))
    labelBox = { left, top, right: left + w, bottom: top + h, width: w, height: h }
  }
  return {
    tip: { x: Math.round(tipX), y: Math.round(tipY) },
    tail,
    polygon,
    labelBox,
    labelSize,
    direction: dir,
  }
}

export interface CounterGeom {
  box: RectBox
  barHeight: number
  numSize: number
  labelSize: number
  numCenterY: number
  labelCenterY?: number
}

export function counterGeometry(layer: PlacedLayer, outUs: number): CounterGeom {
  const { x: cx, y: cy } = layerPositionAt(layer, outUs)
  const s = layer.resolvedScale
  const numSize = Math.round(84 * s)
  const labelSize = Math.round(30 * s)
  const sample = counterValueAt(layer, layer.outEnd)
  const sampleStart = counterValueAt(layer, layer.outStart)
  const longest = sample.length >= sampleStart.length ? sample : sampleStart
  const padX = Math.round(34 * s)
  const padY = Math.round(22 * s)
  const barHeight = Math.max(6, Math.round(8 * s))
  const textW = Math.max(
    longest.length * numSize * 0.62,
    (layer.label?.length ?? 0) * labelSize * 0.56,
  )
  const width = Math.max(Math.round(180 * s), Math.min(920, Math.round(textW + padX * 2)))
  const height = Math.round(
    barHeight + padY * 2 + numSize * 1.15 + (layer.label ? labelSize * 1.45 + 6 * s : 0),
  )
  const left = Math.round(Math.max(24, Math.min(1080 - 24 - width, cx - width / 2)))
  const top = Math.round(Math.max(24, Math.min(1920 - 24 - height, cy - height / 2)))
  const numCenterY = Math.round(top + barHeight + padY + numSize * 0.55)
  const labelCenterY = layer.label
    ? Math.round(top + barHeight + padY + numSize * 1.18 + labelSize * 0.65)
    : undefined
  return {
    box: { left, top, right: left + width, bottom: top + height, width, height },
    barHeight,
    numSize,
    labelSize,
    numCenterY,
    labelCenterY,
  }
}

export function layerBounds(layer: PlacedLayer, outUs = layer.outStart): RectBox {
  if (layer.kind === 'explanation') return explanationGeometry(layer, outUs).box
  if (layer.kind === 'mask') return maskGeometry(layer, outUs).box
  if (layer.kind === 'counter') return counterGeometry(layer, outUs).box
  const p = pointerGeometry(layer, outUs)
  const xs = p.polygon.map(([x]) => x)
  const ys = p.polygon.map(([, y]) => y)
  let left = Math.min(...xs)
  let right = Math.max(...xs)
  let top = Math.min(...ys)
  let bottom = Math.max(...ys)
  if (p.labelBox) {
    left = Math.min(left, p.labelBox.left)
    right = Math.max(right, p.labelBox.right)
    top = Math.min(top, p.labelBox.top)
    bottom = Math.max(bottom, p.labelBox.bottom)
  }
  return { left, top, right, bottom, width: right - left, height: bottom - top }
}

function assTime(usVal: number) {
  const t = clock(Math.round(usVal / 10000) * 10000, true).slice(0, -1)
  return t.length === 8 ? '0:' + t : t
}

function bgr(hex: string) {
  return (hex.slice(5) + hex.slice(3, 5) + hex.slice(1, 3)).toUpperCase()
}

function assAlpha(opacity: number) {
  const a = Math.round((1 - clamp01(opacity)) * 255)
  return a.toString(16).toUpperCase().padStart(2, '0')
}

function plainAss(s: string) {
  return s.replaceAll('\\', '＼').replaceAll('{', '｛').replaceAll('}', '｝').replace(/\s+/g, ' ')
}

function rectDraw(b: RectBox) {
  return `m ${b.left} ${b.top} l ${b.right} ${b.top} ${b.right} ${b.bottom} ${b.left} ${b.bottom}`
}

function polyDraw(pts: [number, number][]) {
  const [first, ...rest] = pts
  return `m ${first[0]} ${first[1]} l ${rest.map(([x, y]) => `${x} ${y}`).join(' ')}`
}

export function layerAssStyleLine() {
  return 'Style: LayerFx,DejaVu Sans,44,&H00FFFFFF,&H00FFFFFF,&H0010141A,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1'
}

function motionAssFade(layer: PlacedLayer) {
  if (layer.resolvedMotion === 'none') return ''
  const durMs = Math.round((layer.outEnd - layer.outStart) / 1000)
  const inMs = Math.min(180, Math.floor(durMs * 0.35))
  const outMs = Math.min(140, Math.floor(durMs * 0.25))
  return `\\fad(${inMs},${outMs})`
}

function pathSlices(layer: PlacedLayer): { start: number; end: number; mid: number }[] {
  if (!layer.outPath?.length) {
    return [{ start: layer.outStart, end: layer.outEnd, mid: layer.outStart }]
  }
  const dur = layer.outEnd - layer.outStart
  const step = Math.max(66_667, Math.ceil(dur / 120))
  const slices: { start: number; end: number; mid: number }[] = []
  for (let t = layer.outStart; t < layer.outEnd; t += step) {
    const end = Math.min(layer.outEnd, t + step)
    slices.push({ start: t, end, mid: Math.round((t + end) / 2) })
  }
  return slices
}

export function layerAssEvents(layer: PlacedLayer, clip: Pick<Edit, 'graphics'>): string[] {
  const events: string[] = []
  const layerNum = layer.resolvedOrder
  const accentHex = layer.color ?? captionColor(clip as Edit)
  const accentBgr = bgr(accentHex)
  const accentInkBgr = bgr(readableOn(accentHex))
  const fade = layer.outPath?.length ? '' : motionAssFade(layer)

  const emit = (start: number, end: number, text: string, subOrder = 0) => {
    const s = assTime(start)
    const e = assTime(end)
    if (s === e) return
    // Preserve strict layer stacking across layers while keeping fill/text ordered inside one layer.
    const effectiveLayer = layerNum * 4 + subOrder
    events.push(['Dialogue: ' + effectiveLayer, s, e, 'LayerFx', '', 0, 0, 0, '', text].join(','))
  }

  if (layer.kind === 'mask') {
    for (const sl of pathSlices(layer)) {
      const g = maskGeometry(layer, sl.mid)
      const alpha = assAlpha(layer.resolvedOpacity)
      if (g.mode === 'spotlight') {
        const shape = g.strips.map(rectDraw).join(' ')
        if (shape) {
          emit(
            sl.start,
            sl.end,
            `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H000000&\\1a&H${alpha}&${fade}\\p1}${shape}{\\p0}`,
            0,
          )
        }
        const { left: l, top: t, right: r, bottom: b } = g.box
        const w = g.border
        const frame = [
          { left: l, top: t, right: r, bottom: Math.min(b, t + w), width: r - l, height: w },
          { left: l, top: Math.max(t, b - w), right: r, bottom: b, width: r - l, height: w },
          { left: l, top: t, right: Math.min(r, l + w), bottom: b, width: w, height: b - t },
          { left: Math.max(l, r - w), top: t, right: r, bottom: b, width: w, height: b - t },
        ]
          .map(rectDraw)
          .join(' ')
        emit(
          sl.start,
          sl.end,
          `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${accentBgr}&\\1a&H00&${fade}\\p1}${frame}{\\p0}`,
          1,
        )
      } else if (g.mode === 'highlight') {
        const tintAlpha = assAlpha(Math.min(0.24, layer.resolvedOpacity * 0.22))
        emit(
          sl.start,
          sl.end,
          `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${accentBgr}&\\1a&H${tintAlpha}&${fade}\\p1}${rectDraw(g.box)}{\\p0}`,
          0,
        )
        const { left: l, top: t, right: r, bottom: b } = g.box
        const w = g.border
        const frame = [
          { left: l, top: t, right: r, bottom: Math.min(b, t + w), width: r - l, height: w },
          { left: l, top: Math.max(t, b - w), right: r, bottom: b, width: r - l, height: w },
          { left: l, top: t, right: Math.min(r, l + w), bottom: b, width: w, height: b - t },
          { left: Math.max(l, r - w), top: t, right: r, bottom: b, width: w, height: b - t },
        ]
          .map(rectDraw)
          .join(' ')
        emit(
          sl.start,
          sl.end,
          `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${accentBgr}&\\1a&H${assAlpha(layer.resolvedOpacity)}&${fade}\\p1}${frame}{\\p0}`,
          1,
        )
      } else {
        // obscure
        const fillBgr = layer.color ? accentBgr : bgr('#10141a')
        emit(
          sl.start,
          sl.end,
          `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${fillBgr}&\\1a&H${alpha}&${fade}\\p1}${rectDraw(g.box)}{\\p0}`,
          0,
        )
      }
    }
    return events
  }

  if (layer.kind === 'explanation') {
    for (const sl of pathSlices(layer)) {
      const g = explanationGeometry(layer, sl.mid)
      const bgAlpha = assAlpha(layer.resolvedOpacity * 0.92)
      const fgAlpha = assAlpha(layer.resolvedOpacity)
      emit(
        sl.start,
        sl.end,
        `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H1A1410&\\1a&H${bgAlpha}&${fade}\\p1}${rectDraw(g.box)}{\\p0}`,
        0,
      )
      const stripe: RectBox = {
        left: g.box.left,
        top: g.box.top,
        right: g.box.left + g.accentWidth,
        bottom: g.box.bottom,
        width: g.accentWidth,
        height: g.box.height,
      }
      emit(
        sl.start,
        sl.end,
        `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${accentBgr}&\\1a&H${fgAlpha}&${fade}\\p1}${rectDraw(stripe)}{\\p0}`,
        1,
      )
      const textX = g.box.left + g.accentWidth + g.padX
      let y = g.box.top + g.padY
      if (g.tagLines.length) {
        emit(
          sl.start,
          sl.end,
          `{\\an7\\q2\\pos(${textX},${Math.round(y)})\\fs${g.tagSize}\\b1\\bord0\\shad0\\1c&H${accentBgr}&\\1a&H${fgAlpha}&${fade}}${plainAss(g.tagLines[0])}`,
          2,
        )
        y += g.tagSize * 1.45
      }
      if (g.titleLines.length) {
        emit(
          sl.start,
          sl.end,
          `{\\an7\\q2\\pos(${textX},${Math.round(y)})\\fs${g.titleSize}\\b1\\bord0\\shad0\\1c&HFFFFFF&\\1a&H${fgAlpha}&${fade}}${g.titleLines.map(plainAss).join('\\N')}`,
          2,
        )
        y += g.titleLines.length * g.titleSize * 1.24 + 10 * layer.resolvedScale
      }
      if (g.bodyLines.length) {
        emit(
          sl.start,
          sl.end,
          `{\\an7\\q2\\pos(${textX},${Math.round(y)})\\fs${g.bodySize}\\b0\\bord0\\shad0\\1c&HE4DAD6&\\1a&H${fgAlpha}&${fade}}${g.bodyLines.map(plainAss).join('\\N')}`,
          2,
        )
      }
    }
    return events
  }

  if (layer.kind === 'pointer') {
    for (const sl of pathSlices(layer)) {
      const g = pointerGeometry(layer, sl.mid)
      const fgAlpha = assAlpha(layer.resolvedOpacity)
      emit(
        sl.start,
        sl.end,
        `{\\an7\\pos(0,0)\\bord4\\shad0\\3c&H1A1410&\\1c&H${accentBgr}&\\1a&H${fgAlpha}&\\3a&H${fgAlpha}&${fade}\\p1}${polyDraw(g.polygon)}{\\p0}`,
        0,
      )
      if (g.labelBox && layer.label) {
        emit(
          sl.start,
          sl.end,
          `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${accentBgr}&\\1a&H${fgAlpha}&${fade}\\p1}${rectDraw(g.labelBox)}{\\p0}`,
          1,
        )
        const cx = Math.round((g.labelBox.left + g.labelBox.right) / 2)
        const cy = Math.round((g.labelBox.top + g.labelBox.bottom) / 2)
        emit(
          sl.start,
          sl.end,
          `{\\an5\\q2\\pos(${cx},${cy})\\fs${g.labelSize}\\b1\\bord0\\shad0\\1c&H${accentInkBgr}&\\1a&H${fgAlpha}&${fade}}${plainAss(layer.label)}`,
          2,
        )
      }
    }
    return events
  }

  // counter
  const g = counterGeometry(layer, layer.outStart)
  const bgAlpha = assAlpha(layer.resolvedOpacity * 0.92)
  const fgAlpha = assAlpha(layer.resolvedOpacity)
  emit(
    layer.outStart,
    layer.outEnd,
    `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H1A1410&\\1a&H${bgAlpha}&${fade}\\p1}${rectDraw(g.box)}{\\p0}`,
    0,
  )
  const bar: RectBox = {
    left: g.box.left,
    top: g.box.top,
    right: g.box.right,
    bottom: g.box.top + g.barHeight,
    width: g.box.width,
    height: g.barHeight,
  }
  emit(
    layer.outStart,
    layer.outEnd,
    `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${accentBgr}&\\1a&H${fgAlpha}&${fade}\\p1}${rectDraw(bar)}{\\p0}`,
    1,
  )
  const cx = Math.round((g.box.left + g.box.right) / 2)
  for (const step of counterSteps(layer)) {
    emit(
      step.start,
      step.end,
      `{\\an5\\q2\\pos(${cx},${g.numCenterY})\\fs${g.numSize}\\b1\\bord0\\shad0\\1c&H${accentBgr}&\\1a&H${fgAlpha}&}${plainAss(step.text)}`,
      2,
    )
  }
  if (layer.label && g.labelCenterY !== undefined) {
    emit(
      layer.outStart,
      layer.outEnd,
      `{\\an5\\q2\\pos(${cx},${g.labelCenterY})\\fs${g.labelSize}\\b1\\bord0\\shad0\\1c&HFFFFFF&\\1a&H${fgAlpha}&${fade}}${plainAss(layer.label)}`,
      2,
    )
  }
  return events
}
