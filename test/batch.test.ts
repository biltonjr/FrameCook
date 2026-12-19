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
test('overlay declarations bind fixed title and logo roles to the overlay hash', () => {
  const s = new Store(':memory:')
  const first = 'a'.repeat(64)
  const second = 'b'.repeat(64)
  const base = { ...c, hook: '', overlay: first }
  s.create({
    ...p,
    campaign: { ...p.campaign!, requireTitle: true, requireLogo: true },
    clips: [base],
  })
  // An undeclared overlay preserves legacy logo acceptance but never proves a fixed title.
  assert.deepEqual(batch(s, p.id).rows[0].flags, ['TITLE'])
  const job = s.record({ ...s.enqueue(p.id, 1, 0), status: 'done' })
  decide(s, p.id, { state: 'changes', index: 0, version: 1, note: 'Verify overlay', seconds: 3 })
  // Logo-only declaration still fails requireTitle.
  s.change(p.id, {
    version: 1,
    clips: [{ ...base, overlayDeclaration: { overlay: first, role: 'logo' } }],
  })
  assert.deepEqual(batch(s, p.id).rows[0].flags, ['TITLE'])
  assert.equal(batch(s, p.id).rows[0].job, job.id)
  assert.equal(batch(s, p.id).rows[0].decision, undefined)
  // Title-only declaration satisfies requireTitle even with hook hidden, but fails requireLogo.
  s.change(p.id, {
    version: 2,
    clips: [{ ...base, hookStyle: 'off', overlayDeclaration: { overlay: first, role: 'title' } }],
  })
  assert.deepEqual(batch(s, p.id).rows[0].flags, ['LOGO'])
  // Combined declaration satisfies both while still reusing the matching render when hookStyle stays unchanged.
  s.change(p.id, {
    version: 3,
    clips: [{ ...base, overlayDeclaration: { overlay: first, role: 'both' } }],
  })
  assert.deepEqual(batch(s, p.id).rows[0].flags, [])
  assert.equal(batch(s, p.id).rows[0].job, job.id)
  // Swapping the overlay file invalidates the previous declaration and the render.
  s.change(p.id, {
    version: 4,
    clips: [{ ...base, overlay: second, overlayDeclaration: { overlay: first, role: 'both' } }],
  })
  assert.deepEqual(batch(s, p.id).rows[0].flags, ['TITLE', 'LOGO', 'OVERLAY_UNVERIFIED'])
  assert.equal(batch(s, p.id).rows[0].job, undefined)
  // Temporary hooks remain supported alongside a logo-only overlay.
  s.change(p.id, {
    version: 5,
    clips: [
      {
        ...base,
        hook: 'Question?',
        overlay: second,
        overlayDeclaration: { overlay: second, role: 'logo' },
      },
    ],
  })
  assert.deepEqual(batch(s, p.id).rows[0].flags, [])
  s.db.close()
})
test('post copy rules validate current copy separately from video without invalidating renders', () => {
  const s = new Store(':memory:')
  const postRules = {
    requireTitle: true,
    titlePrefix: 'Host',
    allowedVerbs: ['explains', 'reveals'],
    source: 'Daily Show',
    hashtags: ['#clips', '#sales'],
    finalMention: '@host',
  }
  const base = { ...c, hook: 'Host explains Daily Show #clips #sales @host' }
  s.create({
    ...p,
    campaign: { ...p.campaign!, requireTitle: true, requireCaptions: true, postRules },
    clips: [base],
  })
  // Video passes, while on-screen hook text must not satisfy publication copy rules.
  const initial = batch(s, p.id).rows[0]
  assert.deepEqual(initial.flags, [])
  assert.deepEqual(initial.postFlags, [
    'POST_TITLE',
    'POST_TITLE_PREFIX',
    'POST_TITLE_VERB',
    'POST_SOURCE',
    'POST_HASHTAGS',
    'POST_FINAL_MENTION',
  ])
  const job = s.record({ ...s.enqueue(p.id, 1, 0), status: 'done' })
  decide(s, p.id, { state: 'keep', index: 0, version: 1, note: 'Video looks good', seconds: 4 })
  // Partial token matches and non-final mentions must still fail.
  s.change(p.id, {
    version: 1,
    clips: [
      {
        ...base,
        post: {
          title: 'Hostile explanation about pricing',
          description: '@host on Daily Show today',
          hashtags: '#clipping #sales',
        },
      },
    ],
  })
  const partial = batch(s, p.id).rows[0]
  assert.deepEqual(partial.flags, [])
  assert.deepEqual(partial.postFlags, [
    'POST_TITLE_PREFIX',
    'POST_TITLE_VERB',
    'POST_HASHTAGS',
    'POST_FINAL_MENTION',
  ])
  assert.equal(partial.job, job.id)
  assert.equal(partial.decision?.note, 'Video looks good')
  // Fixing post copy clears copy flags while keeping the earlier MP4 render and cut review.
  s.change(p.id, {
    version: 2,
    clips: [
      {
        ...base,
        post: {
          title: 'Host explains why pricing works',
          description: 'From Daily Show @host',
          hashtags: '#clips #sales',
        },
      },
    ],
  })
  const fixed = batch(s, p.id).rows[0]
  assert.deepEqual(fixed.flags, [])
  assert.deepEqual(fixed.postFlags, [])
  assert.equal(fixed.job, job.id)
  assert.equal(fixed.decision?.note, 'Video looks good')
  // Reject malformed campaign copy rules.
  assert.throws(() =>
    s.change(p.id, {
      version: 3,
      campaign: { ...p.campaign!, postRules: { hashtags: ['missinghash'] } },
    }),
  )
  assert.throws(() =>
    s.change(p.id, {
      version: 3,
      campaign: { ...p.campaign!, postRules: { finalMention: 'noat' } },
    }),
  )
  s.db.close()
})

test('campaign vocabulary is local, literal and follows the retained audio clock', async () => {
  const { review } = await import('../src/review.ts')
  const s = new Store(':memory:')
  try {
    const vocab = [
      { term: 'FrameCook', variants: ['Frame Cook'] },
      { term: 'C++' },
      { term: 'Río' },
    ]
    s.create(p)
    const changed = s.change(p.id, {
      version: 1,
      campaign: { ...p.campaign, vocabulary: vocab },
      clips: [
        {
          ...c,
          hook: 'Frame Cook!',
          sourceAudio: [{ at: 500000, start: 4e6, end: 5e6 }],
          post: {
            title: 'FrameCook',
            description: 'C++',
            hashtags: '#FrameCook',
            platforms: { shorts: { title: 'c++' } },
          },
        },
      ],
      cues: [
        { start: 500000, end: 1500000, text: 'framecook' },
        { start: 4e6, end: 5e6, text: 'Frame Cook, Frame Cook! XFrameCook RíOna Ri\u0301o.' },
      ],
    })
    assert.deepEqual(review(changed, 0).vocabulary, [
      { field: 'hook', found: 'Frame Cook', expected: 'FrameCook', outputUs: 0, count: 1 },
      {
        field: 'transcript',
        found: 'Frame Cook',
        expected: 'FrameCook',
        outputUs: 500000,
        count: 2,
      },
      { field: 'post.shorts.title', found: 'c++', expected: 'C++', count: 1 },
    ])
    assert.deepEqual(s.read(p.id), changed)
    assert.equal(review(s.read(p.id, 1), 0).vocabulary, undefined)
    for (const vocabulary of [
      [...vocab, { term: 'frame cook' }],
      [{ term: ' ' }],
      [{ term: 'Ok', variants: Array(9).fill('bad') }],
    ])
      assert.throws(() => s.change(p.id, { version: 2, campaign: { ...p.campaign, vocabulary } }))
  } finally {
    s.db.close()
  }
})
