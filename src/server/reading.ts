import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Project } from '../model.ts'
import { readingBlocks, readingProgress, readingWindow } from '../reading.ts'
import type { Store } from './store.ts'

const index = z.number().int().nonnegative()
const text = z.string().trim().min(1)
const token = z.string().length(64)
const note = z
  .object({
    block: index,
    token,
    summary: text.max(480),
    evidence: z
      .array(z.object({ cue: index, quote: text.max(180), why: text.max(240) }).strict())
      .min(1)
      .max(8),
  })
  .strict()
const synthesis = z
  .object({
    token,
    overview: text.max(1200),
    threads: z
      .array(
        z
          .object({
            cues: z.array(index).min(2).max(12),
            connection: text.max(360),
          })
          .strict(),
      )
      .max(24),
  })
  .strict()

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const overviewSlot = -1

// One synchronous operation per request. Editing the cut alone preserves transcript notes.
export function reading(store: Store, p: Project) {
  const blocks = readingBlocks(p.cues)
  const stamp = hash(['reading-v1', p.id, p.duration, p.cues, blocks])
  const notes = store.readingNotes(p.id, stamp)
  const progress = readingProgress(p, blocks, new Set(notes.keys()))
  // A synthesis belongs to the exact ordered notes. Revising any note reopens this stage.
  const basis = progress.complete ? hash([stamp, ...notes]) : undefined
  const saved = basis && store.readingNotes(p.id, basis).get(overviewSlot)
  const status = {
    source: p.id,
    version: p.version,
    duration: p.duration,
    timebase: 'source microseconds',
    ...progress,
    stage: !blocks.length
      ? 'no_transcript'
      : !progress.complete
        ? 'reading'
        : saved
          ? 'synthesized'
          : 'synthesis_due',
  }
  const blockToken = (i: number) => hash([stamp, i, notes.get(i)])
  const synthesisToken = () => hash([basis, saved])
  function entry(block: number) {
    const row = notes.get(block)
    return { ...blocks[block], note: row ? JSON.parse(row) : null }
  }
  return {
    status,
    block(i = progress.next?.block) {
      if (i === undefined || !blocks[i]) throw Error('INVALID_BLOCK')
      return {
        ...status,
        ...entry(i),
        token: blockToken(i),
        cues: readingWindow(p.cues, blocks[i]),
      }
    },
    page(first = 0) {
      if (!blocks[first]) throw Error('INVALID_BLOCK')
      const page = blocks.slice(first, first + 8).map((b) => entry(b.block))
      const nextPage = first + page.length < blocks.length ? first + page.length : null
      return {
        ...status,
        notes: page,
        nextPage,
        synthesis: saved ? JSON.parse(saved) : null,
        ...(basis && nextPage === null ? { token: synthesisToken() } : {}),
      }
    },
    save(raw: unknown) {
      const { token, block, ...body } = note.parse(raw)
      const core = blocks[block]
      if (!core || token !== blockToken(block)) throw Error('CONFLICT')
      for (const { cue, quote } of body.evidence) {
        if (cue < core.first || cue > core.last) throw Error('OUTSIDE_BLOCK')
        if (!p.cues[cue].text.includes(quote)) throw Error('QUOTE_MISMATCH')
      }
      store.saveReading(p.id, block, stamp, JSON.stringify(body))
    },
    synthesize(raw: unknown) {
      if (!basis) throw Error('INCOMPLETE_READING')
      const { token, ...body } = synthesis.parse(raw)
      if (token !== synthesisToken()) throw Error('CONFLICT')
      for (const { cues } of body.threads)
        if (cues.some((cue, i) => !p.cues[cue] || (i > 0 && cue <= cues[i - 1])))
          throw Error('INVALID_THREAD')
      store.saveReading(p.id, overviewSlot, basis, JSON.stringify(body))
    },
  }
}
