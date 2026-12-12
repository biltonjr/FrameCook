import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCaptions, srt, within } from '../src/captions.ts'
import { SECOND as s } from '../src/time.ts'
test('normalize rolling VTT lines and rebase a source interval', () => {
  const raw =
    'WEBVTT\n\n02:01.000 --> 02:03.000 align:start\nHola\n\n02:03.000 --> 02:05.000\nHola\n<c>¿cómo</c> estás?'
  const cues = parseCaptions(raw, 4 * s, -121 * s)
  assert.deepEqual(
    cues.map((c) => c.text),
    ['Hola', '¿cómo estás?'],
  )
  const trimmed = within(cues, s, 3 * s)
  assert.deepEqual(
    trimmed.map((c) => [c.start, c.end]),
    [
      [0, s],
      [s, 2 * s],
    ],
  )
  assert.deepEqual(parseCaptions('\ufeff' + srt(trimmed).replaceAll('\n', '\r\n'), 2 * s), trimmed)
})
test('reject invalid or empty subtitle tracks', () => {
  for (const str of ['junk', '1\n00:02.000 --> 00:01.000\na', '1\n00:03.000 --> 00:04.000\na'])
    assert.throws(() => parseCaptions(str, 2 * s))
})

test('ignore YouTube spacer rows and fleeting roll-up duplicates', () => {
  const raw =
    'WEBVTT\n\n00:00.100 --> 00:01.000\n \nuno\n\n00:01.000 --> 00:01.010\nuno\n \n\n00:01.010 --> 00:02.000\nuno\ndos'
  assert.deepEqual(
    parseCaptions(raw, 2 * s).map((c) => c.text),
    ['uno', 'dos'],
  )
})

test('preserve inline VTT timing through rolling rows, offsets, gaps and partial cuts', () => {
  const track = parseCaptions(
    'WEBVTT\n\n00:10.000 --> 00:11.000\nFirst\n\n00:11.000 --> 00:14.000\nFirst\nno<00:12.300><c> te</c><00:12.620><c> olvides</c>',
    5 * s,
    -10 * s,
  )
  assert.deepEqual(track[1].wordStarts, [1e6, 2300000, 2620000])
  assert.deepEqual(within(track, 2100000, 2600000), [
    { text: 'no te', start: 0, end: 500000, wordStarts: [0, 200000] },
  ])
  assert.deepEqual(within(track, 2300000, 4e6)[0].wordStarts, [0, 320000])
  assert.equal(within(track, 2300000, 4e6)[0].text, 'te olvides')
  assert.equal(track[1].text, 'no te olvides')
})
test('incomplete or out-of-order word cues fall back to phrase timing', () => {
  for (const line of ['a b<00:00.800> c', 'a<00:01.500> b<00:00.300> c']) {
    const [cue] = parseCaptions('WEBVTT\n\n00:00.000 --> 00:02.000\n' + line, 2e6)
    assert.equal(cue.wordStarts, undefined)
    assert.equal(cue.text, 'a b c')
  }
})
