import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { application } from '../src/server/app.ts'
import { archivedNote, handoff, saveHandoff } from '../src/server/handoff.ts'
import { Store } from '../src/server/store.ts'

const sample = {
  id: randomUUID(),
  version: 1,
  name: 'Test',
  duration: 3e6,
  width: 320,
  height: 180,
  cues: [{ start: 0, end: 1e6, text: 'Private dialogue' }],
  clips: [
    { title: 'Cut', start: 0, end: 2e6, style: 'off' as const, position: 16, x: 50, hook: '' },
  ],
}
const first = { version: 1, sequence: 0, done: 'Tested opening', next: 'Check the last beat' }

test('handoffs are isolated, bounded and invalidated by concurrent notes or edits', (t) => {
  const store = new Store(':memory:')
  t.after(() => store.db.close())
  const { id } = store.create(sample)
  const other = store.create({ ...sample, id: randomUUID() })
  const initial = handoff(store, id)
  assert.equal(initial.sequence, 0)
  assert.equal(initial.note, null)
  assert.deepEqual(initial.reading, {
    stage: 'reading',
    reviewedCues: 0,
    totalCues: 1,
    nextBlock: 0,
  })
  assert.ok(!JSON.stringify(initial).includes('Private dialogue'))
  for (const invalid of [
    { done: ' ' },
    { next: 'x'.repeat(241) },
    { pending: 1 },
    { approve: true },
  ])
    assert.throws(() => saveHandoff(store, id, { ...first, ...invalid }))
  saveHandoff(store, id, first)
  assert.equal(handoff(store, other.id).note, null)
  assert.throws(() => archivedNote(store, other.id, 1), /NOT_FOUND/)
  assert.throws(() => saveHandoff(store, id, first), /CONFLICT/)
  saveHandoff(store, id, { ...first, sequence: 1, done: 'Checked crop' })
  const active = handoff(store, id)
  assert.equal(active.note.done, 'Checked crop')
  assert.ok(!JSON.stringify(active).includes(first.done))
  assert.equal(archivedNote(store, id, 1).note.done, first.done)
  assert.deepEqual(store.read(id), sample)
  assert.deepEqual(active.reading, initial.reading)
  assert.deepEqual(store.jobs(), [])
  store.change(id, { version: 1, cues: [] })
  const changed = handoff(store, id)
  assert.equal(changed.stale, true)
  assert.equal(changed.note, null)
  assert.equal(changed.reading.stage, 'no_transcript')
  assert.equal(archivedNote(store, id, 2).version, 1)
  assert.throws(() => saveHandoff(store, id, { ...first, sequence: 2 }), /CONFLICT/)
  saveHandoff(store, id, { ...first, version: 2, sequence: 2 })
  assert.equal(handoff(store, id).stale, false)
})

test('CLI saves a project handoff on stdin and retrieves a specific note', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fc-handoff-'))
  const { app, store } = application(root, 0)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const addr = server.address()
    assert.ok(addr && typeof addr === 'object')
    const env = { ...process.env, PORT: String(addr.port), FRAMECOOK_HOME: root }
    const { id } = store.create(sample)
    function cli(args: string[]) {
      return new Promise<string>((resolve, reject) => {
        const child = execFile(
          process.execPath,
          ['--import', 'tsx', 'src/cli.ts', 'handoff', id, ...args],
          { env },
          (err, out) => (err ? reject(err) : resolve(out)),
        )
        child.stdin!.end(JSON.stringify(first))
      })
    }
    assert.deepEqual(JSON.parse(await cli(['save', '-'])), { project: id, version: 1, sequence: 1 })
    assert.deepEqual(JSON.parse(await cli([])), handoff(store, id))
    assert.deepEqual(JSON.parse(await cli(['note', '1'])), archivedNote(store, id, 1))
    await assert.rejects(cli(['save', '-']), /CONFLICT/)
    await assert.rejects(cli(['note', '0']), /INVALID_ARGUMENT/)
  } finally {
    server.close()
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})
