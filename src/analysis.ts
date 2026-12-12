import { shotAt, type Edit } from './model.ts'

type Box = [center: number, width: number, top: number, height: number]
export type Scan = { samples: Box[][]; step: number; cuts: number[]; pauses: [number, number][] }
type View = { at: number; x: number; reason: 'single' | 'group' | 'missing' | 'motion' }
export type Analysis = ReturnType<typeof analyze>

function median(values: number[]) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

export function analyze(scan: Scan, clip: Edit, width: number, height: number) {
  const { start, end } = clip
  const crop = Math.min(1, (height * 9) / (16 * width))
  const cuts = scan.cuts.filter((c) => c > start && c < end)
  const views: View[] = []
  let zoom = 115
  const shots: { at: number; x: number }[] = []
  for (const [index, at] of [start, ...cuts].entries()) {
    const until = cuts[index] ?? end
    const frames = scan.samples.slice(
      Math.ceil((at - start) / scan.step),
      Math.ceil((until - start) / scan.step),
    )
    const single = frames.filter((f) => f.length === 1).map((f) => f[0])
    const group = frames.filter((f) => f.length > 1).length
    const fallback = shotAt(clip, at)?.x ?? clip.x
    const center = median(single.map((f) => f[0]))
    const pan =
      crop === 1 ? 50 : Math.round(Math.min(1, Math.max(0, (center - crop / 2) / (1 - crop))) * 100)
    const offset = crop / 2 + (pan * (1 - crop)) / 100
    const extent = single.map(([x, w]) => 2 * Math.abs(x - offset) + w)
    const reason: View['reason'] =
      group && group >= frames.length * 0.15
        ? 'group'
        : single.length < Math.max(2, frames.length * 0.7)
          ? 'missing'
          : extent.filter((e) => e > crop * 0.94).length > single.length * 0.06
            ? 'motion'
            : 'single'
    const x = reason === 'single' ? pan : fallback
    views.push({ at, x, reason })
    if (at > start) shots.push({ at, x })
    if (reason !== 'single') {
      zoom = 100
      for (const s of clip.shots ?? []) if (s.at > at && s.at < until) shots.push(s)
    } else {
      for (const [i, [, , y, h]] of single.entries()) {
        // Limit magnification by the tightest observed side or vertical margin.
        const fill = Math.max(extent[i] / crop, 1 - 2 * y, 2 * (y + h) - 1, h / 0.34)
        zoom = Math.min(zoom, Math.max(100, Math.floor(82 / fill)))
      }
    }
  }
  if (shots.length > 60) throw Error('TOO_MANY_SHOTS')
  const pauses = scan.pauses
    .map(([a, b]) => ({ start: Math.max(start, a), end: Math.min(end, b) }))
    .filter((s) => s.end - s.start >= 450000)
  const first = pauses.find((s) => s.start <= start + 20000)
  const last = pauses.find((s) => s.end >= end - 20000)
  const left = first ? first.end - 140000 : start
  const right = last ? last.start + 200000 : end
  const trim =
    (left > start || right < end) && right - left >= 500000 ? { start: left, end: right } : null
  return { views, framing: { x: views[0].x, shots }, zoom, pauses, trim }
}
