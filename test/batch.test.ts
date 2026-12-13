import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Store } from '../src/server/store.ts'
import { batch, queueBatch, decide } from '../src/server/batch.ts'
import type { Project } from '../src/model.ts'
const c = {
  title: 'Clip',
  start: 0,
  end: 2e6,
  style: 'white' as const,
  position: 17,
  hook: 'Question?',
  x: 50,
}
const p: Project = {
  id: 'test',
  version: 1,
  name: 'Project',
  width: 320,
  height: 240,
  duration: 7e6,
  clips: [c, { ...c, start: 3e6, end: 5e6, hookStyle: 'off' }],
  cues: [{ text: 'First', start: 0, end: 1e6 }],
  campaign: {
    name: 'Demo',
    briefDate: '2026-01-01',
    minSeconds: 1,
    maxSeconds: 4,
    requireTitle: true,
    requireCaptions: true,
    requireLogo: false,
    notes: '',
    audio: 'optional',
    mood: 'focus',
  },
}
test('campaign checks identify hidden hooks, missing media and invalid bounds', () => {
  const s = new Store(':memory:')
  s.create(p)
  assert.deepEqual(
    batch(s, p.id).rows.map((r) => r.flags),
    [[], ['TITLE', 'CAPTIONS']],
  )
  assert.throws(() => s.change(p.id, { version: 1, campaign: { ...p.campaign, maxSeconds: 0.5 } }))
  s.change(p.id, {
    version: 1,
    campaign: { ...p.campaign, requireLogo: true, audio: 'required', minSeconds: 3 },
  })
  assert.deepEqual(batch(s, p.id).rows[0].flags, ['DURATION', 'LOGO', 'NEEDS_MUSIC'])
  s.db.close()
})
test('batch export validates all selections and review evidence follows only unchanged drafts', () => {
  const s = new Store(':memory:')
  s.create(p)
  assert.throws(() => queueBatch(s, p.id, { version: 1, indices: [0, 9] }))
  assert.equal(s.jobs().length, 0)
  const jobs = queueBatch(s, p.id, { version: 1, indices: [0, 1, 1] })
  assert.equal(jobs.length, 2)
  for (const job of jobs) s.record({ ...job, status: 'done' })
  const d = { state: 'changes', index: 0, version: 1, note: 'Trim', seconds: 5 }
  decide(s, p.id, d)
  decide(s, p.id, { ...d, state: 'keep' })
  assert.equal(batch(s, p.id).rows[0].decision?.seconds, 10)
  s.change(p.id, { version: 1, clips: [c, { ...p.clips[1], x: 12 }] })
  const rows = batch(s, p.id).rows
  assert.equal(rows[0].decision?.version, 1)
  assert.equal(rows[0].job, jobs[0].id)
  assert.equal(rows[1].job, undefined)
  assert.throws(() => decide(s, p.id, d), /CONFLICT/)
  s.change(p.id, { version: 2, campaign: null })
  assert.equal(batch(s, p.id).rows[0].decision, undefined)
  assert.equal(batch(s, p.id).rows[0].job, jobs[0].id)
  s.change(p.id, { version: 3, cues: [{ ...p.cues[0], text: 'other' }] })
  assert.equal(batch(s, p.id).rows[0].job, undefined)
  s.db.close()
})
