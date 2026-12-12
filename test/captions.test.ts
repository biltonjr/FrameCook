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
