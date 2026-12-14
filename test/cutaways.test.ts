import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { trimInserts, available } from '../src/cutaways.ts'
import { importInsert, inserts } from '../src/server/cutaways.ts'
import { render } from '../src/server/media.ts'
import { reorder } from '../src/lead.ts'

test('preserve insert timing across trims and spoken openings', () => {
  const item = { asset: 'a'.repeat(64), offset: 1e6, at: 2e6, duration: 2e6 }
  assert.deepEqual(trimInserts([item], 3e6, 4e6), [
    { ...item, at: 3e6, offset: 2e6, duration: 1e6 },
  ])
  assert.equal(available([item], 1e6, 5e6), 1e6)
  assert.ok(!inserts.safeParse([item, item]).success)
  const plan = reorder(
    {
      x: 50,
      title: 'A',
      hook: '',
      position: 20,
      style: 'off',
      start: 1e6,
      end: 5e6,
      inserts: [item],
    },
    [],
    [
      { start: 3e6, end: 4e6 },
      { start: 1e6, end: 3e6 },
      { start: 4e6, end: 5e6 },
    ],
  )
  assert.deepEqual(
    plan.clip.inserts?.map((i) => [i.at, i.offset]),
    [
      [0, 2e6],
      [2e6, 1e6],
    ],
  )
})
test('a decoded insert covers only the picture and ends at its out point', async () => {
  const home = await mkdtemp(join(tmpdir(), 'fc-insert-'))
  try {
    const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', ...args])
    const png = join(home, 'red.png'),
      src = join(home, 'blue.mp4')
    ff('-f', 'lavfi', '-i', 'color=red:s=160x120', '-frames:v', '1', png)
    ff('-f', 'lavfi', '-i', 'color=blue:s=160x120:d=1.5:r=10', src)
    const { asset } = await importInsert(home, png)
    const dir = join(home, 'out')
    await render(
      src,
      dir,
      {
        title: 'A',
        start: 0,
        end: 1500000,
        x: 50,
        position: 18,
        style: 'off',
        hook: '',
        captionBand: true,
        inserts: [{ asset, at: 400000, duration: 600000, offset: 100000 }],
      },
      [],
      () => {},
      home,
    )
    const pixel = (at: string, y: number) =>
      ff(
        '-ss',
        at,
        '-i',
        join(dir, 'clip.mp4'),
        '-vf',
        'crop=10:10:400:' + y + ',scale=1:1',
        '-pix_fmt',
        'rgb24',
        '-frames:v',
        '1',
        '-f',
        'rawvideo',
        '-',
      )
    assert.ok(pixel('0.2', 500)[2] > 200)
    assert.ok(pixel('0.6', 500)[0] > 200)
    assert.ok(pixel('0.6', 1500)[0] < 60)
    assert.ok(pixel('1.2', 500)[2] > 200)

    // Floating card B-roll renders centered in upper showcase while keeping the speaker visible below.
    const cardDir = join(home, 'card')
    await render(
      src,
      cardDir,
      {
        title: 'Card',
        start: 0,
        end: 1500000,
        x: 50,
        position: 18,
        style: 'off',
        hook: '',
        inserts: [{ asset, at: 300000, duration: 800000, offset: 0, mode: 'card' }],
      },
      [],
      () => {},
      home,
    )
    const cardPixel = (at: string, x: number, y: number) =>
      ff(
        '-ss',
        at,
        '-i',
        join(cardDir, 'clip.mp4'),
        '-vf',
        `crop=10:10:${x}:${y},scale=1:1`,
        '-pix_fmt',
        'rgb24',
        '-frames:v',
        '1',
        '-f',
        'rawvideo',
        '-',
      )
    assert.ok(cardPixel('0.7', 530, 500)[0] > 200, 'expected red inside floating card')
    assert.ok(cardPixel('0.7', 530, 1300)[2] > 200, 'expected blue speaker visible below card')
    assert.ok(cardPixel('0.7', 40, 500)[2] > 200, 'expected blue background beside card')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})
