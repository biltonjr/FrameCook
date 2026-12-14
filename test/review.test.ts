import { test } from 'node:test'
import assert from 'node:assert/strict'
import { review } from '../src/review.ts'
const clip = {
  title: 'Answer',
  start: 1.2e6,
  end: 2.9e6,
  x: 50,
  style: 'karaoke' as const,
  position: 20,
  hook: 'Why?',
}
test('surface context, split phrases and competing cuts without revising the source', () => {
  const p = {
    name: 'Test',
    id: 'source',
    version: 1,
    width: 1280,
    height: 720,
    duration: 4e6,
    clips: [clip, { ...clip, start: 2e6, end: 4e6 }],
    cues: ['Before', 'Opening', 'Closing', 'After'].map((text, i) => ({
      start: i * 1e6,
      end: (i + 1) * 1e6,
      text,
    })),
  }
  const evidence = review(p, 0)
  assert.deepEqual(evidence.flags, ['PARTIAL_FIRST_CUE', 'PARTIAL_LAST_CUE'])
  assert.equal(evidence.before[0].text, 'Before')
  assert.equal(evidence.after[0].text, 'After')
  assert.equal(evidence.related[0].overlap, 900000)
  assert.equal(evidence.related[0].repeatedHook, true)
  assert.throws(() => review(p, 3), /INVALID_CLIP/)
  const hidden = review({ ...p, clips: [clip, { ...clip, hookStyle: 'off' }] }, 1)
  assert.equal(hidden.hook, '')
  assert.equal(hidden.related[0].repeatedHook, false)
  assert.equal(p.cues[1].start, 1e6)
})

test('review reports timing provenance and rapid highlights on the clip clock', () => {
  const p = {
    id: 'test',
    name: 'Review',
    version: 2,
    width: 320,
    height: 180,
    duration: 4e6,
    clips: [{ ...clip, wordWindow: 2 as const }],
    cues: [
      { start: 1.2e6, end: 2.9e6, text: 'Wait a moment', wordStarts: [1.2e6, 2.35e6, 2.41e6] },
    ],
  }
  const evidence = review(p, 0)
  assert.equal(evidence.estimatedWordTiming, false)
  assert.equal(evidence.timing?.marked, 3)
  assert.deepEqual(
    evidence.timing?.checks.map((c) => [c.start, c.reason]),
    [
      [0, 'LONG_HIGHLIGHT'],
      [1150000, 'BRIEF_HIGHLIGHT'],
    ],
  )
  assert.equal(review({ ...p, clips: [{ ...clip, style: 'white' }] }, 0).timing, null)
})

test('review reports overlay declarations and invalidates stale hashes', () => {
  const first = '1'.repeat(64)
  const second = '2'.repeat(64)
  const campaign = {
    name: 'Fixed',
    briefDate: '2026-01-01',
    minSeconds: 1,
    maxSeconds: 5,
    requireTitle: true,
    requireCaptions: false,
    requireLogo: true,
    audio: 'optional' as const,
    mood: 'neutral' as const,
    notes: '',
  }
  const base = {
    id: 'test',
    name: 'Review',
    version: 1,
    width: 320,
    height: 180,
    duration: 4e6,
    cues: [{ start: 1.2e6, end: 2.9e6, text: 'Spoken line' }],
  }
  const verified = review(
    {
      ...base,
      campaign,
      clips: [
        {
          ...clip,
          hook: '',
          overlay: first,
          overlayDeclaration: { overlay: first, role: 'both' },
        },
      ],
    },
    0,
  )
  assert.deepEqual(verified.campaignChecks, [])
  assert.deepEqual(verified.overlay, { id: first, status: 'verified', role: 'both' })
  const stale = review(
    {
      ...base,
      campaign,
      clips: [
        {
          ...clip,
          hook: '',
          overlay: second,
          overlayDeclaration: { overlay: first, role: 'both' },
        },
      ],
    },
    0,
  )
  assert.ok(stale.flags.includes('OVERLAY_UNVERIFIED'))
  assert.deepEqual(stale.campaignChecks, ['TITLE', 'LOGO', 'OVERLAY_UNVERIFIED'])
  assert.deepEqual(stale.overlay, { id: second, status: 'stale', declaredFor: first })
})

test('review separates video checks from publication copy checks and flags clickable mentions', () => {
  const p = {
    id: 'test',
    name: 'Copy review',
    version: 1,
    width: 320,
    height: 180,
    duration: 4e6,
    cues: [{ start: 1.2e6, end: 2.9e6, text: 'Spoken line' }],
    campaign: {
      name: 'Series',
      briefDate: '2026-01-01',
      minSeconds: 1,
      maxSeconds: 5,
      requireTitle: true,
      requireCaptions: true,
      requireLogo: false,
      audio: 'optional' as const,
      mood: 'neutral' as const,
      notes: '',
      postRules: {
        titlePrefix: 'Speaker',
        allowedVerbs: ['shows'],
        finalMention: '@speaker',
      },
    },
    clips: [
      {
        ...clip,
        post: { title: 'Out of template title', description: '', hashtags: '' },
      },
    ],
  }
  const bad = review(p, 0)
  assert.deepEqual(bad.campaignChecks, [])
  assert.deepEqual(bad.postChecks, ['POST_TITLE_PREFIX', 'POST_TITLE_VERB', 'POST_FINAL_MENTION'])
  assert.deepEqual(bad.postManualChecks, ['VERIFY_MENTION_CLICKABLE'])
  const good = review(
    {
      ...p,
      clips: [
        {
          ...clip,
          post: { title: 'Speaker shows the setup', description: '', hashtags: '#demo @speaker' },
        },
      ],
    },
    0,
  )
  assert.deepEqual(good.campaignChecks, [])
  assert.deepEqual(good.postChecks, [])
  assert.deepEqual(good.postManualChecks, ['VERIFY_MENTION_CLICKABLE'])
  assert.equal(good.platformPosts.shorts.mode, 'split')
  assert.equal(good.platformPosts.shorts.title, 'Speaker shows the setup')
  assert.deepEqual(good.platformPosts.shorts.campaignChecks, [])
  assert.deepEqual(good.timingProvenance, { vtt: 0, aligned: 0, estimated: 1, manual: 0 })
  assert.equal(good.gaps.length, 0)
})

test('plan projects silent and spoken beats, layers and suppressed effects in cut order', () => {
  const p: import('../src/model.ts').Project = {
    id: 'demo',
    name: 'demo',
    version: 1,
    width: 320,
    height: 180,
    duration: 6e6,
    cues: [{ start: 0, end: 1e6, text: 'Done' }],
    clips: [
      {
        ...clip,
        start: 0,
        end: 6e6,
        position: 32,
        hookDuration: 1e6,
        segments: [
          { start: 4e6, end: 6e6 },
          { start: 0, end: 2e6 },
        ],
        direction: {
          intent: 'Show the score',
          check: 'Keep digits visible',
          steps: [
            {
              role: 'setup',
              visual: { at: 4.1e6, description: 'Score changes' },
              why: 'See the win',
            },
            { role: 'payoff', cue: 0, quote: 'Done', why: 'Hear the reaction' },
          ],
        },
        callouts: [
          { at: 4e6, duration: 1e6, style: 'alert', position: 'top', text: 'Score' },
          { at: 5e6, duration: 1e6, style: 'alert', position: 'top', text: 'Result' },
          { at: 0, duration: 1e6, style: 'lower', position: 'bottom', text: 'Speaker' },
        ],
        inserts: [
          { at: 0, asset: 'a'.repeat(64), duration: 1e6, offset: 0 },
          { at: 4e6, asset: 'b'.repeat(64), duration: 1e6, offset: 0, mode: 'card' },
        ],
        zoomBeats: [
          { at: 0, duration: 1e6, amount: 5 },
          { at: 5.8e6, duration: 1e6, amount: 4 },
        ],
      },
    ],
  }
  const { plan } = review(p, 0)
  assert.deepEqual(
    plan.beats.map((b) => [b.sourceUs, b.outputUs]),
    [
      [4.1e6, 100000],
      [0, 2e6],
    ],
  )
  assert.equal(plan.events.find((e) => e.kind === 'zoom')?.outputUs, 2e6)
  assert.ok(plan.warnings.some((w) => w.code === 'BUSY_FRAME' && w.outputUs === 0))
  assert.ok(plan.warnings.some((w) => w.code === 'COVERED_ZOOM' && w.outputUs === 2e6))
  assert.ok(plan.warnings.some((w) => w.code === 'INACTIVE_ZOOM' && w.outputUs === 1.8e6))
  assert.ok(plan.warnings.some((w) => w.layers.includes('captions') && w.outputUs === 2e6))
  assert.ok(!plan.warnings.some((w) => w.outputUs === 1e6))
})
