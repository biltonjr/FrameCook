import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile, rm, readdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { application } from '../src/server/app.ts'
import { batch, decide } from '../src/server/batch.ts'
import { deliveries } from '../src/server/delivery.ts'

test('a private delivery follows rendered cuts and the latest copy, keeping warnings and notes', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'fc-pack-'))
  const home = join(temp, '.framecook')
  const { store, app } = application(home, 0)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert(address && typeof address === 'object')
    const base = 'http://127.0.0.1:' + address.port + '/api/'
    const clip = {
      title: 'Interview',
      start: 0,
      end: 1e6,
      hook: '',
      position: 20,
      x: 50,
      style: 'off' as const,
    }
    const id = 'demo'
    store.create({
      id,
      version: 1,
      name: '../Private',
      duration: 4e6,
      width: 320,
      height: 180,
      cues: [],
      clips: [clip, { ...clip, start: 1e6, end: 2e6 }],
    })
    const job = store.record({ ...store.enqueue(id, 1, 0), status: 'done' })
    const dir = join(home, 'exports', job.id)
    await mkdir(dir, { recursive: true })
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=320x180:r=10:d=1',
      '-c:v',
      'libx264',
      join(dir, 'clip.mp4'),
    ])
    for (const ext of ['srt', 'ass']) await writeFile(join(dir, 'clip.' + ext), '')
    const { prepare } = deliveries(store, home)
    await assert.rejects(prepare(id, { version: 1, indices: [0, 1] }), /JOB_NOT_READY/)
    decide(store, id, { state: 'changes', index: 0, version: 1, note: 'Check', seconds: 2 })
    const post = { title: 'A title', description: 'A draft', hashtags: '#example' }
    const p = store.change(id, { version: 1, clips: [{ ...clip, post }, store.read(id).clips[1]] })
    await assert.rejects(prepare(id, { version: 1, indices: [0] }), /CONFLICT/)
    const res = await fetch(base + 'projects/demo/deliveries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ indices: [0, 0], version: 2 }),
    })
    assert.equal(res.status, 201)
    const result = await res.json()
    const manifest = JSON.parse(await readFile(join(result.folder, 'manifest.json'), 'utf8'))
    assert.equal(manifest.items.length, 1)
    assert.equal(manifest.items[0].decision.note, 'Check')
    assert.equal(manifest.items[0].renderVersion, 1)
    assert.equal(manifest.items[0].report.sheet, undefined)
    assert(manifest.items[0].checks.includes('NO_AUDIO'))
    assert.equal(
      await readFile(join(result.folder, '001/post.txt'), 'utf8'),
      'A title\n\nA draft\n\n#example\n',
    )
    const list = await (await fetch(base + 'projects/demo/deliveries')).json()
    assert.equal(list.length, 1)
    assert.equal(list[0].id, result.id)
    assert.deepEqual(list[0].clips, [{ index: 0, title: 'Interview' }])
    assert.equal(list[0].version, 2)
    const zip = await fetch(base + 'deliveries/' + result.id)
    const bytes = Buffer.from(await zip.arrayBuffer())
    assert.equal(bytes.subarray(0, 2).toString(), 'PK')
    assert(bytes.includes('001/clip.mp4'))
    assert(!bytes.includes('002/clip.mp4'))
    assert.equal((await fetch(base + 'deliveries/invalid')).status, 400)
    await rm(join(dir, 'clip.srt'))
    await assert.rejects(prepare(id, { version: 2, indices: [0] }), /MISSING_EXPORT/)
    assert.deepEqual(await readdir(join(home, 'deliveries')), [result.id])
    store.change(id, { version: 2, clips: [{ ...p.clips[0], x: 40 }] })
    assert.equal(batch(store, id).rows[0].job, undefined)
    await assert.rejects(prepare(id, { version: 3, indices: [0] }), /JOB_NOT_READY/)
  } finally {
    server.close()
    store.db.close()
    await rm(temp, { recursive: true, force: true })
  }
})

test('delivery reflects verified fixed title overlays without forcing a re-render', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'fc-overlay-pack-'))
  const home = join(temp, '.framecook')
  const { store } = application(home, 0)
  try {
    const hashA = 'c'.repeat(64)
    const clip = {
      title: 'Fixed card',
      start: 0,
      end: 1e6,
      hook: '',
      overlay: hashA,
      position: 20,
      x: 50,
      style: 'off' as const,
    }
    const id = 'overlay-demo'
    store.create({
      id,
      version: 1,
      name: 'Demo',
      duration: 2e6,
      width: 320,
      height: 180,
      cues: [],
      campaign: {
        name: 'Series',
        briefDate: '2026-01-01',
        minSeconds: 1,
        maxSeconds: 5,
        requireTitle: true,
        requireCaptions: false,
        requireLogo: true,
        audio: 'optional',
        mood: 'neutral',
        notes: '',
      },
      clips: [clip],
    })
    const job = store.record({ ...store.enqueue(id, 1, 0), status: 'done' })
    const dir = join(home, 'exports', job.id)
    await mkdir(dir, { recursive: true })
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=320x180:r=10:d=1',
      '-c:v',
      'libx264',
      join(dir, 'clip.mp4'),
    ])
    for (const ext of ['srt', 'ass']) await writeFile(join(dir, 'clip.' + ext), '')
    store.change(id, {
      version: 1,
      clips: [{ ...clip, overlayDeclaration: { overlay: hashA, role: 'both' } }],
    })
    const { prepare } = deliveries(store, home)
    const result = await prepare(id, { version: 2, indices: [0] })
    const manifest = JSON.parse(await readFile(join(result.folder, 'manifest.json'), 'utf8'))
    assert.equal(manifest.items[0].renderVersion, 1)
    assert(!manifest.items[0].checks.includes('TITLE'))
    assert(!manifest.items[0].checks.includes('LOGO'))
    assert.deepEqual(manifest.items[0].overlay, { id: hashA, status: 'verified', role: 'both' })
    // Validate current publication copy rules separately while reusing the v1 render.
    store.change(id, {
      version: 2,
      campaign: {
        ...store.read(id).campaign!,
        postRules: {
          titlePrefix: 'Speaker',
          allowedVerbs: ['explains'],
          source: 'Interview',
          hashtags: ['#clip'],
          finalMention: '@speaker',
        },
      },
      clips: [
        {
          ...store.read(id).clips[0],
          post: { title: 'Generic title', description: 'Short note', hashtags: '' },
        },
      ],
    })
    const flagged = await prepare(id, { version: 3, indices: [0] })
    const flaggedManifest = JSON.parse(
      await readFile(join(flagged.folder, 'manifest.json'), 'utf8'),
    )
    assert.equal(flaggedManifest.items[0].renderVersion, 1)
    assert(!flaggedManifest.items[0].videoChecks.includes('TITLE'))
    assert.deepEqual(flaggedManifest.items[0].postChecks, [
      'POST_TITLE_PREFIX',
      'POST_TITLE_VERB',
      'POST_SOURCE',
      'POST_HASHTAGS',
      'POST_FINAL_MENTION',
    ])
    assert.deepEqual(flaggedManifest.items[0].manualChecks, ['VERIFY_MENTION_CLICKABLE'])
    const sourceText = await readFile(join(flagged.folder, '001/source.txt'), 'utf8')
    assert(sourceText.includes('Post: POST_TITLE_PREFIX'))
    assert(sourceText.includes('Manual: VERIFY_MENTION_CLICKABLE'))
    store.change(id, {
      version: 3,
      clips: [
        {
          ...store.read(id).clips[0],
          post: {
            title: 'Speaker explains the rule',
            description: 'From Interview @speaker',
            hashtags: '#clip',
          },
        },
      ],
    })
    const clean = await prepare(id, { version: 4, indices: [0] })
    const cleanManifest = JSON.parse(await readFile(join(clean.folder, 'manifest.json'), 'utf8'))
    assert.equal(cleanManifest.items[0].renderVersion, 1)
    assert.deepEqual(cleanManifest.items[0].postChecks, [])
    assert.deepEqual(cleanManifest.items[0].manualChecks, ['VERIFY_MENTION_CLICKABLE'])
  } finally {
    store.db.close()
    await rm(temp, { recursive: true, force: true })
  }
})
