import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { trackTime, musicGain, mixFor, speechWindows } from '../src/music.ts'
import { importMusic, listMusic, trackFile, writeBed, activity } from '../src/server/music.ts'
import { render, probe } from '../src/server/media.ts'
import { musicMix } from '../src/server/store.ts'

test('speech windows merge short gaps and smoothly duck a trimmed repeating track', () => {
  const w = speechWindows(
    [
      { start: 2e6, end: 3e6 },
      { start: 3.2e6, end: 3.8e6 },
    ],
    1e6,
    5e6,
  )
  assert.deepEqual(w, [{ start: 1e6, end: 2.8e6 }])
  const m = {
    ...mixFor({ name: 'Test', id: 'b'.repeat(64), duration: 4e6, mood: 'calm' }),
    start: 1e6,
    duck: 12,
    gain: 0,
  }
  assert.equal(trackTime(m, 3.5e6), 1.5e6)
  assert.equal(musicGain(m, w, 0, 5e6), 0)
  assert.equal(musicGain(m, w, 600000, 5e6), 1)
  assert.equal(musicGain(m, w, 2100000, 5e6), 10 ** (-12 / 20))
  assert.ok(musicGain(m, w, 4.9e6, 5e6) < 0.12)
  assert.equal(musicGain(m, w, 3e6, 5e6), 0)
  const gainCurve = [
    { at: 500000, db: -20 },
    { at: 1500000, db: 0 },
  ]
  assert.equal(musicGain({ ...m, gainCurve }, [], 1e6, 5e6), 10 ** (-10 / 20))
  for (const patch of [
    { gainCurve: [gainCurve[0], gainCurve[0]] },
    { gainCurve: gainCurve.slice().reverse() },
    { gainCurve: [{ at: 1, db: 8 }] },
    { gainCurve: [] },
    { end: m.start },
    { gain: 10 },
    { track: '../bad' },
    { fadeIn: -1 },
    { duck: 40 },
  ])
    assert.equal(musicMix.safeParse({ ...m, ...patch }).success, false)
})
test('private tracks deduplicate, mix around dialogue, survive a hook accent and detect changed bytes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-music-'))
  try {
    const file = join(dir, 'tone.wav'),
      source = join(dir, 'source.mp4')
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=310:d=1', file])
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=size=160x90:duration=2:r=10',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=cl=stereo:r=48000:d=2',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      source,
    ])
    const item = await importMusic(dir, file, 'Piano', 'calm')
    assert.deepEqual(await importMusic(dir, file, 'Copy', 'neutral'), item)
    assert.deepEqual(await listMusic(dir), [item])
    assert.equal(item.duration, 1e6)
    assert.deepEqual(await activity(source, 0, 2e6), [])
    const music = { ...mixFor(item), gain: -6, duck: 12, fadeIn: 50000, fadeOut: 50000 }
    Object.assign(music, {
      gainCurve: [
        { at: 0, db: 0 },
        { at: 450000, db: 0 },
        { at: 500000, db: -12 },
        { at: 600000, db: -12 },
        { at: 650000, db: 0 },
      ],
    })
    await render(
      source,
      dir,
      {
        title: 'Test',
        start: 0,
        end: 2e6,
        hook: 'A',
        x: 50,
        style: 'off',
        position: 20,
        hookSound: 'tap',
        music,
      },
      [{ text: 'phrase', start: 500000, end: 1200000 }],
      () => {},
      dir,
    )
    const mp4 = join(dir, 'clip.mp4')
    assert.equal((await probe(mp4)).channels, 2)
    const wave = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      mp4,
      '-ar',
      '8000',
      '-ac',
      '1',
      '-f',
      's16le',
      '-',
    ])
    const rms = (ms: number) => {
      let sum = 0
      for (let i = ms * 16; i < ms * 16 + 1600; i += 2) sum += wave.readInt16LE(i) ** 2
      return Math.sqrt(sum / 800)
    }
    assert.ok(rms(700) > 1 && rms(200) > rms(700) * 3 && rms(1750) > rms(700) * 3)
    assert.ok(rms(500) < rms(700) * 0.4)
    await writeFile(trackFile(dir, item.id), 'tampered')
    await assert.rejects(writeBed(dir, dir, music, 2e6, []), /CHANGED_TRACK/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
