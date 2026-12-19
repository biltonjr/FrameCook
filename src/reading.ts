import { cueGaps, type Cue } from './captions.ts'
import type { Project } from './model.ts'

type Source = Pick<Project, 'cues' | 'duration'>
export type ReadingBlock = {
  block: number
  first: number
  last: number
  start: number
  end: number
}

// Disjoint cores. Only the requested block gets extra context, never extra credit.
export function readingBlocks(cues: Cue[]) {
  const blocks: ReadingBlock[] = []
  for (let first = 0; first < cues.length;) {
    let last = first
    let size = cues[first].text.length
    while (last + 1 < cues.length && last - first + 1 < 100) {
      size += cues[last + 1].text.length
      if (size > 10000) break
      last++
    }
    blocks.push({
      block: blocks.length,
      first,
      last,
      start: cues[first].start,
      end: cues[last].end,
    })
    first = last + 1
  }
  return blocks
}

export function readingWindow(cues: Cue[], { first, last }: ReadingBlock) {
  const from = Math.max(0, first - 2)
  return cues.slice(from, last + 3).map(({ start, end, text }, i) => [from + i, start, end, text])
}

export function readingProgress(p: Source, blocks: ReadingBlock[], reviewed: Set<number>) {
  const pending = blocks.filter((b) => !reviewed.has(b.block))
  const remaining = pending.reduce((n, b) => n + b.last - b.first + 1, 0)
  const total = p.cues.length
  const cueUs = p.cues.reduce((n, c) => n + c.end - c.start, 0)
  const gaps = cueGaps(p.cues, 0, p.duration)
  return {
    totalBlocks: blocks.length,
    reviewedBlocks: blocks.length - pending.length,
    next: pending[0] ?? null,
    totalCues: total,
    reviewedCues: total - remaining,
    percent: total ? Math.floor((10000 * (total - remaining)) / total) / 100 : null,
    complete: total > 0 && !remaining,
    cueUs,
    uncaptionedUs: p.duration - cueUs,
    gapsAtLeastOneSecond: gaps.length,
  }
}
