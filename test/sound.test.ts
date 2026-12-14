import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  accentSamples,
  joinSoundEvents,
  sfxKinds,
  hookSoundTimes,
  packAccents,
  soundAt,
} from '../src/sound.ts'
import { edit } from '../src/server/store.ts'
import type { Edit } from '../src/model.ts'
import { execFileSync, spawnSync } from 'node:child_process'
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
  // Opening-beat timing fires at 0.0s even on split or textless hooks, and 'both' hits both beats.
  assert.deepEqual(hookSoundTimes({ ...clip, hookSound: 'hit', hookSoundAt: 'open' }), [0])
  assert.deepEqual(
    hookSoundTimes({
      ...clip,
      hook: '',
      hookStyle: 'off',
      hookSound: 'whoosh',
      hookSoundAt: 'open',
    }),
    [0],
  )
  assert.deepEqual(hookSoundTimes({ ...clip, hookSound: 'hit', hookSoundAt: 'turn' }), [1540000])
  assert.deepEqual(hookSoundTimes({ ...clip, hookSound: 'hit', hookSoundAt: 'both' }), [0, 1540000])
  assert.deepEqual(
    hookSoundTimes({ ...clip, hookStyle: 'classic', hookSound: 'hit', hookSoundAt: 'both' }),
    [0],
  )
  assert.equal(mixAccents({ ...clip, hookSound: 'hit', hookSoundAt: 'both' }, []).length, 2)
  assert.equal(edit.safeParse({ ...clip, hookSoundAt: 'open' }).success, true)
  assert.equal(edit.safeParse({ ...clip, hookSoundAt: 'invalid' }).success, false)
  // Overlapping accents sum cleanly without overwriting samples.
  const packed = packAccents([
    { offset: 0, samples: new Float32Array([0.2, 0.3, 0.4]) },
    { offset: 1, samples: new Float32Array([0.1, 0.2]) },
    { offset: 100, samples: new Float32Array([0.5]) },
  ])
  assert.equal(packed.length, 2)
  assert.equal(packed[0].offset, 0)
  assert.ok(Math.abs(packed[0].samples[1] - 0.4) < 1e-6)
  assert.ok(Math.abs(packed[0].samples[2] - 0.6) < 1e-6)
  assert.equal(packed[1].offset, 100)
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

import { mixAccents, sfxKinds, soundLeadUs, synth, voiceFilter, wordSounds } from '../src/sound.ts'
import { levels } from '../src/audit.ts'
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

test('expanded viral SFX synthesize calibrated deterministic PCM and voice polish normalizes quiet speech', async () => {
  for (const extra of ['rewind', 'boom', 'glitch', 'chime'] as const)
    assert(sfxKinds.includes(extra))
  assert.equal(soundLeadUs('rewind'), 220000)
  assert.equal(soundLeadUs('glitch'), 40000)
  for (const kind of sfxKinds) {
    const first = synth(500000, kind, -20)
    const second = synth(500000, kind, -20)
    assert.deepEqual(first.samples, second.samples)
    assert(first.samples.length > 1000)
    let peak = 0
    for (const v of first.samples) {
      assert(Number.isFinite(v))
      peak = Math.max(peak, Math.abs(v))
    }
    assert(Math.abs(peak - 0.1) < 1e-4, `expected -20dB peak for ${kind}, got ${peak}`)
  }
  assert.equal(voiceFilter('off'), '')
  assert(voiceFilter('clean').includes('loudnorm'))
  assert(voiceFilter('punch').includes('equalizer'))

  const dir = await mkdtemp(join(tmpdir(), 'fc-voice-'))
  try {
    const source = join(dir, 'quiet.mp4')
    // Generate a quiet (~-31 LUFS) synthetic speech-band tone video.
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=size=320x180:duration=2:r=10',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=2:sample_rate=48000',
      '-af',
      'volume=-28dB',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      source,
    ])
    const rawDir = join(dir, 'raw')
    const punchDir = join(dir, 'punch')
    await render(
      source,
      rawDir,
      { ...clip, start: 0, end: 2e6, hook: '', voice: 'off' },
      [],
      () => {},
    )
    await render(
      source,
      punchDir,
      { ...clip, start: 0, end: 2e6, hook: '', voice: 'punch', hookSound: 'whoosh' },
      [],
      () => {},
    )
    const measure = (file: string) =>
      levels(
        spawnSync(
          'ffmpeg',
          [
            '-nostdin',
            '-hide_banner',
            '-v',
            'info',
            '-i',
            file,
            '-af',
            'ebur128=peak=true',
            '-f',
            'null',
            '-',
          ],
          { encoding: 'utf8' },
        ).stderr,
      )
    const rawLevels = measure(join(rawDir, 'clip.mp4'))
    const punchLevels = measure(join(punchDir, 'clip.mp4'))
    assert(rawLevels.integratedLUFS !== null && punchLevels.integratedLUFS !== null)
    assert(
      punchLevels.integratedLUFS > rawLevels.integratedLUFS + 8,
      `expected punch (${punchLevels.integratedLUFS}) to lift raw (${rawLevels.integratedLUFS})`,
    )
    assert(punchLevels.truePeakDBFS !== null && punchLevels.truePeakDBFS <= -0.5)
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})

test('every synthesized sound is accepted and scheduled at a join', () => {
  for (const joinSound of sfxKinds) {
    const cut = edit.parse({
      ...clip,
      segments: [
        { start: 1e6, end: 3e6, joinSound },
        { start: 6e6, end: 9e6 },
      ],
    })
    assert.equal(joinSoundEvents(cut)[0].kind, joinSound)
  }
})
