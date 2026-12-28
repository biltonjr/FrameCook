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

test('serve byte ranges and completed exports from a private dot directory', async (t) => {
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
    const hashA = 'a'.repeat(64)
    const hashB = 'b'.repeat(64)
    const clip = store.read('p').clips[0]
    const campaign = {
      name: 'Brand',
      briefDate: '2026-01-01',
      minSeconds: 1,
      maxSeconds: 5,
      requireTitle: true,
      requireCaptions: false,
      requireLogo: false,
      audio: 'optional',
      mood: 'neutral',
      notes: '',
    }
    const invalid = await fetch(base + 'projects/p', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 1,
        campaign,
        clips: [{ ...clip, overlay: hashA, overlayDeclaration: { overlay: hashA, role: 'bad' } }],
      }),
    })
    assert.equal(invalid.status, 400)
    const ok = await fetch(base + 'projects/p', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 1,
        campaign,
        clips: [{ ...clip, overlay: hashA, overlayDeclaration: { overlay: hashA, role: 'title' } }],
      }),
    })
    assert.equal(ok.status, 200)
    const batchOk = await (await fetch(base + 'projects/p/batch')).json()
    assert.deepEqual(batchOk.rows[0].flags, [])
    const swapped = await fetch(base + 'projects/p', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 2,
        clips: [{ ...clip, overlay: hashB, overlayDeclaration: { overlay: hashA, role: 'title' } }],
      }),
    })
    assert.equal(swapped.status, 200)
    const batchStale = await (await fetch(base + 'projects/p/batch')).json()
    assert.deepEqual(batchStale.rows[0].flags, ['TITLE', 'OVERLAY_UNVERIFIED'])
    const badRules = await fetch(base + 'projects/p', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 3,
        campaign: { ...campaign, postRules: { finalMention: 'invalid' } },
      }),
    })
    assert.equal(badRules.status, 400)
    const withRules = await fetch(base + 'projects/p', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 3,
        campaign: {
          ...campaign,
          requireTitle: false,
          postRules: { titlePrefix: 'Host', allowedVerbs: ['shares'], hashtags: ['#demo'] },
        },
        clips: [
          {
            ...clip,
            post: { title: 'Wrong title', description: '', hashtags: '' },
          },
        ],
      }),
    })
    assert.equal(withRules.status, 200)
    const batchCopyBad = await (await fetch(base + 'projects/p/batch')).json()
    assert.deepEqual(batchCopyBad.rows[0].flags, [])
    assert.deepEqual(batchCopyBad.rows[0].postFlags, [
      'POST_TITLE_PREFIX',
      'POST_TITLE_VERB',
      'POST_HASHTAGS',
    ])
    assert.equal(batchCopyBad.rows[0].job, job.id)
    const fixedCopy = await fetch(base + 'projects/p', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 4,
        clips: [
          {
            ...clip,
            post: { title: 'Host shares a tip', description: '', hashtags: '#demo' },
          },
        ],
      }),
    })
    assert.equal(fixedCopy.status, 200)
    const batchCopyGood = await (await fetch(base + 'projects/p/batch')).json()
    assert.deepEqual(batchCopyGood.rows[0].flags, [])
    assert.deepEqual(batchCopyGood.rows[0].postFlags, [])
    assert.equal(batchCopyGood.rows[0].job, job.id)
    // Read-only status endpoint summarizes health, renders and pending decisions without dumping transcripts.
    const secretCue = 'SECRET_TRANSCRIPT_LINE_NEVER_DUMPED'
    store.change('p', {
      version: 5,
      cues: [{ start: 0, end: 900000, text: secretCue }],
    })
    const jobs = t.mock.method(store, 'jobs')
    const read = t.mock.method(store, 'read')
    const compact = await (await fetch(base + 'status?compact=1')).json()
    assert.equal(compact.projectCount, 1)
    assert.equal(read.mock.callCount(), 0)
    assert.equal(jobs.mock.callCount(), 1)
    const statusRes = await fetch(base + 'status')
    assert.equal(jobs.mock.callCount(), 2)
    assert.equal(read.mock.calls.filter((call) => call.arguments[1] === undefined).length, 1)
    assert.equal(statusRes.status, 200)
    const statusText = await statusRes.text()
    assert.ok(!statusText.includes(secretCue))
    const status = JSON.parse(statusText)
    assert.equal(status.ok, true)
    assert.equal(status.timebase, 'microseconds')
    assert.equal(status.projects[0].id, 'p')
    assert.equal(status.projects[0].version, 6)
    assert.equal(status.projects[0].cues, 1)
    assert.equal(status.recentRenders[0].id, job.id)
    assert.equal(status.pendingTotal, 1)
    assert.equal(status.pendingDecisions[0].project, 'p')
    assert.equal(store.read('p').version, 6)
  } finally {
    server.close()
    store.db.close()
    await rm(tmp, { recursive: true, force: true })
  }
})
