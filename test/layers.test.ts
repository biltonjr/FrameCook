import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { editorialPlan } from '../src/editorial.ts'
import {
  clipLayers,
  captionLayer,
  maxLayers,
  counterSteps,
  counterValueAt,
  layerPositionAt,
  layerAssEvents,
  layerFrame,
  layerSchema,
  type Layer,
} from '../src/layers.ts'
import type { Edit } from '../src/model.ts'
import { probe, render, subtitles } from '../src/server/media.ts'

test('clipLayers respects ordering, visibility, source anchor speed/reorder projection, paths and counters', () => {
  const layers: Layer[] = [
    {
      id: 'hidden',
      kind: 'explanation',
      start: 0,
      end: 1_000_000,
      x: 50,
      y: 30,
      visible: false,
      title: 'Should hide',
    },
    {
      id: 'top_counter',
      kind: 'counter',
      anchor: 'output',
      start: 0,
      end: 2_000_000,
      x: 50,
      y: 25,
      order: 80,
      from: 0,
      to: 1000,
      prefix: '$',
      suffix: 'K',
      easing: 'linear',
      holdTail: 0.25,
    },
    {
      id: 'tracked_ptr',
      kind: 'pointer',
      anchor: 'source',
      start: 3_000_000,
      end: 6_000_000,
      x: 30,
      y: 40,
      order: 60,
      direction: 'down',
      label: 'Target',
      path: [
        { at: 3_000_000, x: 20, y: 40 },
        { at: 6_000_000, x: 80, y: 60 },
      ],
    },
    {
      id: 'spot',
      kind: 'mask',
      anchor: 'output',
      start: 0,
      end: 2_000_000,
      x: 50,
      y: 50,
      order: 20,
      mode: 'spotlight',
      width: 35,
      height: 20,
    },
  ]
  for (const l of layers) layerSchema.parse(l)

  const clip: Edit = {
    title: 'Layered clip',
    start: 0,
    end: 6_000_000,
    segments: [
      { start: 3_000_000, end: 6_000_000, speed: 1.5 }, // output 0..2s
      { start: 0, end: 2_000_000, speed: 1 }, // output 2..4s
    ],
    x: 50,
    style: 'gold',
    position: 22,
    hook: '',
    layers,
  }

  const placed = clipLayers(clip)
  assert.deepEqual(
    placed.map((l) => l.id),
    ['spot', 'tracked_ptr', 'top_counter'],
  )

  // Source-anchored pointer at 3..6s @ 1.5x projects to 0..2s output with scaled path
  const ptr = placed[1]
  assert.equal(ptr.outStart, 0)
  assert.equal(ptr.outEnd, 2_000_000)
  const midPos = layerPositionAt(ptr, 1_000_000)
  assert.ok(Math.abs(midPos.x - 50 * 10.8) < 1, `expected x≈540, got ${midPos.x}`)
  assert.ok(Math.abs(midPos.y - 50 * 19.2) < 1, `expected y≈960, got ${midPos.y}`)

  // Counter evaluates exact linear ramp with 25% hold tail
  const counter = placed[2]
  assert.equal(counterValueAt(counter, 0), '$0K')
  assert.equal(counterValueAt(counter, 750_000), '$500K')
  assert.equal(counterValueAt(counter, 1_500_000), '$1,000K')
  assert.equal(counterValueAt(counter, 1_950_000), '$1,000K')
  const steps = counterSteps(counter)
  assert.ok(steps.length > 5 && steps.at(-1)?.text === '$1,000K')

  // Editorial plan tracks layers and skips spotlight masks from text collision noise
  const plan = editorialPlan(clip, [], [], [])
  const layerEvents = plan.events.filter((e) => e.kind === 'layer')
  assert.equal(layerEvents.length, 3)

  // Legacy clips without visible layers keep identical legacy ASS layer numbers (Dialogue: 0)
  const legacy: Edit = { ...clip, layers: [{ ...layers[0], visible: false }] }
  const legacyAss = subtitles(legacy, [{ start: 0, end: 1_000_000, text: 'hello' }])
  assert.match(legacyAss, /Dialogue: 0,0:00:00\.00,0:00:01\.00,Caption/)
  assert.doesNotMatch(legacyAss, /Style: LayerFx/)
})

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

test('render composites spotlight mask, z-ordered overlays, hidden layers, pointer, explanation and counter', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-layers-'))
  try {
    const src = join(dir, 'src.mp4')
    const home = join(dir, 'home')
    const outDir = join(dir, 'out')
    // 3s solid bright green video
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x28c850:s=540x960:r=30:d=3',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      src,
    ])

    const clip: Edit = {
      title: 'Composition test',
      start: 0,
      end: 3_000_000,
      x: 50,
      style: 'off',
      position: 22,
      hook: '',
      layers: [
        {
          id: 'spot',
          kind: 'mask',
          start: 0,
          end: 3_000_000,
          x: 50,
          y: 50,
          width: 30,
          height: 16,
          mode: 'spotlight',
          opacity: 0.8,
          order: 20,
          motion: 'none',
          color: '#ffd364',
        },
        {
          id: 'under_red',
          kind: 'mask',
          start: 0,
          end: 3_000_000,
          x: 50,
          y: 20,
          width: 24,
          height: 10,
          mode: 'obscure',
          color: '#e62222',
          opacity: 1,
          order: 55,
          motion: 'none',
        },
        {
          id: 'over_blue',
          kind: 'mask',
          start: 0,
          end: 3_000_000,
          x: 50,
          y: 20,
          width: 24,
          height: 10,
          mode: 'obscure',
          color: '#2045f0',
          opacity: 1,
          order: 65,
          motion: 'none',
        },
        {
          id: 'hidden_yellow',
          kind: 'mask',
          start: 0,
          end: 3_000_000,
          x: 50,
          y: 20,
          width: 24,
          height: 10,
          mode: 'obscure',
          color: '#ffee00',
          opacity: 1,
          order: 90,
          visible: false,
          motion: 'none',
        },
        {
          id: 'ptr',
          kind: 'pointer',
          start: 500_000,
          end: 2_500_000,
          x: 50,
          y: 50,
          direction: 'left',
          label: 'Focus',
          color: '#ffd364',
          order: 70,
          motion: 'none',
        },
        {
          id: 'explain',
          kind: 'explanation',
          start: 500_000,
          end: 2_500_000,
          x: 50,
          y: 78,
          tag: 'STEP 1',
          title: 'Key insight',
          body: 'Positioned cleanly in lower third.',
          color: '#73d9ce',
          order: 75,
          motion: 'none',
        },
        {
          id: 'count',
          path: [
            { at: 0, x: 22, y: 12 },
            { at: 1_500_000, x: 75, y: 12 },
          ],
          kind: 'counter',
          start: 0,
          end: 2_000_000,
          x: 22,
          y: 12,
          from: 0,
          to: 100,
          suffix: '%',
          label: 'SCORE',
          color: '#ffd364',
          order: 80,
          motion: 'none',
        },
      ],
    }

    await render(src, outDir, clip, [], () => {}, home)
    const mp4 = join(outDir, 'clip.mp4')
    const info = await probe(mp4)
    assert.equal(info.width, 1080)
    assert.equal(info.height, 1920)
    assert.ok(Math.abs(info.duration - 3_000_000) <= 160_000)

    // Spotlight: top-right corner dimmed vs center spotlight hole bright green
    const [, cornerG] = samplePixel(mp4, 1.5, 1020, 40)
    const [, centerG] = samplePixel(mp4, 1.5, 480, 960)
    assert.ok(cornerG < 80, `expected dimmed corner g<80, got ${cornerG}`)
    assert.ok(centerG > 160, `expected bright spotlight center g>160, got ${centerG}`)

    // Ordering + visibility: over_blue (order 65) beats under_red (order 55), hidden_yellow ignored
    const [rStack, gStack, bStack] = samplePixel(mp4, 1.5, 540, Math.round(0.2 * 1920))
    assert.ok(
      bStack > rStack + 80 && bStack > gStack + 80,
      `expected blue top layer at (540, 384), got rgb(${rStack},${gStack},${bStack})`,
    )

    // Explanation card dark plate renders at (540, 78%)
    const [rExp, gExp, bExp] = samplePixel(mp4, 1.5, 540, Math.round(0.78 * 1920))
    assert.ok(
      gExp < 90 && rExp < 90 && bExp < 90,
      `expected dark explanation plate, got rgb(${rExp},${gExp},${bExp})`,
    )

    // The counter's accent bar follows its path in the encoded video.
    const [rMoved, gMoved] = samplePixel(mp4, 1.5, 810, 135)
    assert.ok(rMoved > 160 && gMoved > 100, 'tracked bar ' + [rMoved, gMoved])
    // ASS contains stepped counter values reaching 100%
    const ass = readFileSync(join(outDir, 'clip.ass'), 'utf8')
    assert.match(ass, /0%/)
    assert.match(ass, /100%/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('trims interpolate paths and each entrance paints distinct geometry in SVG and ASS', () => {
  const clip = { start: 2e6, end: 8e6, segments: [{ start: 2e6, end: 8e6, speed: 2 }] }
  const layer: Layer = {
    id: 'c',
    anchor: 'source',
    kind: 'counter',
    start: 0,
    end: 10e6,
    x: 50,
    y: 50,
    to: 100,
    path: [
      { at: 0, x: 20, y: 50 },
      { at: 10e6, x: 80, y: 50 },
    ],
  }
  const [counter] = clipLayers({ ...clip, layers: [layer] })
  assert.deepEqual(counter.outPath, [
    { at: 0, x: 32, y: 50 },
    { at: 3e6, x: 68, y: 50 },
  ])
  const painted = new Set<string>(),
    encoded = new Set<string>()
  for (const motion of ['pop', 'fade', 'slide'] as const) {
    const [card] = clipLayers({
      ...clip,
      layers: [{ ...layer, motion, kind: 'explanation', title: 'Check' }],
    })
    const [plate] = layerFrame(card, 0, '#ffd364')
    assert.ok(plate.kind === 'shape' && plate.opacity > 0 && plate.opacity < 1)
    const points = plate.points.flat().join(' ')
    painted.add(points)
    const event = layerAssEvents(card, {})[0]
    assert.equal(event.split('m ').at(-1)?.split('{')[0].replace(' l ', ' '), points)
    encoded.add(event)
  }
  assert.equal(painted.size, 3)
  assert.equal(encoded.size, 3)
})

test('last layer below captions cannot overlap reserved ASS orders', () => {
  const layers: Layer[] = Array.from({ length: maxLayers }, (_, i) => ({
    kind: 'mask',
    id: String(i),
    order: 49,
    start: 0,
    end: 1e6,
    x: 50,
    y: 50,
    motion: 'none',
  }))
  const last = clipLayers({ start: 0, end: 1e6, layers }).at(-1)!
  const order = (l: typeof last) => Number(layerAssEvents(l, {})[0].split(',')[0].split(' ')[1])
  assert.ok(order(last) < captionLayer)
  assert.ok(order({ ...last, resolvedOrder: 50, index: 0 }) > captionLayer + 3)
})
