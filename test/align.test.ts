import test from 'node:test'
import assert from 'node:assert/strict'
import { align } from '../src/align.ts'
const cues = [
  { text: '¿Cómo va, va la venta?', start: 0, end: 3e6, wordStarts: [0, 4e5, 9e5, 1e6, 1.2e6] },
]
const heard = (text: string, start: number, confidence = 1) => ({
  text,
  start,
  end: start + 1e5,
  confidence,
})
test('anchor repeated words to the closest onset and keep original text through omissions', () => {
  const result = align(cues, [
    heard('como', 1e5),
    heard('va', 91e4),
    heard('la', 1e6, 0.2),
    heard('venta', 22e5),
  ])
  assert.equal(result.matched, 3)
  assert.equal(result.timingSource, 'estimated')
  assert.deepEqual(result.unmatchedAudio, [heard('la', 1e6, 0.2)])
  assert.equal(result.words[1].heard, null)
  assert.equal(result.words[2].start, 91e4)
  assert.equal(result.words[3].heard, null)
  assert.ok(result.words[3].start > 91e4 && result.words[3].start < 22e5)
  assert.equal(result.words[4].text, 'venta?')
  assert.equal(cues[0].wordStarts[0], 0)
})
test('ignore remote matches and never replace a transcript with recognizer guesses', () => {
  const r = align(cues, [heard('venta', 7e6), heard('other', 4e5)])
  assert.equal(r.matched, 0)
  assert.deepEqual(
    r.words.map((w) => w.start),
    cues[0].wordStarts,
  )
})

test('surface possible omissions even when every caption word matches', () => {
  const extra = heard('no', 4e5)
  const r = align(
    [{ text: 'Ahora puedo', start: 0, end: 1e6 }],
    [heard('Ahora', 0), extra, heard('puedo', 6e5)],
  )
  assert.equal(r.timingSource, 'aligned')
  assert.deepEqual(
    r.words.map((w) => w.text),
    ['Ahora', 'puedo'],
  )
  assert.deepEqual(r.unmatchedAudio, [extra])
  assert.equal(align([], []).timingSource, 'estimated')
})
