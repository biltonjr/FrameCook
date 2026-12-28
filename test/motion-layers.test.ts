import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { clipLayers, hasMotionLayers, layerSchema } from '../src/layers.ts'
import type { Edit } from '../src/model.ts'
import { probe, render } from '../src/server/media.ts'
import {
  importMotionAsset,
  listMotionAssets,
  motionAssetFile,
  motionPreviewFile,
  verifiedMotionAsset,
} from '../src/server/motion-assets.ts'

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

test('importMotionAsset preserves alpha channel, builds webm preview and composites motion layers with true transparency', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-motion-layer-'))
  try {
    const home = join(dir, 'home')
    const alphaIn = join(dir, 'half-alpha.mov')
    const src = join(dir, 'green-bg.mp4')
    const outDir = join(dir, 'out')

    // 2s 400x400 RGBA video: left half opaque red, right half 100% transparent
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x000000@0.0:s=400x400:r=30:d=2,format=rgba',
      '-f',
      'lavfi',
      '-i',
      'color=c=0xe82424@1.0:s=200x400:r=30:d=2,format=rgba',
      '-filter_complex',
      '[0:v][1:v]overlay=x=0:y=0:format=auto,format=argb[v]',
      '-map',
      '[v]',
      '-c:v',
      'qtrle',
      '-pix_fmt',
      'argb',
      alphaIn,
    ])

    // 3s solid bright green vertical source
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

    const a1 = await importMotionAsset(home, alphaIn, 'Custom Red Banner')
    const a2 = await importMotionAsset(home, alphaIn, 'Duplicate')
    assert.equal(a1.id, a2.id)
    assert.equal(a1.hasAlpha, true)
    assert.equal(a1.width, 400)
    assert.equal(a1.height, 400)
    assert.ok(a1.duration >= 1_900_000 && a1.duration <= 2_100_000)
    assert.equal(existsSync(motionAssetFile(home, a1.id)), true)
    assert.equal(existsSync(motionPreviewFile(home, a1.id)), true)
    const listed = await listMotionAssets(home)
    assert.equal(listed.length, 1)

    const layer = layerSchema.parse({
      id: 'hero_fx',
      kind: 'motion',
      asset: a1.id,
      anchor: 'output',
      start: 500_000,
      end: 2_000_000,
      x: 50,
      y: 50,
      width: 60,
      height: 34,
      order: 68,
      path: [
        { at: 500000, x: 18, y: 50 },
        { at: 1200000, x: 50, y: 50 },
        { at: 1900000, x: 82, y: 50 },
      ],
    })

    const clip: Edit = {
      title: 'Motion layer test',
      start: 0,
      end: 3_000_000,
      x: 50,
      style: 'off',
      position: 22,
      hook: '',
      layers: [
        layer,
        {
          ...layer,
          id: 'hidden_fx',
          visible: false,
          x: 50,
          y: 15,
        },
      ],
    }
    assert.equal(hasMotionLayers(clip), true)
    assert.equal(clipLayers(clip).length, 1)

    await render(src, outDir, clip, [], () => {}, home)
    const mp4 = join(outDir, 'clip.mp4')
    const info = await probe(mp4)
    assert.equal(info.width, 1080)
    assert.equal(info.height, 1920)

    // The same point leaves the moving red half as the layer crosses the frame.
    const [earlyR, earlyG] = samplePixel(mp4, 0.6, 120, 960)
    const [lateR, lateG] = samplePixel(mp4, 1.8, 120, 960)
    assert.ok(earlyR > earlyG + 80 && lateG > lateR + 60)
    const [movingR, movingG] = samplePixel(mp4, 1.8, 650, 960)
    assert.ok(movingR > movingG + 80)

    // At t=1.2s inside the motion box (centered at 540, 960; width ~648 -> left half ~380, right half ~700):
    // Left half of motion asset is opaque RED
    const [rL, gL, bL] = samplePixel(mp4, 1.2, 420, 960)
    assert.ok(rL > gL + 80 && rL > bL + 80, `expected opaque red on left, got ${rL},${gL},${bL}`)

    // Right half of motion asset is TRANSPARENT -> bright GREEN background shines through!
    const [rR, gR, bR] = samplePixel(mp4, 1.2, 660, 960)
    assert.ok(
      gR > rR + 60 && gR > bR + 60,
      `expected transparent green on right, got ${rR},${gR},${bR}`,
    )

    // After end (t=2.5s), left point returns to bright GREEN background
    const [rAfter, gAfter] = samplePixel(mp4, 2.5, 420, 960)
    assert.ok(gAfter > rAfter + 60, `expected green after layer ends, got r=${rAfter} g=${gAfter}`)

    // Tampered motion asset fails SHA-256 verification before render
    writeFileSync(motionAssetFile(home, a1.id), Buffer.from('corrupt'))
    await assert.rejects(verifiedMotionAsset(home, clipLayers(clip)[0]), /CHANGED_MOTION_ASSET/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('import retains motion past twelve seconds', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-long-motion-'))
  try {
    const path = join(dir, 'long.mov')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=64x64:r=30:d=13,format=argb',
      '-c:v',
      'qtrle',
      path,
    ])
    const asset = await importMotionAsset(dir, path, 'Long')
    assert.equal(asset.duration, 13_000_000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
