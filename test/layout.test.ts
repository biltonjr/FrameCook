import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { analyze } from '../src/analysis.ts'
import { checks } from '../src/campaign.ts'
import { fitHeight, safeAreaWarnings, safeZone } from '../src/layout.ts'
import { review } from '../src/review.ts'
import { probe, render } from '../src/server/media.ts'
import { registerOverlay } from '../src/server/overlay.ts'
import { layoutAt, panYAt, splitRatioAt, splitXAt, type Edit, type Project } from '../src/model.ts'
import { edit } from '../src/server/store.ts'
import { renderSpans } from '../src/segments.ts'

const clip: Edit = {
  title: 'Layout test',
  start: 0,
  end: 2e6,
  x: 50,
  style: 'white',
  position: 15,
  hook: 'Watch closely',
  hookTop: 5,
}

test('safe-area warnings, independent brand overlays and layout recommendations work together', () => {
  assert.equal(safeZone('tiktok').bottom, 24)
  assert.deepEqual(safeAreaWarnings(clip, 'tiktok'), ['SAFE_BOTTOM_CAPTIONS', 'SAFE_TOP_TITLE'])
  assert.deepEqual(safeAreaWarnings({ ...clip, position: 28, hookTop: 18 }, 'tiktok'), [])
  assert.deepEqual(
    safeAreaWarnings(
      {
        ...clip,
        end: 10e6,
        position: 28,
        hookTop: 18,
        hookDuration: 3e6,
        callouts: [
          {
            at: 1e6,
            duration: 2e6,
            text: '¡COMBUSTIÓN AL INSTANTE!',
            style: 'alert',
            position: 'top',
          },
        ],
      },
      'tiktok',
    ),
    ['SAFE_CALLOUT_RIGHT', 'SAFE_CALLOUT_OVERLAP'],
  )
  assert.deepEqual(
    safeAreaWarnings(
      {
        ...clip,
        end: 10e6,
        position: 28,
        hookTop: 18,
        hookDuration: 3e6,
        callouts: [
          {
            at: 4e6,
            duration: 2e6,
            text: '¡LLAMA AL INSTANTE!',
            style: 'alert',
            position: 'top',
          },
        ],
      },
      'tiktok',
    ),
    [],
  )
  assert.equal(fitHeight(1280, 720, 1920), 608)

  // Two-person group shot recommends split-screen with left/right speaker centers.
  const twoPeople = analyze(
    {
      step: 200000,
      cuts: [],
      pauses: [],
      samples: Array.from({ length: 10 }, () => [
        [0.2, 0.14, 0.2, 0.25],
        [0.8, 0.14, 0.2, 0.25],
      ]),
    },
    clip,
    1280,
    720,
  )
  assert.equal(twoPeople.recommendedLayout, 'split')
  assert.ok(twoPeople.split && twoPeople.split.x < 25 && twoPeople.split.splitX > 75)
  assert.ok(twoPeople.reviewChecks.includes('faces'))
  assert.ok(twoPeople.reviewChecks.includes('embedded_text'))

  // Wide action with no faces recommends centered landscape with blurred background.
  const wideAction = analyze(
    {
      step: 200000,
      cuts: [],
      pauses: [],
      samples: Array.from({ length: 10 }, () => []),
    },
    clip,
    1280,
    720,
  )
  assert.equal(wideAction.recommendedLayout, 'fit')
  assert.ok(wideAction.reviewChecks.includes('wide_action'))

  // Independent fixed title overlay + brandOverlay satisfy title and logo separately.
  const titleHash = 'a'.repeat(64)
  const brandHash = 'b'.repeat(64)
  const p: Project = {
    id: 'layout-p',
    version: 1,
    name: 'Layout',
    duration: 2e6,
    width: 1280,
    height: 720,
    cues: [{ start: 0, end: 2e6, text: 'Spoken' }],
    campaign: {
      name: 'Dual',
      briefDate: '2026-01-01',
      minSeconds: 1,
      maxSeconds: 5,
      requireTitle: true,
      requireCaptions: true,
      requireLogo: true,
      logo: brandHash,
      audio: 'optional',
      mood: 'neutral',
      notes: '',
    },
    clips: [
      {
        ...clip,
        hook: '',
        overlay: titleHash,
        overlayDeclaration: { overlay: titleHash, role: 'title' },
        brandOverlay: brandHash,
        layout: 'split',
        splitX: 85,
        safePlatform: 'shorts',
      },
    ],
  }
  assert.deepEqual(checks(p, 0), [])
  const rep = review(p, 0)
  assert.equal(rep.layout, 'split')
  assert.equal(rep.splitX, 85)
  assert.equal(rep.brandOverlay, brandHash)
  assert.deepEqual(rep.safeAreaWarnings, ['SAFE_BOTTOM_CAPTIONS'])
})

function pixelAt(file: string, x: number, y: number, time = '0.3') {
  const buf = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-ss',
    time,
    '-i',
    file,
    '-frames:v',
    '1',
    '-vf',
    `crop=20:20:${x}:${y},scale=1:1`,
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    'pipe:1',
  ])
  return [buf[0], buf[1], buf[2]] as const
}

test('render split-screen for two-person shots and blur-fit for wide full-width action', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-layout-'))
  try {
    // 1. Two-person source: left half RED (speaker 1), right half BLUE (speaker 2).
    const twoSource = join(dir, 'two.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=640x720:r=25:d=1',
      '-f',
      'lavfi',
      '-i',
      'color=blue:s=640x720:r=25:d=1',
      '-filter_complex',
      '[0:v][1:v]hstack=inputs=2[v]',
      '-map',
      '[v]',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      twoSource,
    ])
    const splitOut = join(dir, 'split')
    await render(
      twoSource,
      splitOut,
      { ...clip, end: 1e6, hook: '', style: 'off', layout: 'split', x: 10, splitX: 90 },
      [],
      () => {},
      dir,
    )
    const splitMp4 = join(splitOut, 'clip.mp4')
    const splitInfo = await probe(splitMp4)
    assert.equal(splitInfo.width, 1080)
    assert.equal(splitInfo.height, 1920)
    const topHalf = pixelAt(splitMp4, 530, 460)
    const botHalf = pixelAt(splitMp4, 530, 1420)
    assert.ok(topHalf[0] > 180 && topHalf[2] < 80, 'expected left speaker (red) in top half')
    assert.ok(botHalf[2] > 180 && botHalf[0] < 80, 'expected right speaker (blue) in bottom half')

    // 2. Wide action source: left RED, center GREEN, right BLUE (full horizontal width preserved).
    const wideSource = join(dir, 'wide.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=426x720:r=25:d=1',
      '-f',
      'lavfi',
      '-i',
      'color=green:s=428x720:r=25:d=1',
      '-f',
      'lavfi',
      '-i',
      'color=blue:s=426x720:r=25:d=1',
      '-filter_complex',
      '[0:v][1:v][2:v]hstack=inputs=3[v]',
      '-map',
      '[v]',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      wideSource,
    ])
    const brandPng = join(dir, 'brand.png')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=white@0.2:s=1080x1920,format=rgba',
      '-frames:v',
      '1',
      brandPng,
    ])
    const { overlay: brandOverlay } = await registerOverlay(brandPng, dir)
    const fitOut = join(dir, 'fit')
    await render(
      wideSource,
      fitOut,
      { ...clip, end: 1e6, hook: '', style: 'off', layout: 'fit', brandOverlay },
      [],
      () => {},
      dir,
    )
    const fitMp4 = join(fitOut, 'clip.mp4')
    const fitInfo = await probe(fitMp4)
    assert.equal(fitInfo.width, 1080)
    assert.equal(fitInfo.height, 1920)
    // Center row (y=950): left RED, middle GREEN, right BLUE — full width kept intact!
    const leftEdge = pixelAt(fitMp4, 80, 950)
    const middle = pixelAt(fitMp4, 530, 950)
    const rightEdge = pixelAt(fitMp4, 980, 950)
    assert.ok(leftEdge[0] > 160 && leftEdge[2] < 100, 'expected left wide action preserved')
    assert.ok(middle[1] > 100 && middle[0] < 100, 'expected center wide action preserved')
    assert.ok(rightEdge[2] > 160 && rightEdge[0] < 100, 'expected right wide action preserved')

    // 3. Per-shot dynamic layout switch: 0..1s split-screen (red top / blue bottom) -> 1..2s fill on blue speaker.
    const twoLong = join(dir, 'two-long.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=640x720:r=25:d=2',
      '-f',
      'lavfi',
      '-i',
      'color=blue:s=640x720:r=25:d=2',
      '-filter_complex',
      '[0:v][1:v]hstack=inputs=2[v]',
      '-map',
      '[v]',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      twoLong,
    ])
    const dynamicClip: Edit = {
      ...clip,
      start: 0,
      end: 2e6,
      hook: '',
      style: 'off',
      layout: 'split',
      x: 10,
      splitX: 90,
      shots: [{ at: 1e6, x: 90, layout: 'fill' }],
    }
    assert.equal(layoutAt(dynamicClip, 500000), 'split')
    assert.equal(splitXAt(dynamicClip, 500000), 90)
    assert.equal(layoutAt(dynamicClip, 1500000), 'fill')
    assert.equal(renderSpans(dynamicClip).length, 2)
    const dynOut = join(dir, 'dynamic')
    await render(twoLong, dynOut, dynamicClip, [], () => {}, dir)
    const dynMp4 = join(dynOut, 'clip.mp4')
    const pixelAtTime = (sec: number, x: number, y: number) => {
      const buf = execFileSync('ffmpeg', [
        '-v',
        'error',
        '-ss',
        String(sec),
        '-i',
        dynMp4,
        '-frames:v',
        '1',
        '-vf',
        `crop=20:20:${x}:${y},scale=1:1`,
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        'pipe:1',
      ])
      return [buf[0], buf[1], buf[2]] as const
    }
    const splitTop = pixelAtTime(0.5, 530, 460)
    const splitBot = pixelAtTime(0.5, 530, 1420)
    assert.ok(splitTop[0] > 180 && splitTop[2] < 80, 'expected split top red at 0.5s')
    assert.ok(splitBot[2] > 180 && splitBot[0] < 80, 'expected split bottom blue at 0.5s')
    const fillTop = pixelAtTime(1.5, 530, 460)
    const fillBot = pixelAtTime(1.5, 530, 1420)
    assert.ok(fillTop[2] > 180 && fillTop[0] < 80, 'expected fill top blue at 1.5s')
    assert.ok(fillBot[2] > 180 && fillBot[0] < 80, 'expected fill bottom blue at 1.5s')

    // 4. Asymmetric Gaming split (32/68) with corner camRect + vertical pan y.
    const gameSource = join(dir, 'gaming.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=blue:s=1280x720:r=25:d=1',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=320x280:r=25:d=1,drawbox=x=0:y=0:w=16:h=ih:c=white:t=fill',
      '-filter_complex',
      '[0:v][1:v]overlay=0:440[v]',
      '-map',
      '[v]',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      gameSource,
    ])
    const gameClip: Edit = {
      ...clip,
      start: 0,
      end: 1e6,
      hook: '',
      style: 'off',
      layout: 'split',
      x: 50,
      y: 25,
      splitX: 50,
      splitRatio: 32,
      zoomBeats: [{ at: 0, duration: 800000, amount: 15, mode: 'snap' }],
      camRect: { x: 0, y: 0.62, w: 0.25, h: 0.38 },
    }
    assert.equal(edit.safeParse(gameClip).success, true)
    assert.equal(
      edit.safeParse({ ...gameClip, camRect: { x: 0.8, y: 0.2, w: 0.3, h: 0.3 } }).success,
      false,
    )
    assert.equal(splitRatioAt(gameClip, 0), 32)
    assert.equal(panYAt(gameClip, 0), 25)
    const gameOut = join(dir, 'gaming')
    await render(gameSource, gameOut, gameClip, [], () => {}, dir)
    const gameMp4 = join(gameOut, 'clip.mp4')
    assert.ok(pixelAt(gameMp4, 8, 300, '0')[1] > 175, 'white edge before zoom')
    assert.ok(pixelAt(gameMp4, 8, 300)[1] < 75, 'zoom crops the facecam edge')
    assert.ok(pixelAt(gameMp4, 8, 300, '0.9')[1] > 175, 'white edge restored')
    const camBand = pixelAt(gameMp4, 530, 300) // inside top 32% (0..614px)
    const playBand = pixelAt(gameMp4, 530, 760) // inside bottom 68% (614..1920px)
    assert.ok(
      camBand[0] > 180 && camBand[2] < 80,
      `expected red facecam in top 32%, got ${camBand}`,
    )
    assert.ok(
      playBand[2] > 180 && playBand[0] < 80,
      `expected blue gameplay at y=760, got ${playBand}`,
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
