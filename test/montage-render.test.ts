import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { compose } from '../src/server/montage.ts'
import { Store } from '../src/server/store.ts'

test('materialize a montage, cache pictures independently and fork saved edits', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'fc-montage-'))
  const store = new Store(':memory:')
  t.after(async () => {
    store.db.close()
    await rm(root, { recursive: true, force: true })
  })
  function fixture(color: string, hz: number) {
    const id = randomUUID()
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      `color=${color}:s=180x320:r=30:d=2`,
      '-f',
      'lavfi',
      '-i',
      `sine=frequency=${hz}:duration=2`,
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-f',
      'mp4',
      join(root, id + '.video'),
    ])
    store.create({
      id,
      name: color,
      version: 1,
      width: 180,
      height: 320,
      duration: 2e6,
      clips: [{ title: color, start: 0, end: 2e6, x: 50, style: 'off', position: 22, hook: '' }],
      cues: [{ start: 0, end: 2e6, text: color }],
    })
    return { project: id, version: 1, start: 0, end: 600000 }
  }
  const red = fixture('red', 440),
    blue = fixture('blue', 880)
  const data = { name: 'A', picture: [red, blue], voice: [{ ...red, at: 300000 }] }
  const first = await compose(root, store, data)
  assert.deepEqual(first.cache, { hits: 0, total: 2 })
  const a = first.project
  assert.deepEqual(
    a.cues.map((c) => c.text),
    ['red', 'red', 'blue'],
  )
  function sample(at: string, video: boolean) {
    return execFileSync('ffmpeg', [
      '-v',
      'error',
      '-ss',
      at,
      '-i',
      join(root, a.id + '.video'),
      ...(video
        ? ['-frames:v', '1', '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo']
        : ['-t', '0.1', '-ac', '1', '-ar', '48000', '-f', 's16le']),
      '-',
    ])
  }
  assert.ok(sample('0.1', true)[0] > 220)
  assert.ok(sample('0.7', true)[2] > 220)
  function tone(at: string) {
    const buf = sample(at, false)
    let crossings = 0
    for (let i = 2; i < buf.length; i += 2)
      if (buf.readInt16LE(i) > 0 && buf.readInt16LE(i - 2) <= 0) crossings++
    return crossings * 10
  }
  assert.ok(Math.abs(tone('0.7') - 440) < 25)
  assert.ok(Math.abs(tone('1.0') - 880) < 25)
  const edited = store.change(a.id, {
    version: 1,
    clips: [
      {
        ...a.clips[0],
        hook: 'Hello',
        layers: [
          { id: 'note', kind: 'explanation', start: 0, end: 600000, title: 'Test', x: 50, y: 50 },
        ],
      },
    ],
  })
  const from = { project: a.id, version: edited.version }
  const b = await compose(root, store, {
    ...data,
    name: 'B',
    picture: [{ ...red, x: 35 }, blue],
    from,
  })
  assert.deepEqual(b.cache, { hits: 1, total: 2 })
  assert.deepEqual(b.project.clips, edited.clips)
  assert.equal(store.read(a.id, 1).clips[0].hook, '')
  const shorter = await compose(root, store, {
    ...data,
    picture: [red],
    voice: [],
    from: { ...from, retime: 'scale' },
  })
  assert.equal(shorter.project.clips[0].layers?.[0].end, 300000)
  assert.equal(shorter.project.clips[0].end, 600000)
  assert.equal(shorter.project.duration, 600000)
  assert.equal(shorter.cache.hits, 1)
  assert.equal(store.read(a.id, edited.version).clips[0].layers?.[0].end, 600000)
  await assert.rejects(
    compose(root, store, {
      ...data,
      picture: [red],
      voice: [],
      from: { ...from, retime: 'shots' },
    }),
    /VARIANT_SHOTS/,
  )
  await assert.rejects(
    compose(root, store, {
      ...data,
      picture: [{ ...red, end: 150000 }, blue],
      voice: [],
      from: { ...from, retime: 'shots' },
    }),
    /VARIANT_TIMING/,
  )
  const c = await compose(root, store, {
    ...data,
    voice: [],
    picture: [{ ...red, mute: true }, blue],
    from,
  })
  assert.deepEqual(c.cache, { hits: 2, total: 2 })
  assert.deepEqual(
    c.project.cues.map((c) => c.text),
    ['blue'],
  )
  await assert.rejects(
    compose(root, store, { ...data, from, picture: [red], voice: [] }),
    /VARIANT_DURATION/,
  )
  await assert.rejects(
    compose(root, store, { ...data, picture: [{ ...red, end: 3e6 }] }),
    /INVALID_RANGE/,
  )
})

test('pan and slow motion reach both edges and invalidate cached shots', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'fc-pan-')),
    store = new Store(':memory:'),
    id = randomUUID()
  t.after(async () => {
    store.db.close()
    await rm(root, { recursive: true, force: true })
  })
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=red:s=640x180:r=30:d=1,drawbox=x=320:w=320:h=180:c=blue:t=fill',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=1',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    '-f',
    'mp4',
    join(root, id + '.video'),
  ])
  store.create({
    id,
    name: 'Pan',
    version: 1,
    width: 640,
    height: 180,
    duration: 1e6,
    clips: [{ title: 'P', start: 0, end: 1e6, x: 50, style: 'off', position: 22, hook: '' }],
    cues: [{ start: 0, end: 1e6, text: 'one' }],
  })
  const shot = { project: id, version: 1, start: 0, end: 500000, x: 0, endX: 100, speed: 0.5 }
  const result = await compose(root, store, { name: 'test', picture: [shot] })
  assert.equal(result.project.cues[0].end, 1e6)
  const file = join(root, result.project.id + '.video')
  const frames = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    file,
    '-vf',
    'scale=1:1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-',
  ])
  assert.equal(frames.length, 90)
  assert.ok(frames[0] > 210 && frames.at(-1)! > 210)
  const pcm = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-ss',
    '0.7',
    '-i',
    file,
    '-t',
    '0.1',
    '-ac',
    '1',
    '-ar',
    '48000',
    '-f',
    's16le',
    '-',
  ])
  let cycles = 0
  for (let i = 2; i < pcm.length; i += 2)
    if (pcm.readInt16LE(i) > 0 && pcm.readInt16LE(i - 2) <= 0) cycles++
  assert.ok(Math.abs(cycles - 44) < 3)
  assert.equal(
    (await compose(root, store, { name: 'static', picture: [{ ...shot, endX: 0 }] })).cache.hits,
    0,
  )
})
