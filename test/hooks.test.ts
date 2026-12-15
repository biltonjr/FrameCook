import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hookFrame, hookSpans, hookTop } from '../src/hooks.ts'
import { subtitles } from '../src/server/media.ts'
import { edit } from '../src/server/store.ts'
import type { Edit } from '../src/model.ts'

const clip: Edit = {
  start: 7e6,
  end: 11e6,
  title: 'Example',
  x: 50,
  style: 'off',
  position: 21,
  hook: 'Which offer works?',
}
test('preserve legacy hooks and cap titles at the clip boundary', () => {
  assert.deepEqual(hookSpans(clip), [{ text: clip.hook, start: 0, end: 3e6, look: 'classic' }])
  assert.equal(hookTop(clip), 180)
  assert.equal(hookTop({ ...clip, captionBand: true }), 68)
  assert.equal(hookTop({ ...clip, layout: 'split-photo' }), 864)
  assert.equal(hookTop({ ...clip, hookTop: 25 }), 480)
  assert.equal(hookSpans({ ...clip, end: 7.5e6, hookDuration: 5e6 })[0].end, 500000)
  assert.doesNotMatch(subtitles({ ...clip, hookStyle: 'off' }, []), /Dialogue:/)
  assert.deepEqual(hookSpans({ ...clip, hook: '   ' }), [])
})
test('two beats share clip-relative times between the player and escaped ASS', () => {
  const split = { ...clip, hookStyle: 'split' as const, hookDuration: 2500000 }
  assert.deepEqual(
    hookSpans(split).map((s) => s.text),
    ['Which offer', 'works?'],
  )
  const manual = { ...split, hook: 'Which\n offer works?' }
  assert.deepEqual(hookSpans(manual), [
    { text: 'Which', start: 0, end: 1250000, look: 'classic' },
    { text: 'offer works?', start: 1250000, end: 2500000, look: 'accent' },
  ])
  assert.equal(hookSpans({ ...split, hook: 'One' }).length, 1)
  const lines = subtitles(manual, [])
    .split('\n')
    .filter((l) => l.startsWith('Dialogue:'))
  assert.equal(lines.length, 2)
  assert.ok(lines[0].endsWith('Which'))
  assert.equal(
    lines[1],
    'Dialogue: 1,0:00:01.25,0:00:02.50,Hook,,0,0,0,,{\\1c&H64D6FF&}offer works?',
  )
  for (const hookStyle of ['classic', 'card', 'split'] as const) {
    const ass = subtitles({ ...clip, hookStyle, hook: 'Question\n{\\p1}\\N' }, [])
    assert.doesNotMatch(ass, /\\p1|\\N/)
    if (hookStyle === 'card') assert.match(ass, /Dialogue: 1,.*?,Card,/)
  }
})
test('accept saved controls and reject unsupported hook settings', () => {
  assert.equal(edit.safeParse({ ...clip, hookTop: 50 }).success, true)
  const fields = { hookTop: 10, hookStyle: 'card', hookDuration: 2500000 }
  assert.deepEqual(edit.parse({ ...clip, ...fields }), { ...clip, ...fields })
  for (const field of [
    { hookDuration: 499999 },
    { hookDuration: 5000001 },
    { hookStyle: 'other' },
    { hookTop: 2 },
    { hookTop: 51 },
  ])
    assert.equal(edit.safeParse({ ...clip, ...field }).success, false)
})
test('entrances run on each phrase clock and finish before a short phrase expires', () => {
  const c: Edit = {
    ...clip,
    hookMotion: 'rise',
    hookStyle: 'split',
    hookDuration: 500000,
    hookTop: 10,
  }
  const [first, second] = hookSpans(c)
  assert.deepEqual(hookFrame(c, first, 0), hookFrame(c, second, 250000))
  assert.equal(hookFrame(c, second, 334000).top, '10%')
  assert.ok(subtitles(c, []).includes('\\move(540,236,540,192,0,83)'))
  const fade: Edit = { ...c, hookMotion: 'fade' }
  assert.ok(hookFrame(fade, first, 0).opacity < 0.5)
  assert.equal(hookFrame(fade, first, 83000).opacity, 1)
  assert.ok(subtitles(fade, []).includes('\\alpha&Ha8&\\t(0,83,\\alpha&H00&)'))
  assert.ok(subtitles({ ...c, hookMotion: 'pop' }, []).includes('\\fscx90\\fscy90'))
  assert.equal(edit.safeParse({ ...c, hookMotion: 'bounce' }).success, false)
})
