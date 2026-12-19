import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readingBlocks, readingProgress, readingWindow } from '../src/reading.ts'

import { Store } from '../src/server/store.ts'
import { reading } from '../src/server/reading.ts'
import type { Project } from '../src/model.ts'

function transcript(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    start: i * 1e6,
    end: (i + 1) * 1e6,
    text: 'Statement ' + i,
  }))
}

test('cores partition every cue and neighboring context earns no credit', () => {
  const p = { cues: transcript(201), duration: 205e6 }
  const blocks = readingBlocks(p.cues)
  assert.deepEqual(
    blocks.map((b) => [b.first, b.last]),
    [
      [0, 99],
      [100, 199],
      [200, 200],
    ],
  )
  assert.equal(readingWindow(p.cues, blocks[0]).length, 102)
  const middle = readingWindow(p.cues, blocks[1])
  assert.deepEqual(middle[0], [98, 98e6, 99e6, 'Statement 98'])
  assert.equal(middle.at(-1)?.[0], 200)
  const partial = readingProgress(p, blocks, new Set([0, 2]))
  assert.deepEqual(partial.next, blocks[1])
  assert.equal(partial.reviewedCues, 101)
  assert.equal(partial.complete, false)
  const all = readingProgress(p, blocks, new Set([0, 1, 2]))
  assert.equal(all.complete, true)
  assert.equal(all.percent, 100)
  assert.equal(all.uncaptionedUs, 4e6)
  assert.equal(all.gapsAtLeastOneSecond, 1)
})

test('dense cues stay whole, missing transcripts never report full coverage', () => {
  const cues = transcript(25).map((c) => ({ ...c, text: 'a'.repeat(1500) }))
  const blocks = readingBlocks(cues)
  assert.deepEqual(
    blocks.map((b) => b.first),
    [0, 6, 12, 18, 24],
  )
  assert.equal(readingWindow(cues, blocks[1]).length, 10)
  const empty = readingProgress({ cues: [], duration: 2e6 }, [], new Set())
  assert.equal(empty.complete, false)
  assert.equal(empty.percent, null)
})

test('one missing cue cannot round up to 100 percent on a large source', () => {
  const p = { cues: transcript(49901), duration: 49901e6 }
  const blocks = readingBlocks(p.cues)
  const status = readingProgress(p, blocks, new Set(blocks.slice(0, -1).map((b) => b.block)))
  assert.equal(status.percent, 99.99)
  assert.equal(status.reviewedCues, 49900)
  assert.equal(status.next?.first, 49900)
})

const p: Project = {
  id: 'test',
  version: 1,
  name: 'Demo',
  width: 640,
  height: 360,
  duration: 202e6,
  cues: transcript(201),
  clips: [{ title: 'Demo', hook: '', start: 0, end: 1e6, style: 'off', position: 16, x: 50 }],
}
function noteFor({ block, token, first }: { block: number; token: string; first: number }) {
  return {
    block,
    token,
    summary: 'The guest describes a change.',
    evidence: [{ cue: first, quote: 'Statement ' + first, why: 'Compare with the earlier claim.' }],
  }
}

test('only grounded notes earn credit and changed transcripts invalidate work', () => {
  const store = new Store(':memory:')
  try {
    store.create(p)
    const read = () => reading(store, store.read(p.id))
    const first = read().block()
    assert.equal(read().status.reviewedCues, 0)
    const note = noteFor(first)
    assert.throws(() => read().save({ ...note, block: 1 }), /CONFLICT/)
    assert.throws(() => read().save({ ...note, evidence: [] }))
    assert.throws(() => read().save({ ...note, summary: '  ' }))
    assert.throws(() => read().save({ ...note, complete: true }))
    assert.throws(
      () => read().save({ ...note, evidence: [{ ...note.evidence[0], cue: 100 }] }),
      /OUTSIDE_BLOCK/,
    )
    assert.throws(
      () => read().save({ ...note, evidence: [{ ...note.evidence[0], quote: 'missing' }] }),
      /QUOTE_MISMATCH/,
    )
    read().save(note)
    assert.throws(() => read().save(note), /CONFLICT/)
    assert.equal(read().status.reviewedCues, 100)
    assert.equal(read().block().first, 100)
    assert.equal(read().page().notes[1].note, null)
    assert.equal(read().page().token, undefined)
    assert.throws(() => read().synthesize({}), /INCOMPLETE_READING/)
    store.change(p.id, { version: 1, name: 'Renamed' })
    assert.equal(read().status.reviewedCues, 100)
    const stale = noteFor(read().block())
    const cues = transcript(201)
    cues[200].text = 'A new qualification'
    store.change(p.id, { version: 2, cues })
    assert.throws(() => read().save(stale), /CONFLICT/)
    assert.equal(read().status.reviewedCues, 0)
    assert.equal(read().page().notes[0].note, null)
    assert.equal(store.read(p.id).version, 3)
  } finally {
    store.db.close()
  }
})

test('paginated notes connect distant cues only after every core is covered', () => {
  const store = new Store(':memory:')
  try {
    const source = { ...p, cues: transcript(901), duration: 901e6 }
    const read = () => reading(store, source)
    for (let i = 9; i >= 0; i--) read().save(noteFor(read().block(i)))
    const first = read().page()
    assert.equal(first.notes.length, 8)
    assert.equal(first.token, undefined)
    const last = read().page(first.nextPage!)
    assert.equal(last.stage, 'synthesis_due')
    const overview = {
      token: last.token,
      overview: 'The speaker reverses a claim.',
      threads: [{ cues: [0, 400, 900], connection: 'Promise, counterexample and correction.' }],
    }
    for (const cues of [
      [1, 1],
      [3, 2],
      [1, 901],
    ])
      assert.throws(
        () => read().synthesize({ ...overview, threads: [{ cues, connection: 'Invalid' }] }),
        /INVALID_THREAD/,
      )
    read().synthesize(overview)
    assert.equal(read().status.stage, 'synthesized')
    assert.deepEqual(read().page().synthesis.threads, overview.threads)
    assert.throws(() => read().synthesize(overview), /CONFLICT/)
    read().save({ ...noteFor(read().block(1)), summary: 'An important exception.' })
    assert.equal(read().status.stage, 'synthesis_due')
    assert.equal(read().page().synthesis, null)
    assert.throws(() => read().synthesize(overview), /CONFLICT/)
  } finally {
    store.db.close()
  }
})
