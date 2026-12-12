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
  assert.equal(p.cues[1].start, 1e6)
})
