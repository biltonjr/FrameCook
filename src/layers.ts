import { z } from 'zod'
import { captionColor, readableOn } from './graphics.ts'
import type { Edit } from './model.ts'
import { motionAssetId, motionAssetLimit } from './motion-assets.ts'
import { clipDuration, clipSegments, segmentSpeed } from './segments.ts'
import { clock, SECOND } from './time.ts'

export const layerKinds = ['explanation', 'pointer', 'mask', 'counter', 'motion'] as const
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

export const maxLayers = 64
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
    width: z.number().min(6).max(100).optional(),
    height: z.number().min(4).max(100).optional(),
    // motion asset fields (transparent HyperFrames / alpha video overlays)
    asset: motionAssetId.optional(),
    scene: motionAssetId.optional(),
    offset: us.max(motionAssetLimit).optional(),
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
    if (layer.kind === 'motion' && !layer.asset) {
      ctx.addIssue({ code: 'custom', message: 'MISSING_MOTION_ASSET', path: ['asset'] })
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
    case 'motion':
      return 68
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
    case 'motion':
      return 'none'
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

export function hasMotionLayers(clip: Pick<Edit, 'layers'>): boolean {
  return !!clip.layers?.some((l) => l.visible !== false && l.kind === 'motion')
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
        // Preserve the interpolated positions even if both keys fall outside the trim.
        outPath = slicePath(layer.path, a, b, outStart, speed)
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

function pointAt(path: LayerPoint[], at: number) {
  const next = path.findIndex((p) => p.at >= at)
  if (next <= 0) return { ...(next < 0 ? path.at(-1)! : path[0]), at }
  const a = path[next - 1],
    b = path[next]
  const u = (at - a.at) / (b.at - a.at)
  return { at, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }
}

export function slicePath(
  path: LayerPoint[],
  start: number,
  end: number,
  outStart: number,
  speed = 1,
) {
  const points = [
    pointAt(path, start),
    ...path.filter((p) => p.at > start && p.at < end),
    pointAt(path, end),
  ]
  return points
    .map((p) => ({ ...p, at: outStart + Math.round((p.at - start) / speed) }))
    .filter((p, i, all) => i === all.length - 1 || p.at < all[i + 1].at)
}

export function layerPositionAt(layer: PlacedLayer, outUs: number) {
  const { x, y } = layer.outPath?.length ? pointAt(layer.outPath, outUs) : layer
  return { x: x * 10.8, y: y * 19.2 }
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

export function motionGeometry(layer: PlacedLayer, outUs: number): RectBox {
  const { x: cx, y: cy } = layerPositionAt(layer, outUs)
  const s = layer.resolvedScale
  const rawW = Math.round((layer.width ?? 100) * 10.8 * s)
  const rawH = Math.round((layer.height ?? 100) * 19.2 * s)
  const width = Math.max(32, Math.min(1080, Math.floor(rawW / 2) * 2))
  const height = Math.max(32, Math.min(1920, Math.floor(rawH / 2) * 2))
  const left = Math.round(Math.max(0, Math.min(1080 - width, cx - width / 2)))
  const top = Math.round(Math.max(0, Math.min(1920 - height, cy - height / 2)))
  return { left, top, right: left + width, bottom: top + height, width, height }
}

export function layerBounds(layer: PlacedLayer, outUs = layer.outStart): RectBox {
  if (layer.kind === 'explanation') return explanationGeometry(layer, outUs).box
  if (layer.kind === 'mask') return maskGeometry(layer, outUs).box
  if (layer.kind === 'counter') return counterGeometry(layer, outUs).box
  if (layer.kind === 'motion') return motionGeometry(layer, outUs)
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

type Point = [number, number]
type Paint = { color: string; opacity: number }
type Drawing = Paint &
  (
    | { kind: 'shape'; points: Point[]; stroke: number }
    | {
        kind: 'text'
        x: number
        y: number
        size: number
        bold: boolean
        center: boolean
        text: string
      }
  )

// SVG and ASS consume the same transformed primitives, in the same paint order.
export function layerFrame(layer: PlacedLayer, at: number, accent: string) {
  if (layer.kind === 'motion') return []
  const motion = layerMotionAt(layer, at)
  const drawings: Drawing[] = []
  const scale = motion.scaleMul
  let cx = 0,
    cy = 0
  function center(b: RectBox) {
    cx = (b.left + b.right) / 2
    cy = (b.top + b.bottom) / 2
  }
  function point(x: number, y: number): Point {
    return [
      Math.round(cx + (x - cx) * scale + motion.offsetX),
      Math.round(cy + (y - cy) * scale + motion.offsetY),
    ]
  }
  function rect(x: number, y: number, w: number, h: number, color: string, alpha = 1) {
    drawings.push({
      kind: 'shape',
      color,
      opacity: motion.alpha * alpha,
      stroke: 0,
      points: [point(x, y), point(x + w, y), point(x + w, y + h), point(x, y + h)],
    })
  }
  function fill(b: RectBox, color: string, alpha = 1) {
    rect(b.left, b.top, b.width, b.height, color, alpha)
  }
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    color: string,
    center = true,
    bold = true,
  ) {
    const [px, py] = point(x, y)
    drawings.push({
      kind: 'text',
      text: value,
      x: px,
      y: py,
      size: Math.round(size * scale),
      color,
      opacity: motion.alpha,
      center,
      bold,
    })
  }
  const color = layer.color ?? accent
  switch (layer.kind) {
    case 'mask': {
      const { box: b, mode, strips, border: w } = maskGeometry(layer, at)
      center(b)
      if (mode === 'obscure') fill(b, layer.color ?? '#10141a')
      else {
        if (mode === 'spotlight') for (const strip of strips) fill(strip, '#000000')
        else fill(b, color, 0.2)
        rect(b.left, b.top, b.width, w, color)
        rect(b.left, b.bottom - w, b.width, w, color)
        rect(b.left, b.top + w, w, b.height - 2 * w, color)
        rect(b.right - w, b.top + w, w, b.height - 2 * w, color)
      }
      break
    }
    case 'pointer': {
      const g = pointerGeometry(layer, at)
      cx = g.tip.x
      cy = g.tip.y
      drawings.push({
        kind: 'shape',
        points: g.polygon.map(([x, y]) => point(x, y)),
        color,
        opacity: motion.alpha,
        stroke: Math.round(4 * scale),
      })
      const b = g.labelBox
      if (b && layer.label) {
        fill(b, color)
        text(
          layer.label,
          (b.left + b.right) / 2,
          (b.top + b.bottom) / 2,
          g.labelSize,
          readableOn(color),
        )
      }
      break
    }
    case 'explanation': {
      const g = explanationGeometry(layer, at)
      center(g.box)
      fill(g.box, '#10141a', 0.92)
      rect(g.box.left, g.box.top, g.accentWidth, g.box.height, color)
      const x = g.box.left + g.accentWidth + g.padX
      let y = g.box.top + g.padY
      function lines(values: string[], size: number, leading: number, ink: string, bold = true) {
        for (const value of values) {
          text(value, x, y, size, ink, false, bold)
          y += size * leading
        }
      }
      lines(g.tagLines, g.tagSize, 1.45, color)
      lines(g.titleLines, g.titleSize, 1.24, '#ffffff')
      y += 10 * layer.resolvedScale
      lines(g.bodyLines, g.bodySize, 1.28, '#d6dae4', false)
      break
    }
    case 'counter': {
      const g = counterGeometry(layer, at)
      center(g.box)
      fill(g.box, '#10141a', 0.92)
      rect(g.box.left, g.box.top, g.box.width, g.barHeight, color)
      text(counterValueAt(layer, at), cx, g.numCenterY, g.numSize, color)
      if (layer.label && g.labelCenterY !== undefined)
        text(layer.label, cx, g.labelCenterY, g.labelSize, '#ffffff')
    }
  }
  return drawings
}

export function layerAssStyleLine() {
  return 'Style: LayerFx,DejaVu Sans,44,&H00FFFFFF,&H00FFFFFF,&H0010141A,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1'
}

function assDrawing(d: Drawing) {
  const paint = '\\shad0\\1c&H' + bgr(d.color) + '&\\1a&H' + assAlpha(d.opacity) + '&'
  if (d.kind === 'text') {
    return (
      '{\\an' +
      (d.center ? 5 : 7) +
      '\\q2\\pos(' +
      d.x +
      ',' +
      d.y +
      ')\\fs' +
      d.size +
      '\\b' +
      Number(d.bold) +
      '\\bord0' +
      paint +
      '}' +
      plainAss(d.text)
    )
  }
  const [first, ...rest] = d.points
  return (
    '{\\an7\\pos(0,0)\\bord' +
    d.stroke +
    '\\3c&H1A1410&\\3a&H' +
    assAlpha(d.opacity) +
    '&' +
    paint +
    '\\p1}m ' +
    first.join(' ') +
    ' l ' +
    rest.flat().join(' ') +
    '{\\p0}'
  )
}

// Use the presentation clock, including ASS's centisecond precision.
export const layerTime = (us: number) => Math.round(us / 10000) * 10000
const sampleAt = (frame: number) => Math.round((frame * SECOND) / 30)
export function layerSampleAt(start: number, us: number) {
  return Math.max(start, sampleAt(Math.floor(((us + 1) * 30) / SECOND)))
}

// Reserve four ASS slots for the caption, its highlight, the hook and callouts.
const orderStride = maxLayers + 4
export const captionLayer = 50 * orderStride - 4
export function layerAssEvents(layer: PlacedLayer, clip: Pick<Edit, 'graphics'>) {
  if (layer.kind === 'motion') return []
  const order = layer.resolvedOrder * orderStride + layer.index
  const accent = captionColor(clip as Edit)
  const events: string[] = []
  const start = layerTime(layer.outStart),
    end = layerTime(layer.outEnd)
  // Static spans need one event per primitive, even on long cuts.
  const animated = layer.resolvedMotion !== 'none'
  const moving = layer.outPath?.length || layer.kind === 'counter'
  let from = start
  while (from < end) {
    const frame = Math.ceil((from * 30) / SECOND)
    const at = Math.max(layer.outStart, sampleAt(frame))
    const stable = !moving && (!animated || at >= layer.outStart + 180000)
    let until = stable ? (animated ? end - 140000 : end) : from
    if (until <= from) until = Math.min(end, Math.floor(((frame + 1) * 100) / 30) * 10000)
    const prefix = [
      'Dialogue: ' + order,
      assTime(from),
      assTime(until),
      'LayerFx',
      '',
      0,
      0,
      0,
      '',
      '',
    ].join(',')
    for (const d of layerFrame(layer, at, accent)) events.push(prefix + assDrawing(d))
    from = until
  }
  return events
}
