import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  cueGaps,
  cueSource,
  figureUnits,
  highlights,
  nudgeWordStart,
  parseCaptions,
  srt,
  within,
} from '../src/captions.ts'
import { detectEmbeddedText } from '../src/server/media.ts'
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

test('track timing provenance, mark uncaptioned gaps, nudge word times and keep figures with units', () => {
  assert.equal(cueSource({ start: 0, end: s, text: 'Hi' }), 'estimated')
  assert.equal(cueSource({ start: 0, end: s, text: 'Hi', wordStarts: [0] }), 'vtt')
  assert.equal(
    cueSource({ start: 0, end: s, text: 'Hi', wordStarts: [0], timingSource: 'aligned' }),
    'aligned',
  )
  const nudged = nudgeWordStart({ start: 0, end: 2 * s, text: 'One two three' }, 1, 150000)!
  assert.equal(nudged.timingSource, 'manual')
  assert.equal(cueSource(nudged), 'manual')
  assert.equal(nudged.wordStarts![0], 0)
  assert.ok(nudged.wordStarts![1] > 0 && nudged.wordStarts![1] < nudged.wordStarts![2])
  // Keep figures paired with units in 4-word grouped highlights.
  const line = { start: 0, end: 3 * s, text: 'Wind reached 150 km/h and 20 %' }
  assert.deepEqual(figureUnits(line.text), ['150 km/h', '20 %'])
  const grouped = highlights(line, 4)
  assert.ok(grouped.some((g) => g.words.includes('150') && g.words.includes('km/h')))
  // Mark opening, internal and closing uncaptioned gaps without assuming dialogue is missing.
  const gaps = cueGaps(
    [
      { start: 1.5 * s, end: 2.5 * s, text: 'First' },
      { start: 4 * s, end: 5 * s, text: 'Second' },
    ],
    0,
    6.5 * s,
  )
  assert.deepEqual(
    gaps.map((g) => [g.position, g.start, g.end, g.reason]),
    [
      ['opening', 0, 1.5 * s, 'UNCAPTIONED_GAP'],
      ['internal', 2.5 * s, 4 * s, 'UNCAPTIONED_GAP'],
      ['closing', 5 * s, 6.5 * s, 'UNCAPTIONED_GAP'],
    ],
  )
})

test('detect burned-in text strips compared to clean footage', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-txt-'))
  try {
    const clean = join(dir, 'clean.mp4')
    const burned = join(dir, 'burned.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=gray:s=360x640:r=10:d=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      clean,
    ])
    // Burn crisp high-contrast subtitle-like text bars in the bottom caption band (y=75%..85%).
    const boxes = Array.from(
      { length: 12 },
      (_, i) => `drawbox=x=${30 + i * 24}:y=490:w=12:h=26:color=white:t=fill`,
    ).join(',')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=360x640:r=10:d=1',
      '-vf',
      boxes,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      burned,
    ])
    const cleanRes = await detectEmbeddedText(clean, 0, s)
    const burnedRes = await detectEmbeddedText(burned, 0, s)
    assert.equal(cleanRes.suspect, false)
    assert.equal(burnedRes.suspect, true)
    assert.equal(burnedRes.region, 'bottom')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
