import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accentSamples, soundAt } from '../src/sound.ts'
import { edit } from '../src/server/store.ts'
import type { Edit } from '../src/model.ts'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { probe, render } from '../src/server/media.ts'
const clip: Edit = {
  title: 'Cut',
  start: 1e6,
  end: 9e6,
  position: 17,
  style: 'off',
  x: 20,
  hook: 'Which choice?',
  hookStyle: 'split',
}
test('a single local accent follows the visible reveal and respects the configured peak', () => {
  assert.equal(soundAt(clip), undefined)
  for (const hookSound of ['air', 'tap'] as const) {
    const opts = { ...clip, hookSound, hookLevel: -20 }
    assert.equal(soundAt(opts), 1540000)
    const a = accentSamples(opts)!
    assert.equal(a.offset, 73920)
    assert.deepEqual(a.samples, accentSamples(opts)!.samples)
    assert.ok(Math.abs(Math.max(...a.samples.map(Math.abs)) - 0.1) < 1e-5)
    assert.equal(soundAt({ ...opts, hookStyle: 'off' }), undefined)
    assert.equal(soundAt({ ...opts, hook: '' }), undefined)
    assert.equal(soundAt({ ...opts, hookStyle: 'classic' }), 40000)
  }
  assert.equal(edit.safeParse({ ...clip, hookLevel: -5 }).success, false)
})

test('mixing a tap keeps stereo and the effect lands in the second beat', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-accent-'))
  try {
    const source = join(dir, 'input.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=size=160x90:duration=1:r=10',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=cl=stereo:r=48000:d=1',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      source,
    ])
    await render(source, dir, { ...clip, start: 0, end: 1000000, hookSound: 'tap' }, [], () => {})
    const file = join(dir, 'clip.mp4')
    assert.equal((await probe(file)).channels, 2)
    const pcm = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      file,
      '-ar',
      '8000',
      '-ac',
      '1',
      '-f',
      's16le',
      '-',
    ])
    assert.equal(
      pcm.subarray(0, 7200).every((v) => v === 0),
      true,
    )
    assert.ok(pcm.subarray(8640, 9600).some((v) => v > 10))
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})

test('a short accent on a silent video pads only to the cut boundary', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-pad-'))
  try {
    const source = join(dir, 'silent.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=size=160x90:duration=3:r=10',
      '-c:v',
      'libx264',
      source,
    ])
    await render(
      source,
      dir,
      { ...clip, start: 0, end: 1500000, hookStyle: 'classic', hookSound: 'tap' },
      [],
      () => {},
    )
    const pcm = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      join(dir, 'clip.mp4'),
      '-ar',
      '8000',
      '-ac',
      '1',
      '-f',
      's16le',
      '-',
    ])
    assert.ok(pcm.subarray(0, 7000).some((v) => v > 10))
    assert.ok(Math.abs(pcm.length / 16000 - 1.5) < 0.05)
    assert.ok(pcm.subarray(-8000).every((v) => v === 0))
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})

import { mixAccents, wordSounds } from '../src/sound.ts'
test('contextual audio follows keyword zooms and leaves room around the hook', () => {
  const cut: Edit = {
    ...clip,
    style: 'karaoke',
    wordSound: 'auto',
    keywords: ['clave'],
    hookSound: 'tap',
    wordLevel: -20,
    zoomBeats: [{ at: 4.5e6, duration: 1.6e6, amount: 6 }],
  }
  const cues = [2.5e6, 5e6, 6e6, 8e6].map((start) => ({
    start,
    end: start + 300000,
    text: 'Clave.',
  }))
  assert.deepEqual(wordSounds(cut, cues), [
    { at: 3900000, tap: false },
    { at: 7000000, tap: true },
  ])
  const sounds = mixAccents(cut, cues)
  assert.deepEqual(
    sounds.map((s) => s.offset),
    [73920, 187200, 336000],
  )
  assert.ok(Math.abs(Math.max(...sounds[1].samples.map(Math.abs)) - 0.1) < 1e-5)
  assert.equal(wordSounds({ ...cut, style: 'off' }, cues).length, 0)
  assert.equal(wordSounds({ ...cut, wordSound: 'off' }, cues).length, 0)
  assert.equal(edit.safeParse({ ...cut, wordLevel: -1 }).success, false)
})
