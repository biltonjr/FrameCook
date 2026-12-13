import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureProxy, proxyStatus } from '../src/server/proxy.ts'
import { render } from '../src/server/media.ts'
import { Store } from '../src/server/store.ts'
import type { Edit, Job } from '../src/model.ts'

test('edit proxy reduces resolution and disk size while preserving duration sync', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-proxy-'))
  try {
    const source = join(dir, 'big.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=1280x720:rate=30:duration=2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=2',
      '-c:v',
      'libx264',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      source,
    ])
    assert.equal((await proxyStatus(dir, 'p1')).ready, false)
    const created = await ensureProxy(dir, 'p1', source)
    assert.equal(created.ready, true)
    assert.equal(created.cached, false)
    assert.equal(created.height, 480)
    assert.ok(created.bytes < created.originalBytes)
    assert.ok(created.syncDeltaMs <= 120)
    const reused = await ensureProxy(dir, 'p1', source)
    assert.equal(reused.cached, true)
    assert.equal(reused.elapsedMs, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('per-segment cache reuses unchanged segments and measures export telemetry and sync', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-segcache-'))
  try {
    const source = join(dir, 'src.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=320x180:rate=30:duration=4',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=4',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      source,
    ])
    const clip: Edit = {
      title: 'Cached',
      start: 0,
      end: 4e6,
      segments: [
        { start: 2e6, end: 3e6 },
        { start: 0, end: 1e6 },
        { start: 3e6, end: 4e6 },
      ],
      x: 50,
      style: 'white',
      position: 20,
      hook: 'Hook A',
    }
    let cold: Job['metrics']
    await render(
      source,
      join(dir, 'out1'),
      clip,
      [],
      () => {},
      dir,
      () => {},
      (m) => {
        cold = m
      },
    )
    assert.ok(cold)
    assert.equal(cold.cachedSegments, 0)
    assert.equal(cold.totalSegments, 3)
    assert.ok(cold.diskBytes > 1000)
    assert.ok(cold.elapsedMs >= 0)
    assert.ok((cold.peakRssKiB ?? 0) > 0)
    assert.ok((cold.syncDeltaMs ?? 0) <= 120)

    // Changing only the opening hook reuses all 3 cached segments!
    let warm: Job['metrics']
    await render(
      source,
      join(dir, 'out2'),
      { ...clip, hook: 'Hook B' },
      [],
      () => {},
      dir,
      () => {},
      (m) => {
        warm = m
      },
    )
    assert.ok(warm)
    assert.equal(warm.cachedSegments, 3)
    assert.equal(warm.totalSegments, 3)
    assert.ok((warm.syncDeltaMs ?? 0) <= 120)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('batch jobs resume cleanly after interruptions and failures without duplicating done work', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-resume-'))
  const dbPath = join(dir, 'projects.sqlite')
  try {
    const s1 = new Store(dbPath)
    s1.create({
      id: 'res-p',
      version: 1,
      name: 'Batch',
      duration: 6e6,
      width: 320,
      height: 180,
      cues: [],
      clips: [
        { title: 'A', start: 0, end: 2e6, x: 50, style: 'off', position: 20, hook: '' },
        { title: 'B', start: 2e6, end: 4e6, x: 50, style: 'off', position: 20, hook: '' },
        { title: 'C', start: 4e6, end: 6e6, x: 50, style: 'off', position: 20, hook: '' },
      ],
    })
    const j0 = s1.record({ ...s1.enqueue('res-p', 1, 0), status: 'done', progress: 100 })
    const j1 = s1.record({ ...s1.enqueue('res-p', 1, 1), status: 'running', progress: 45 })
    const j2 = s1.record({
      ...s1.enqueue('res-p', 1, 2),
      status: 'failed',
      progress: 10,
      error: 'RENDER_FAILED',
    })
    s1.db.close()

    // Reopening Store after interruption resets running -> waiting automatically.
    const s2 = new Store(dbPath)
    const afterRestart = Object.fromEntries(s2.jobs().map((j) => [j.id, j]))
    assert.equal(afterRestart[j0.id].status, 'done')
    assert.equal(afterRestart[j1.id].status, 'waiting')
    assert.equal(afterRestart[j1.id].progress, 0)
    assert.equal(afterRestart[j2.id].status, 'failed')

    // Resume requeues only the failed job without touching done or waiting jobs.
    const resumed = s2.resumeFailed('res-p')
    assert.deepEqual(
      resumed.map((j) => j.id),
      [j2.id],
    )
    assert.equal(s2.jobs().find((j) => j.id === j2.id)?.status, 'waiting')
    assert.equal(s2.jobs().find((j) => j.id === j2.id)?.error, undefined)
    s2.db.close()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
