import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { application } from '../src/server/app.ts'
test('local API rejects unrecognized hosts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fc-api-'))
  const { app, store } = application(root, 3210)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const url = 'http://127.0.0.1:' + address.port + '/api/projects'
    assert.equal((await fetch(url)).status, 403)
  } finally {
    server.close()
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('serve byte ranges and completed exports from a private dot directory', async () => {
  const { writeFile, mkdir } = await import('node:fs/promises')
  const tmp = await mkdtemp(join(tmpdir(), 'fc-api-'))
  const root = join(tmp, '.framecook')
  const { app, store } = application(root, 0)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const base = 'http://127.0.0.1:' + address.port + '/api/'
    assert.equal(
      (await fetch(base + 'projects', { headers: { Origin: 'https://example.com' } })).status,
      403,
    )
    store.create({
      id: 'p',
      version: 1,
      name: 'Test',
      duration: 1e6,
      width: 320,
      height: 180,
      cues: [],
      clips: [{ title: 'Intro', start: 0, end: 1e6, x: 50, style: 'off', position: 22, hook: '' }],
    })
    await writeFile(join(root, 'p.video'), 'source')
    const media = await fetch(base + 'projects/p/video', { headers: { Range: 'bytes=1-2' } })
    assert.equal(media.status, 206)
    assert.equal(await media.text(), 'ou')
    const job = store.enqueue('p', 1, 0)
    store.record({ ...job, status: 'done' })
    const dir = join(root, 'exports', job.id)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'clip.mp4'), 'output')
    assert.equal(await (await fetch(base + 'jobs/' + job.id + '/clip.mp4')).text(), 'output')
  } finally {
    server.close()
    store.db.close()
    await rm(tmp, { recursive: true, force: true })
  }
})
