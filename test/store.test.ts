import test from 'node:test'
import assert from 'node:assert/strict'
import { Store } from '../src/server/store.ts'
const project = {
  id: 'a',
  version: 1,
  name: 'Sample',
  duration: 5e6,
  width: 320,
  height: 180,
  cues: [],
  clips: [
    { title: 'Intro', start: 0, end: 3e6, x: 50, style: 'gold' as const, position: 23, hook: '' },
  ],
}
test('edits preserve job snapshots and reject stale or invalid changes', () => {
  const db = new Store(':memory:')
  db.create(project)
  const j = db.enqueue('a', 1, 0)
  assert.equal(db.enqueue('a', 1, 0).id, j.id)
  db.change('a', { version: 1, clips: [{ ...project.clips[0], title: 'Second' }] })
  assert.throws(() => db.change('a', { version: 1, cues: [] }), /CONFLICT/)
  assert.throws(
    () => db.change('a', { version: 2, clips: [{ ...project.clips[0], end: 6e6 }] }),
    /INVALID_RANGE/,
  )
  assert.equal(db.read('a', j.version).clips[0].title, 'Intro')
  assert.equal(db.list()[0].version, 2)
  db.db.close()
})

test('reject prolonged stills and out-of-range magnification', () => {
  const db = new Store(':memory:')
  db.create(project)
  for (const data of [{ holdAt: 1e6 }, { holdAt: 3e6 }, { zoom: 135 }]) {
    assert.throws(() => db.change('a', { version: 1, clips: [{ ...project.clips[0], ...data }] }))
  }
  db.db.close()
})
