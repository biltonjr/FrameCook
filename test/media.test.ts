import { registerOverlay, loadOverlay, overlayPath } from '../src/server/overlay.ts'
import { writeFile } from 'node:fs/promises'
import { highlights } from '../src/captions.ts'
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
    const png = join(dir, 'badge.png')
    await assert.rejects(registerOverlay(file, dir), /EXPECTED_RGBA/)
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=red@0.3:s=1080x1920,format=rgba',
      '-frames:v',
      '1',
      '-threads',
      '1',
      png,
    ])
    const { overlay } = await registerOverlay(png, dir)
    assert.deepEqual(await registerOverlay(png, dir), { overlay })
    await render(
      file,
      dir,
      {
        ...clip,
        zoom: 110,
        overlay,
        captionBand: true,
        holdAt: 700000,
        style: 'karaoke',
        shots: [{ at: 400000, x: 85, smooth: true }],
      },
      [{ start: 0, end: 900000, text: 'First line' }],
      () => {},
      dir,
    )
    await writeFile(overlayPath(dir, overlay), 'modified')
    await assert.rejects(loadOverlay(dir, overlay), /CHANGED_OVERLAY/)
    const out = await probe(join(dir, 'clip.mp4'))
    assert.equal(out.height, 1920)
    assert.equal(out.audio, 'aac')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('highlight spans use balanced groups and escape subtitle input', () => {
  const cue = { start: 100000, end: 2100000, text: 'Uno dos tres cuatro cinco {\\i1}' }
  const spans = highlights(cue)
  assert.equal(spans[0].start, cue.start)
  assert.equal(spans.at(-1)?.end, cue.end)
  assert.equal(spans[3].active, 0)
  assert.equal(spans[2].end, spans[3].start)
  const ass = subtitles({ ...clip, style: 'karaoke' }, [cue])
  assert.equal(ass.match(/Dialogue: 0/g)?.length, 6)
  assert.ok(ass.includes('{\\1c&H64D6FF&}Uno{\\r} dos tres'))
  assert.doesNotMatch(ass, /\\i1/)
})

test('one and two word windows never show a future token across a pause', () => {
  const c = {
    text: 'first second third fourth',
    start: 0,
    end: 3000000,
    wordStarts: [0, 1200000, 1810000, 2400000],
  }
  for (const size of [1, 2] as const) {
    const spans = highlights(c, size)
    assert.equal(spans[0].end, 1200000)
    assert.deepEqual(
      spans.map((s) => s.words[s.active]),
      c.text.split(' '),
    )
    assert.deepEqual(spans[0].words, ['first'])
    assert.deepEqual(spans[2].words, size === 1 ? ['third'] : ['second', 'third'])
    const lines = subtitles({ ...clip, style: 'karaoke', wordWindow: size }, [c])
      .split('\n')
      .filter((l) => l.startsWith('Dialogue: 0'))
    assert.equal(lines.length, 4)
    assert.ok(lines[0].includes('0:00:01.20'))
    assert.ok(!lines[0].includes('second'))
    assert.equal(lines[2].includes('second'), size === 2)
    assert.ok(!lines[2].includes('fourth'))
  }
})
