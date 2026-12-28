import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { audioClipGainAt, clipAudioClips } from '../src/audio.ts'
import type { Edit } from '../src/model.ts'
import { audioFile, importAudio, listAudio, writeAudioTrack } from '../src/server/audio.ts'
import { probe, render } from '../src/server/media.ts'

test('clipAudioClips projects output and source anchors across speed and reorder and skips muted items', () => {
  const asset = 'a'.repeat(64)
  const clip: Edit = {
    title: 'Audio clips',
    start: 0,
    end: 6_000_000,
    segments: [
      { start: 3_000_000, end: 6_000_000, speed: 1.5 }, // out 0..2s
      { start: 0, end: 2_000_000, speed: 1 }, // out 2..4s
    ],
    x: 50,
    style: 'off',
    position: 22,
    hook: '',
    audioClips: [
      { id: 'muted_one', asset, at: 100_000, offset: 0, duration: 500_000, muted: true },
      {
        id: 'src_sting',
        asset,
        at: 4_500_000,
        anchor: 'source',
        offset: 0,
        duration: 400_000,
        gain: -3,
      },
      {
        id: 'out_tail',
        asset,
        at: 3_700_000,
        anchor: 'output',
        offset: 0,
        duration: 800_000,
        gain: -6,
        fadeIn: 100_000,
        fadeOut: 100_000,
      },
    ],
  }
  const placed = clipAudioClips(clip)
  assert.deepEqual(
    placed.map((c) => c.id),
    ['src_sting', 'out_tail'],
  )
  // Source 4.5s inside 3..6s @ 1.5x lands at output 1.0s
  assert.equal(placed[0].outStart, 1_000_000)
  assert.equal(placed[0].outEnd, 1_400_000)
  // Output cue at 3.7s clamped to clip duration 4.0s
  assert.equal(placed[1].outStart, 3_700_000)
  assert.equal(placed[1].outEnd, 4_000_000)

  const automated = {
    ...placed[0],
    gainCurve: [
      { at: 50000, db: 0 },
      { at: 250000, db: -20 },
    ],
  }
  assert.equal(audioClipGainAt(automated, 0, 400000), 10 ** (-3 / 20))
  assert.equal(audioClipGainAt(automated, 150000, 400000), 10 ** (-13 / 20))
  assert.equal(audioClipGainAt(automated, 300000, 400000), 10 ** (-23 / 20))

  // Fade envelope ramps cleanly
  assert.equal(audioClipGainAt(placed[1], 0, 300_000), 0)
  assert.ok(audioClipGainAt(placed[1], 150_000, 300_000) > 0.45)
  assert.equal(audioClipGainAt(placed[1], 300_000, 300_000), 0)
})

function rmsWindow(file: string, startSec: number, durSec: number): number {
  const pcm = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-ss',
      String(startSec),
      '-t',
      String(durSec),
      '-i',
      file,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-f',
      'f32le',
      'pipe:1',
    ],
    { encoding: 'buffer' },
  )
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 4))
  if (!samples.length) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
  return Math.sqrt(sum / samples.length)
}

test('importAudio deduplicates, detects tampering and mixes timed custom audio into exported MP4', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-audioclips-'))
  try {
    const home = join(dir, 'home')
    const wavIn = join(dir, 'sting.wav')
    const src = join(dir, 'silent.mp4')
    const outDir = join(dir, 'out')

    // 400ms custom 880Hz stereo sting
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'sine=f=880:r=48000:d=0.4',
      '-ac',
      '2',
      wavIn,
    ])
    // 3s silent video
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x222630:s=540x960:r=30:d=3',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      src,
    ])

    const a1 = await importAudio(home, wavIn, 'Camera Sting')
    const a2 = await importAudio(home, wavIn, 'Duplicate Name')
    assert.equal(a1.id, a2.id)
    assert.ok(a1.duration >= 380_000 && a1.duration <= 420_000)
    const listed = await listAudio(home)
    assert.equal(listed.length, 1)
    assert.equal(listed[0].name, 'Camera Sting')

    const clip: Edit = {
      title: 'Custom SFX test',
      start: 0,
      end: 3_000_000,
      x: 50,
      style: 'off',
      position: 22,
      hook: '',
      audioClips: [
        {
          id: 'muted_sting',
          asset: a1.id,
          at: 100_000,
          offset: 0,
          duration: 350_000,
          gain: 0,
          muted: true,
        },
        {
          id: 'hit_mid',
          asset: a1.id,
          at: 1_200_000,
          offset: 0,
          duration: 380_000,
          gain: -3,
          fadeIn: 20_000,
          fadeOut: 20_000,
        },
      ],
    }

    await render(src, outDir, clip, [], () => {}, home)
    const mp4 = join(outDir, 'clip.mp4')
    const info = await probe(mp4)
    assert.equal(info.audio, 'aac')
    assert.equal(info.channels, 2)
    assert.ok(Math.abs(info.duration - 3_000_000) <= 160_000)

    const earlyRms = rmsWindow(mp4, 0.15, 0.35)
    const activeRms = rmsWindow(mp4, 1.28, 0.22)
    const lateRms = rmsWindow(mp4, 2.0, 0.4)
    assert.ok(earlyRms < 0.005, `expected silent muted window, got rms=${earlyRms}`)
    assert.ok(
      activeRms > 0.04 && activeRms < 0.09,
      `expected -3 dB custom clip (rms≈0.0625) at 1.28s, got rms=${activeRms}`,
    )
    assert.ok(lateRms < 0.005, `expected silence after clip, got rms=${lateRms}`)

    // Tampered WAV must be rejected before mixing
    writeFileSync(audioFile(home, a1.id), Buffer.from('tampered'))
    await assert.rejects(
      writeAudioTrack(home, outDir, clipAudioClips(clip), 3_000_000),
      /CHANGED_AUDIO/,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
