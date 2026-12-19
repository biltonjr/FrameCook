import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readingBlocks, readingProgress, readingWindow } from '../src/reading.ts'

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
