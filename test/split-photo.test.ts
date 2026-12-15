import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hookTop } from '../src/hooks.ts'
import { layouts } from '../src/layout.ts'
import { review } from '../src/review.ts'
import { probe, render, subtitles } from '../src/server/media.ts'
import { importPanel } from '../src/server/panels.ts'
import { edit } from '../src/server/store.ts'
import type { Edit, Project } from '../src/model.ts'

const base: Edit = {
  title: 'Split photo',
  start: 0,
  end: 1e6,
  x: 50,
  style: 'off',
  position: 59,
  hook: '',
}

function pixelAt(file: string, x: number, y: number, time = '0.5') {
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

test('split-photo schema, hook placement and caption geometry share one contract', () => {
  assert.ok(layouts.includes('split-photo'))
  const panelImage = 'a'.repeat(64)
  const clip: Edit = {
    ...base,
    layout: 'split-photo',
    panelImage,
    hook: 'Question\nnext',
    hookStyle: 'split',
    hookTop: 45,
  }
  assert.equal(edit.safeParse(clip).success, true)
  assert.equal(edit.safeParse({ ...clip, panelImage: 'not-a-hash' }).success, false)
  assert.equal(edit.safeParse({ ...base, position: 60 }).success, true)
  assert.equal(edit.safeParse({ ...base, position: 61 }).success, false)
  assert.equal(edit.safeParse({ ...clip, hookTop: 50 }).success, true)
  assert.equal(edit.safeParse({ ...clip, hookTop: 51 }).success, false)
  assert.equal(hookTop({ ...base, layout: 'split-photo' }), 864)
  assert.equal(hookTop({ ...base, layout: 'split-photo', hookTop: 45 }), 864)
  assert.equal(hookTop(base), 180)
  const ass = subtitles(clip, [])
  assert.match(ass, /Style: Hook,.*,8,65,65,864,1/)
  assert.match(ass, /Style: Caption,.*,2,72,72,1133,1/)
  const project: Project = {
    id: 'split-photo-p',
    version: 1,
    name: 'Split photo',
    duration: 1e6,
    width: 640,
    height: 720,
    cues: [{ start: 0, end: 1e6, text: 'Hola' }],
    clips: [clip],
  }
  const report = review(project, 0)
  assert.equal(report.layout, 'split-photo')
  assert.equal(report.panelImage, panelImage)
  assert.ok(!report.flags.includes('MISSING_PANEL_IMAGE'))
  const missing = review({ ...project, clips: [{ ...clip, panelImage: undefined }] }, 0)
  assert.ok(missing.flags.includes('MISSING_PANEL_IMAGE'))
})

test('split-photo renders video over a verified still panel for single and multi-segment cuts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-split-photo-'))
  try {
    const source = join(dir, 'source.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=0x00cc00:s=640x720:r=25:d=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      source,
    ])
    const panelPng = join(dir, 'panel.png')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=0xffdd00:s=1080x960',
      '-frames:v',
      '1',
      panelPng,
    ])
    const panel = await importPanel(dir, panelPng, 'Yellow panel')
    const clip: Edit = { ...base, layout: 'split-photo', panelImage: panel.id }
    const singleOut = join(dir, 'single')
    await render(source, singleOut, clip, [], () => {}, dir)
    const singleMp4 = join(singleOut, 'clip.mp4')
    const info = await probe(singleMp4)
    assert.equal(info.width, 1080)
    assert.equal(info.height, 1920)
    const top = pixelAt(singleMp4, 530, 300)
    const bottom = pixelAt(singleMp4, 530, 1420)
    assert.ok(top[1] > 160 && top[0] < 80 && top[2] < 80, 'expected green video above')
    assert.ok(bottom[0] > 200 && bottom[1] > 180 && bottom[2] < 80, 'expected yellow panel below')
    const aboveSeam = pixelAt(singleMp4, 530, 930)
    const belowSeam = pixelAt(singleMp4, 530, 990)
    assert.ok(aboveSeam[1] > 160 && aboveSeam[0] < 80, 'expected video above seam')
    assert.ok(belowSeam[0] > 200 && belowSeam[2] < 80, 'expected panel below seam')

    const multiClip: Edit = {
      ...clip,
      start: 0,
      end: 1e6,
      segments: [
        { start: 0, end: 500000 },
        { start: 500000, end: 1000000 },
      ],
    }
    const multiOut = join(dir, 'multi')
    await render(source, multiOut, multiClip, [], () => {}, dir)
    const multiMp4 = join(multiOut, 'clip.mp4')
    const multiInfo = await probe(multiMp4)
    assert.equal(multiInfo.width, 1080)
    assert.equal(multiInfo.height, 1920)
    assert.ok(Math.abs(multiInfo.duration - 1e6) <= 200000)
    assert.ok(pixelAt(multiMp4, 530, 300)[1] > 160, 'multi-segment video pane keeps footage')
    assert.ok(pixelAt(multiMp4, 530, 1420)[0] > 200, 'multi-segment bottom pane keeps panel')

    await assert.rejects(
      render(source, join(dir, 'missing'), { ...clip, panelImage: undefined }, [], () => {}, dir),
      /MISSING_PANEL_IMAGE/,
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
