import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { alignSourceTime, diffVariants } from '../src/compare.ts'
import { application } from '../src/server/app.ts'
import type { Edit } from '../src/model.ts'

const clipA: Edit = {
  title: 'Take A',
  start: 1e6,
  end: 6e6,
  x: 50,
  style: 'karaoke',
  wordWindow: 2,
  position: 20,
  hook: 'First hook',
  hookSound: 'off',
}

test('diffVariants isolates single-variable tests and detects same-passage variants', () => {
  const hookOnly = diffVariants(clipA, { ...clipA, hook: 'Second hook' })
  assert.deepEqual(hookOnly.changedVariables, ['hook'])
  assert.equal(hookOnly.singleVariable, true)
  assert.equal(hookOnly.samePassage, true)
  assert.deepEqual(hookOnly.sharedSource, { start: 1e6, end: 6e6 })

  const multi = diffVariants(clipA, {
    ...clipA,
    hook: 'Second hook',
    x: 20,
    hookSound: 'tap',
  })
  assert.deepEqual(multi.changedVariables, ['hook', 'framing', 'audio'])
  assert.equal(multi.singleVariable, false)

  const disjoint = diffVariants(clipA, { ...clipA, start: 8e6, end: 12e6 })
  assert.equal(disjoint.samePassage, false)
  assert.equal(disjoint.sharedSource, null)
})

test('alignSourceTime maps output playback timestamps across trimmed and non-linear variants', () => {
  const trimmedB: Edit = { ...clipA, start: 2e6, end: 7e6 }
  // 2.5 s into A (source 3.5 s) aligns to 1.5 s into B (source 3.5 s).
  assert.deepEqual(alignSourceTime(clipA, trimmedB, 2.5e6), {
    sourceUs: 3.5e6,
    targetOutUs: 1.5e6,
  })
  // 0.5 s into A (source 1.5 s) is before B starts -> undefined.
  assert.equal(alignSourceTime(clipA, trimmedB, 500000), undefined)

  // Non-linear variant: [4-6s, 1-3s] -> 1 s into A (source 2s) aligns to 3 s into reordered!
  const reordered: Edit = {
    ...clipA,
    segments: [
      { start: 4e6, end: 6e6 },
      { start: 1e6, end: 3e6 },
    ],
  }
  assert.deepEqual(alignSourceTime(clipA, reordered, 1e6), {
    sourceUs: 2e6,
    targetOutUs: 3e6,
  })
})

test('variants endpoint returns rendered revisions with their exact saved clip snapshots', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fc-variants-'))
  const { app, store } = application(root, 0)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const addr = server.address()
    assert(addr && typeof addr === 'object')
    const base = 'http://127.0.0.1:' + addr.port + '/api/'
    store.create({
      id: 'ab-demo',
      version: 1,
      name: 'Demo',
      duration: 10e6,
      width: 1280,
      height: 720,
      cues: [],
      clips: [clipA],
    })
    const j1 = store.record({ ...store.enqueue('ab-demo', 1, 0), status: 'done' })
    store.change('ab-demo', { version: 1, clips: [{ ...clipA, hook: 'Hook B' }] })
    const j2 = store.record({ ...store.enqueue('ab-demo', 2, 0), status: 'done' })
    const list = await (await fetch(base + 'projects/ab-demo/variants')).json()
    assert.equal(list.length, 2)
    assert.deepEqual(
      list.map((v: { job: string; version: number }) => [v.job, v.version]),
      [
        [j2.id, 2],
        [j1.id, 1],
      ],
    )
    assert.equal(list[0].clip.hook, 'Hook B')
    assert.equal(list[1].clip.hook, 'First hook')
  } finally {
    server.close()
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})
