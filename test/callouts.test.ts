import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { diffVariants } from '../src/compare.ts'
import { applyLook, lookOf } from '../src/looks.ts'
import { captionSize, clipCallouts } from '../src/callouts.ts'
import type { Edit } from '../src/model.ts'
import { probe, render, subtitles } from '../src/server/media.ts'
import { edit } from '../src/server/store.ts'

const base: Edit = {
  title: 'Viral cut',
  start: 0,
  end: 4e6,
  x: 50,
  style: 'karaoke',
  position: 20,
  hook: '',
}

test('caption scale follows the theme in looks, comparison and ASS output', () => {
  const scaled = edit.parse({ ...base, captionTheme: 'highlight', captionScale: 125 })
  assert.equal(captionSize(scaled), 93)
  assert.equal(captionSize({ ...scaled, captionBand: true }), 105)
  const ass = subtitles(scaled, [])
  for (const name of ['Caption', 'CaptionBox']) {
    assert.ok(ass.includes('Style: ' + name + ',DejaVu Sans,93,'))
  }
  assert.equal(applyLook(base, lookOf(scaled)).captionScale, 125)
  assert.deepEqual(diffVariants(base, { ...base, captionScale: 140 }).changedVariables, [
    'captions',
  ])
  assert.ok(diffVariants(base, { ...base, captionScale: 100 }).identical)
  for (const captionScale of [74, 151, 82.5]) {
    assert.equal(edit.safeParse({ ...base, captionScale }).success, false)
  }
})

test('subtitles render all four caption themes and escape mid-clip callouts across segments', () => {
  const cues = [{ start: 0, end: 1.5e6, text: 'Huge stat' }]
  const pill = subtitles({ ...base, captionTheme: 'pill' }, cues)
  assert(pill.includes('Style: Caption,DejaVu Sans,66,'))
  assert(pill.includes(',3,14,0,'))

  const punch = subtitles({ ...base, captionTheme: 'punch' }, cues)
  assert(punch.includes('Style: Caption,DejaVu Sans Condensed,82,'))
  assert(punch.includes('HUGE'))

  const editorial = subtitles({ ...base, captionTheme: 'editorial' }, cues)
  assert(editorial.includes('Style: Caption,DejaVu Serif,64,'))

  const highlight = subtitles({ ...base, captionTheme: 'highlight', wordWindow: 4 }, [
    { start: 0, end: 1.5e6, text: 'Prueba primero hoy', wordStarts: [0, 500000, 1000000] },
  ])
  assert(highlight.includes('Style: CaptionBox,DejaVu Sans,74,&H001A1410,&H001A1410,&H0064D6FF'))
  assert(
    highlight.includes(
      'Dialogue: 0,0:00:00.50,0:00:01.00,Caption,,0,0,0,,Prueba {\\alpha&HFF&}primero{\\r} hoy',
    ),
  )
  assert(
    highlight.includes(
      'Dialogue: 1,0:00:00.50,0:00:01.00,CaptionBox,,0,0,0,,{\\alpha&HFF&}Prueba {\\r}primero{\\alpha&HFF&} hoy',
    ),
  )

  const modernKw = subtitles(
    {
      ...base,
      captionTheme: 'highlight',
      captionFont: 'modern',
      keywords: ['primero'],
      keywordColor: '#ff4d4d',
      wordWindow: 4,
    },
    [{ start: 0, end: 1.5e6, text: 'Prueba primero hoy', wordStarts: [0, 500000, 1000000] }],
  )
  assert(modernKw.includes('Style: Caption,Open Sans,74,'))
  assert(modernKw.includes('Style: CaptionBox,Open Sans,74,'))
  assert(modernKw.includes('{\\1c&H1A1410&\\3c&H4D4DFF&\\4c&H4D4DFF&}PRIMERO'))
  const deepRed = subtitles(
    { ...base, captionTheme: 'highlight', keywords: ['primero'], keywordColor: '#b91c1c' },
    [{ start: 0, end: 1.5e6, text: 'Prueba primero hoy', wordStarts: [0, 500000, 1000000] }],
  )
  assert(deepRed.includes('{\\1c&HFFFFFF&\\3c&H1C1CB9&\\4c&H1C1CB9&}PRIMERO'))
  assert.equal(
    edit.safeParse({ ...base, captionFont: 'modern', keywordColor: '#ff4d4d' }).success,
    true,
  )
  assert.equal(edit.safeParse({ ...base, keywordColor: 'red' }).success, false)

  // Project a callout through reordered segments and escape ASS braces safely.
  const reordered: Edit = {
    ...base,
    segments: [
      { start: 2e6, end: 3.5e6 },
      { start: 0, end: 1.5e6 },
    ],
    callouts: [
      {
        at: 500000,
        duration: 1200000,
        text: '$40M {raw}',
        subtext: 'in 48h',
        style: 'stat',
        position: 'top',
      },
    ],
  }
  const placed = clipCallouts(reordered)
  assert.equal(placed.length, 1)
  // Source 0.5s is in the 2nd segment (outStart = 1.5s) -> output 2.0s..3.0s (clamped to clip end 3.0s).
  assert.equal(placed[0].outStart, 2_000_000)
  assert.equal(placed[0].outEnd, 3_000_000)
  const ass = subtitles(reordered, [])
  assert(ass.includes('Style: CalloutStat,'))
  assert(ass.includes('Style: CalloutLower,'))
  assert(ass.includes('Dialogue: 2,0:00:02.00,0:00:03.00,CalloutStat'))
  assert(ass.includes('$40M ｛raw｝\\N{\\fs38}in 48h'))
  assert.equal(edit.safeParse(reordered).success, true)

  const lowerClip: Edit = {
    ...base,
    callouts: [
      {
        at: 300000,
        duration: 2000000,
        text: 'Rubén Holgado',
        subtext: 'Tíbet · 4.600 m',
        style: 'lower',
        position: 'bottom',
      },
    ],
  }
  assert.equal(edit.safeParse(lowerClip).success, true)
  const lowerAss = subtitles(lowerClip, [])
  assert(lowerAss.includes('Dialogue: 2,0:00:00.30,0:00:02.30,CalloutLower'))
  assert(lowerAss.includes('\\move(24,1229,64,1229,0,180)'))
  assert(lowerAss.includes('Rubén Holgado\\N{\\fs34\\1c&H64D6FF&}Tíbet · 4.600 m'))
})

test('renders retention progress bar advancing smoothly across the top edge of a real MP4', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-callout-'))
  try {
    const source = join(dir, 'dark.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=320x180:r=25:d=2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      source,
    ])
    const outDir = join(dir, 'out')
    await render(
      source,
      outDir,
      {
        ...base,
        end: 2e6,
        captionTheme: 'pill',
        progressBar: true,
        callouts: [
          {
            at: 200000,
            duration: 1500000,
            text: '$40M',
            subtext: 'in 48 hours',
            style: 'stat',
            position: 'top',
          },
        ],
      },
      [{ start: 0, end: 1800000, text: 'Forty million' }],
      () => {},
      dir,
    )
    const mp4 = join(outDir, 'clip.mp4')
    const info = await probe(mp4)
    assert.equal(info.width, 1080)
    assert.equal(info.height, 1920)
    const sample = (sec: number, x: number, y: number) => {
      const buf = execFileSync('ffmpeg', [
        '-v',
        'error',
        '-ss',
        String(sec),
        '-i',
        mp4,
        '-frames:v',
        '1',
        '-vf',
        `crop=8:6:${x}:${y},scale=1:1`,
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        'pipe:1',
      ])
      return [buf[0], buf[1], buf[2]] as const
    }
    // At t=0.2s (~10% = 108px): x=60 is lit gold, x=700 is still black.
    const earlyLeft = sample(0.2, 60, 2)
    const earlyRight = sample(0.2, 700, 2)
    assert(earlyLeft[0] > 180 && earlyLeft[1] > 150, 'expected progress bar lit on left at 0.2s')
    assert(earlyRight[0] < 30 && earlyRight[1] < 30, 'expected progress bar unlit on right at 0.2s')
    // At t=1.6s (~80% = 864px): x=700 is now lit gold!
    const lateRight = sample(1.6, 700, 2)
    assert(lateRight[0] > 180 && lateRight[1] > 150, 'expected progress bar lit at x=700 at 1.6s')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
