import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Edit } from '../src/model.ts'
import { edit } from '../src/server/store.ts'
import { render } from '../src/server/media.ts'
import { zoomAt, zoomSpans, zoomExpression, suggestBeat } from '../src/zoom.ts'

const clip: Edit = {
  title: 'Example',
  hook: '',
  position: 18,
  style: 'off',
  x: 50,
  start: 2e6,
  end: 10e6,
  zoomBeats: [{ at: 3e6, amount: 8, duration: 3e6 }],
}
test('editorial zoom eases in and out and respects crop changes, trims and final holds', () => {
  assert.equal(zoomAt(clip, 3e6), 100)
  assert.equal(zoomAt(clip, 3210000), 104)
  assert.equal(zoomAt(clip, 5e6), 108)
  assert.equal(zoomAt(clip, 6e6), 100)
  assert.equal(zoomAt({ ...clip, zoom: 127 }, 5e6), 130)
  assert.equal(zoomExpression({ ...clip, start: 4e6 }), undefined)
  assert.equal(zoomSpans({ ...clip, holdAt: 5800000, end: 6e6 })[0].end, 5800000)
  assert.equal(
    zoomSpans({
      ...clip,
      shots: [
        { at: 3500000, x: 20, smooth: true },
        { at: 4e6, x: 10 },
      ],
    })[0].end,
    4e6,
  )
  assert.equal(zoomSpans({ ...clip, shots: [{ at: 3200000, x: 0 }] }).length, 0)
  const second = { at: 4500000, duration: 2e6, amount: 6 }
  assert.equal(zoomSpans({ ...clip, zoomBeats: [...clip.zoomBeats!, second] })[0].end, second.at)
  for (const field of [{ duration: 499999 }, { amount: 16 }, { at: -1 }]) {
    assert.equal(edit.safeParse({ ...clip, zoomBeats: [{ ...second, ...field }] }).success, false)
  }
  assert.equal(edit.safeParse({ ...clip, zoomBeats: [second, second] }).success, false)
})
test('suggestions prefer a contrast, ignore fillers and avoid existing beats', () => {
  const cues = [
    { start: 2e6, end: 2.7e6, text: '¿vale?' },
    { start: 3e6, end: 4500000, text: '¿Qué funciona?' },
    { start: 6e6, end: 7e6, text: 'Pero hay otra opción.' },
  ]
  assert.equal(suggestBeat({ ...clip, zoomBeats: [] }, cues)?.at, 6e6)
  assert.equal(suggestBeat({ ...clip, zoomBeats: [] }, cues.slice(0, 1)), undefined)
  assert.equal(suggestBeat(clip, cues), undefined)
})
test('a decoded export grows the subject then restores the original width', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-beats-'))
  try {
    const source = join(dir, 'bars.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=s=320x240:r=12:d=2,drawbox=x=138:y=0:w=44:h=ih:c=white:t=fill',
      '-c:v',
      'libx264',
      source,
    ])
    await render(
      source,
      dir,
      {
        ...clip,
        captionBand: true,
        start: 0,
        end: 2e6,
        zoomBeats: [{ at: 250000, duration: 1400000, amount: 12 }],
      },
      [],
      () => {},
    )
    const pixels = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      join(dir, 'clip.mp4'),
      '-vf',
      'crop=1080:2:0:600,format=gray',
      '-f',
      'rawvideo',
      '-',
    ])
    const width = (n: number) =>
      pixels.subarray(n * 2160, n * 2160 + 1080).filter((b) => b > 127).length
    assert.equal(pixels.length, 24 * 2160)
    assert.ok(width(12) > width(0) * 1.09)
    assert.ok(width(12) < width(0) * 1.15)
    assert.equal(width(0), width(23))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
