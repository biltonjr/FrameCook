import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { Edit } from '../src/model.ts'
import { motionReady, renderCustomMotion } from '../src/server/graphics.ts'
import { render } from '../src/server/media.ts'
import { importMotionAsset } from '../src/server/motion-assets.ts'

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

test('renderCustomMotion compiles a standalone Remotion JSX component to transparent RGBA and composites onto footage', async (t) => {
  if (!motionReady()) {
    t.skip('Optional local Remotion renderer is not installed')
    return
  }
  const dir = mkdtempSync(join(tmpdir(), 'fc-custom-remotion-'))
  try {
    const home = join(dir, 'home')
    const entry = join(dir, 'HeroBadge.jsx')
    const src = join(dir, 'bg.mp4')
    const outDir = join(dir, 'out')

    // Standalone creative Remotion component: left side transparent, center-right bright cyan animated card.
    writeFileSync(
      entry,
      `import React from 'react'
import { useCurrentFrame, useVideoConfig, spring, interpolate } from 'remotion'

export default function HeroBadge({ label = 'LIVE' }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const pop = spring({ frame, fps, config: { damping: 18, stiffness: 220 } })
  const scale = interpolate(pop, [0, 1], [0.8, 1])
  return (
    <div style={{ width: '100%', height: '100%', background: 'transparent', position: 'relative' }}>
      <div
        style={{
          position: 'absolute',
          right: 20,
          top: 60,
          width: 240,
          height: 200,
          borderRadius: 20,
          background: '#18d8f0',
          color: '#10141a',
          fontFamily: '"Manrope Variable", sans-serif',
          fontWeight: 800,
          fontSize: 42,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: 'scale(' + scale + ')',
        }}
      >
        {label}
      </div>
    </div>
  )
}
`,
      'utf8',
    )

    // Render 1.0s (30 frames) transparent 600x320 custom Remotion graphic
    const custom = await renderCustomMotion(entry, {
      width: 600,
      height: 320,
      durationUs: 1_000_000,
      props: { label: '99%' },
    })
    try {
      assert.equal(custom.width, 600)
      assert.equal(custom.height, 320)
      assert.equal(custom.frames, 30)

      const asset = await importMotionAsset(home, custom.movPath, 'Hero Badge')
      assert.equal(asset.hasAlpha, true)
      assert.equal(asset.width, 600)
      assert.equal(asset.height, 320)

      // 2s solid bright green vertical video
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-nostdin',
        '-f',
        'lavfi',
        '-i',
        'color=c=0x28c850:s=540x960:r=30:d=2',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        src,
      ])

      const clip: Edit = {
        title: 'Custom Remotion test',
        start: 0,
        end: 2_000_000,
        x: 50,
        style: 'off',
        position: 22,
        hook: '',
        layers: [
          {
            id: 'remotion_badge',
            kind: 'motion',
            asset: asset.id,
            start: 200_000,
            end: 1_200_000,
            x: 50,
            y: 50,
            width: 80,
            height: 24,
            order: 70,
          },
        ],
      }

      await render(src, outDir, clip, [], () => {}, home)
      const mp4 = join(outDir, 'clip.mp4')

      // At t=0.7s, left side of the 864x460 box (around x=220, y=960) is transparent -> GREEN shines through!
      const [rLeft, gLeft, bLeft] = samplePixel(mp4, 0.7, 220, 960)
      assert.ok(
        gLeft > rLeft + 60 && gLeft > bLeft + 60,
        `expected green through transparent left, got ${rLeft},${gLeft},${bLeft}`,
      )

      // Right side of the box (around x=800, y=960) is the bright cyan Remotion card -> high B and G, low R!
      const [rRight, gRight, bRight] = samplePixel(mp4, 0.7, 800, 960)
      assert.ok(
        bRight > 160 && gRight > 160 && rRight < 90,
        `expected bright cyan Remotion card on right, got ${rRight},${gRight},${bRight}`,
      )
    } finally {
      await custom.cleanup()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
