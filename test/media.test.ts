import { audio } from '../src/blocks.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { render, subtitles, probe, waveform } from '../src/server/media.ts'
const clip = {
  title: 'Check',
  start: 100000,
  end: 900000,
  x: 50,
  style: 'gold' as const,
  hook: 'Test',
  position: 22,
}
test('ASS output isolates user text from styling commands', () => {
  const ass = subtitles(clip, [{ start: 0, end: 2e6, text: 'hola{\\p1}\nDialogue: sample' }])
  assert.doesNotMatch(ass, /\\p1|\nDialogue: sample/)
  assert.match(ass, /0:00:02.00/)
})
test('render a real vertical mp4 from synthetic picture and sound', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-'))
  try {
    const file = join(dir, 'test.video')
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=size=320x180:duration=1',
      '-f',
      'lavfi',
      '-i',
      'sine=duration=1',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-f',
      'mp4',
      file,
    ])
    const { dir: audioDir } = await audio({ id: 'test', duration: 1e6 }, dir)
    assert.equal(
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_name',
        '-of',
        'csv=p=0',
        join(audioDir, 'block-001.mp3'),
      ])
        .toString()
        .trim(),
      'mp3',
    )
    const peaks = await waveform(file, 0, 1e6)
    assert.equal(peaks.length, 40)
    assert.equal(Math.max(...peaks), 100)
    await render(
      file,
      dir,
      { ...clip, shots: [{ at: 400000, x: 85 }] },
      [{ start: 0, end: 900000, text: 'First line' }],
      () => {},
    )
    const out = await probe(join(dir, 'clip.mp4'))
    assert.equal(out.height, 1920)
    assert.equal(out.audio, 'aac')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
