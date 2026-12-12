import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blocks, merge } from '../src/blocks.ts'

test('audio blocks stay below 30 minutes with five seconds of shared context', () => {
  assert.equal(blocks(1790e6).length, 1)
  assert.deepEqual(
    blocks(3600e6).map((b) => [b.start / 1e6, b.end / 1e6]),
    [
      [0, 1790],
      [1785, 3575],
      [3570, 3600],
    ],
  )
})
test('keep one copy of an overlapping phrase and anchor the third SRT to the source', () => {
  const texts = [
    '1\n00:29:46,000 --> 00:29:49,000\n¿De verdad?',
    '1\n00:00:01,100 --> 00:00:04,200\nDe verdad.\n\n2\n00:20:00,000 --> 00:20:01,000\nSeguimos',
    '1\n00:00:07,000 --> 00:00:10,000\nFinal',
  ]
  assert.throws(() => merge(3600e6, texts.slice(1)), /INCOMPLETE/)
  const joined = merge(3600e6, texts)
  assert.equal(joined.length, 3)
  assert.equal(joined[0].end, 1789200000)
  assert.equal(joined[2].start, 3577e6)
})
