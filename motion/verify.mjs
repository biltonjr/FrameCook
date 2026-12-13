import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { defaults } from '../src/graphics.ts'
import { motionReady } from '../src/server/graphics.ts'
import { render } from '../src/server/media.ts'

test('render transparent titles, expire them on time and reuse the strip', async () => {
  assert(motionReady(), 'Run npm run motion:setup and configure local Chromium')
  const home = await mkdtemp(join(tmpdir(), 'fc-animation-'))
  const source = join(home, 'source.mp4')
  try {
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:size=360x640:d=2:r=30',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      source,
    ])
    const clip = {
      title: 'Demo',
      start: 0,
      end: 2000000,
      x: 50,
      style: 'off',
      position: 20,
      hook: '¿Qué harías?\n¡Dímelo!',
      hookStyle: 'split',
      hookDuration: 1200000,
      graphics: defaults.impact,
    }
    const states = []
    for (const pass of ['cold', 'warm']) {
      const dir = join(home, pass)
      await render(
        source,
        dir,
        clip,
        [],
        () => {},
        home,
        (state) => states.push(state),
      )
      const bright = (ss) =>
        execFileSync('ffmpeg', [
          '-v',
          'error',
          '-ss',
          ss,
          '-i',
          join(dir, 'clip.mp4'),
          '-frames:v',
          '1',
          '-vf',
          'crop=1080:520:0:0,scale=270:130,format=gray',
          '-f',
          'rawvideo',
          '-',
        ]).filter((v) => v > 100).length
      assert(bright('0.45') > 50)
      assert(bright('1.05') > 50)
      assert.equal(bright('1.30'), 0)
    }
    assert.deepEqual(states, ['animating', 'rendered', 'cached'])
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})
