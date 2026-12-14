import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { clipAudioClips } from '../src/audio.ts'
import { counterValueAt } from '../src/layers.ts'
import type { Edit, Project } from '../src/model.ts'
import { review } from '../src/review.ts'
import { clipCues, outputToSource, renderSpans } from '../src/segments.ts'
import { importAudio } from '../src/server/audio.ts'
import { probe, render } from '../src/server/media.ts'
import { Store } from '../src/server/store.ts'
import { LayerPreview } from '../src/web/layer-preview.tsx'
import { pictureFrame } from '../src/web/picture.tsx'
import { needsComposition } from '../src/web/preview.ts'
import { CaptionPreview } from '../src/web/subtitles.tsx'

function samplePixel(
  file: string,
  atSec: number,
  px: number,
  py: number,
): [number, number, number] {
  const raw = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-ss',
      String(atSec),
      '-i',
      file,
      '-frames:v',
      '1',
      '-vf',
      `format=rgb24,crop=1:1:${px}:${py}`,
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ],
    { encoding: 'buffer' },
  )
  return [raw[0], raw[1], raw[2]]
}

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

test('live preview components agree with output timeline across reorder, speed, tracking and layers', () => {
  const asset = 'b'.repeat(64)
  const clip: Edit = {
    title: 'Parity clip',
    start: 0,
    end: 6_000_000,
    segments: [
      { start: 3_000_000, end: 6_000_000, speed: 1.5 }, // out 0..2s
      { start: 0, end: 2_000_000, speed: 0.5 }, // out 2..6s
    ],
    x: 0,
    shots: [
      { at: 3_000_000, x: 0 },
      { at: 5_500_000, x: 100, smooth: true },
    ],
    style: 'karaoke',
    position: 22,
    hook: '',
    layers: [
      {
        id: 'spot',
        kind: 'mask',
        start: 0,
        end: 2_000_000,
        x: 50,
        y: 50,
        mode: 'spotlight',
        width: 30,
        height: 20,
        order: 20,
      },
      {
        id: 'ptr',
        kind: 'pointer',
        anchor: 'source',
        start: 3_000_000,
        end: 6_000_000,
        x: 20,
        y: 45,
        order: 60,
        direction: 'down',
        label: 'Track',
        path: [
          { at: 3_000_000, x: 20, y: 45 },
          { at: 6_000_000, x: 80, y: 45 },
        ],
      },
      {
        id: 'cnt',
        kind: 'counter',
        start: 0,
        end: 2_000_000,
        x: 50,
        y: 18,
        order: 70,
        from: 0,
        to: 100,
        suffix: '%',
        easing: 'linear',
        holdTail: 0,
      },
      {
        id: 'hidden',
        kind: 'explanation',
        start: 0,
        end: 2_000_000,
        x: 50,
        y: 60,
        title: 'Invisible',
        visible: false,
      },
    ],
    audioClips: [
      {
        id: 'cue_sting',
        asset,
        anchor: 'source',
        at: 1_000_000,
        offset: 0,
        duration: 300_000,
        gain: -3,
      },
    ],
  }

  assert.equal(needsComposition(clip), true)
  const cues = [
    { start: 500_000, end: 1_500_000, text: 'slow second', wordStarts: [500_000, 1_000_000] },
    { start: 3_600_000, end: 5_100_000, text: 'fast first', wordStarts: [3_600_000, 4_350_000] },
  ]
  const outCues = clipCues(clip, cues)
  const spans = renderSpans(clip)

  // At output 1.0s (source 4.5s): camera pan is 60% between 3.0s (0%) and 5.5s (100%), counter is 50%, karaoke highlights "first"
  const srcAt1s = outputToSource(clip, 1_000_000)!.source
  assert.equal(srcAt1s, 4_500_000)
  const pf = pictureFrame({ width: 1280, height: 720 }, clip, spans, srcAt1s)
  assert.equal(pf.style.objectPosition, '60% center')

  const underSvg = renderToStaticMarkup(
    createElement(LayerPreview, { clip, outAt: 1_000_000, pass: 'under' }),
  )
  const overSvg = renderToStaticMarkup(
    createElement(LayerPreview, { clip, outAt: 1_000_000, pass: 'over' }),
  )
  assert.match(underSvg, /z-index:1/)
  assert.match(overSvg, /z-index:3/)
  assert.match(overSvg, /Track/)
  assert.match(overSvg, /50%/)
  assert.doesNotMatch(overSvg, /Invisible/)
  assert.equal(
    counterValueAt(
      {
        outStart: 0,
        outEnd: 2_000_000,
        from: 0,
        to: 100,
        suffix: '%',
        easing: 'linear',
        holdTail: 0,
      },
      1_000_000,
    ),
    '50%',
  )

  const capAt1s = renderToStaticMarkup(
    createElement(CaptionPreview, { clip, cues: outCues, outAt: 1_000_000 }),
  )
  assert.match(capAt1s, /class="gold">.*first/)

  const capAt4_2s = renderToStaticMarkup(
    createElement(CaptionPreview, { clip, cues: outCues, outAt: 4_200_000 }),
  )
  assert.match(capAt4_2s, /class="gold">.*second/)

  // Source-anchored custom audio at source 1.0s (segment 1 @ 0.5x) lands at output 4.0s
  const placedAudio = clipAudioClips(clip)
  assert.equal(placedAudio.length, 1)
  assert.equal(placedAudio[0].outStart, 4_000_000)

  // Editorial review exposes speed, layer events and custom audio event
  const project: Project = {
    id: '11111111-1111-4111-8111-111111111111',
    version: 1,
    name: 'Parity',
    duration: 6_000_000,
    width: 1280,
    height: 720,
    cues,
    clips: [clip],
  }
  const rep = review(project, 0)
  assert.equal(rep.plan.segments[0].speed, 1.5)
  assert.equal(rep.plan.segments[1].speed, 0.5)
  assert.ok(rep.plan.events.some((e) => e.kind === 'layer' && e.effect === 'pointer:ptr'))
  assert.ok(rep.plan.events.some((e) => e.kind === 'sound' && e.effect === 'audio:cue_sting'))
})

test('preview and full export agree on camera tracking, subtitles, layers and custom audio across reorder and speed change, preserving legacy projects', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-comp-'))
  try {
    const home = join(dir, 'home')
    const src = join(dir, 'split-colors.mp4')
    const wavIn = join(dir, 'sting.wav')
    const previewDir = join(dir, 'preview')
    const exportDir = join(dir, 'export')

    // 1280x720 synthetic source:
    // 0..3s: left=RED, right=GREEN (silent base audio so custom audio sting is unmistakable)
    // 3..6s: left=BLUE, right=ORANGE (silent base audio)
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'color=c=0xd82828:s=640x720:r=30:d=3',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x28b838:s=640x720:r=30:d=3',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x2050e6:s=640x720:r=30:d=3',
      '-f',
      'lavfi',
      '-i',
      'color=c=0xf08820:s=640x720:r=30:d=3',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo:d=6',
      '-filter_complex',
      '[0:v][1:v]hstack=inputs=2[a];[2:v][3:v]hstack=inputs=2[b];[a][b]concat=n=2:v=1:a=0[v]',
      '-map',
      '[v]',
      '-map',
      '4:a',
      '-shortest',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      src,
    ])

    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'sine=f=1000:r=48000:d=0.45',
      '-ac',
      '2',
      wavIn,
    ])
    const soundAsset = await importAudio(home, wavIn, 'Marker Ping')

    const clip: Edit = {
      title: 'Full composition parity',
      start: 0,
      end: 6_000_000,
      segments: [
        { start: 3_000_000, end: 6_000_000, speed: 1.5 }, // out 0..2s: BLUE -> ORANGE tracking
        { start: 0, end: 2_000_000, speed: 0.5 }, // out 2..6s: GREEN right half
      ],
      x: 100,
      shots: [
        { at: 0, x: 100 },
        { at: 3_000_000, x: 0 },
        { at: 5_900_000, x: 100, smooth: true },
      ],
      style: 'karaoke',
      position: 20,
      hook: '',
      layers: [
        {
          id: 'top_mask',
          kind: 'mask',
          start: 0,
          end: 2_000_000,
          x: 50,
          y: 12,
          width: 40,
          height: 8,
          mode: 'obscure',
          color: '#181a22',
          opacity: 1,
          order: 60,
          motion: 'none',
        },
        {
          id: 'exp_card',
          kind: 'explanation',
          start: 500_000,
          end: 1_900_000,
          x: 50,
          y: 76,
          title: 'Smooth track',
          body: 'Speed and reorder stay locked.',
          color: '#73d9ce',
          order: 65,
          motion: 'none',
        },
        {
          id: 'cnt_bar',
          kind: 'counter',
          start: 0,
          end: 2_000_000,
          x: 50,
          y: 30,
          from: 0,
          to: 100,
          suffix: '%',
          order: 70,
          motion: 'none',
        },
      ],
      audioClips: [
        {
          id: 'ping_slow',
          asset: soundAsset.id,
          anchor: 'source',
          at: 1_000_000, // maps to output 4.0s under 0.5x
          offset: 0,
          duration: 420_000,
          gain: 0,
        },
      ],
    }

    const cues = [
      { start: 500_000, end: 1_500_000, text: 'slow green', wordStarts: [500_000, 1_000_000] },
      { start: 3_600_000, end: 5_100_000, text: 'fast track', wordStarts: [3_600_000, 4_350_000] },
    ]

    const ctrl = new AbortController()
    await render(src, previewDir, clip, cues, () => {}, home, undefined, undefined, {
      signal: ctrl.signal,
    })
    await render(src, exportDir, clip, cues, () => {}, home)

    const previewMp4 = join(previewDir, 'clip.mp4')
    const exportMp4 = join(exportDir, 'clip.mp4')
    const pInfo = await probe(previewMp4)
    const eInfo = await probe(exportMp4)

    assert.equal(pInfo.width, 540)
    assert.equal(pInfo.height, 960)
    assert.equal(eInfo.width, 1080)
    assert.equal(eInfo.height, 1920)
    assert.ok(
      Math.abs(pInfo.duration - eInfo.duration) <= 100_000,
      `preview ${pInfo.duration} vs export ${eInfo.duration}`,
    )
    assert.ok(Math.abs(eInfo.duration - 6_000_000) <= 180_000)

    // Subtitle files match byte-for-byte between preview and full export
    assert.equal(
      readFileSync(join(previewDir, 'clip.srt'), 'utf8'),
      readFileSync(join(exportDir, 'clip.srt'), 'utf8'),
    )
    assert.equal(
      readFileSync(join(previewDir, 'clip.ass'), 'utf8'),
      readFileSync(join(exportDir, 'clip.ass'), 'utf8'),
    )

    // Camera tracking + speed agreement across preview (540x960) and export (1080x1920):
    // Sample mid-frame center (50%, 50%) -> (270, 480) in preview and (540, 960) in export
    for (const [label, file, w, h] of [
      ['preview', previewMp4, 540, 960],
      ['export', exportMp4, 1080, 1920],
    ] as const) {
      const cx = Math.round(w * 0.5)
      const cy = Math.round(h * 0.5)
      // Out 0.25s: start of smooth pan -> BLUE left side
      const [r0, , b0] = samplePixel(file, 0.25, cx, cy)
      assert.ok(b0 > r0 + 50, `${label} @0.25s expected blue, got r=${r0} b=${b0}`)
      // Out 1.75s: end of smooth pan @ 1.5x -> ORANGE right side
      const [r1, , b1] = samplePixel(file, 1.75, cx, cy)
      assert.ok(r1 > b1 + 60, `${label} @1.75s expected orange, got r=${r1} b=${b1}`)
      // Out 4.0s: segment 1 @ 0.5x at x=100 -> GREEN right side
      const [r2, g2, b2] = samplePixel(file, 4.0, cx, cy)
      assert.ok(
        g2 > r2 + 40 && g2 > b2 + 40,
        `${label} @4.0s expected green, got ${r2},${g2},${b2}`,
      )
      // Top mask at (50%, 12%) during 1.0s is dark in both preview and export
      const [rm, gm, bm] = samplePixel(file, 1.0, cx, Math.round(h * 0.12))
      assert.ok(
        rm < 70 && gm < 70 && bm < 70,
        `${label} top mask dark check failed: ${rm},${gm},${bm}`,
      )
    }

    // Custom audio anchored to source 1.0s lands at output 4.0s in BOTH preview and export
    const pQuiet = rmsWindow(previewMp4, 1.0, 0.3)
    const pPing = rmsWindow(previewMp4, 4.08, 0.25)
    const eQuiet = rmsWindow(exportMp4, 1.0, 0.3)
    const ePing = rmsWindow(exportMp4, 4.08, 0.25)
    assert.ok(pQuiet < 0.005 && eQuiet < 0.005, `expected quiet @1.0s: ${pQuiet} / ${eQuiet}`)
    assert.ok(pPing > 0.06 && ePing > 0.06, `expected ping @4.08s: ${pPing} / ${ePing}`)
    assert.ok(
      Math.abs(pPing - ePing) / Math.max(pPing, ePing) < 0.15,
      `preview vs export audio level diverged: ${pPing} vs ${ePing}`,
    )

    // Existing legacy project without speed, layers or audioClips loads and validates untouched
    const store = new Store(join(dir, 'legacy.db'))
    const legacy: Project = {
      id: '22222222-2222-4222-8222-222222222222',
      version: 1,
      name: 'Legacy project',
      duration: 6_000_000,
      width: 1280,
      height: 720,
      cues: [{ start: 0, end: 1_000_000, text: 'unchanged' }],
      clips: [
        {
          title: 'Old clip',
          start: 0,
          end: 2_000_000,
          x: 50,
          style: 'gold',
          position: 22,
          hook: 'Legacy hook',
        },
      ],
    }
    store.create(legacy)
    const readBack = store.read(legacy.id)
    assert.deepEqual(readBack, legacy)
    assert.equal(review(readBack, 0).duration, 2_000_000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
