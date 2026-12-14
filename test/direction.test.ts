import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { direct, brief, type Direction } from '../src/direction.ts'
import { within } from '../src/captions.ts'
import { subtitles } from '../src/server/media.ts'
import { mixAccents } from '../src/sound.ts'
import { zoomAt } from '../src/zoom.ts'
import { directDraft } from '../src/server/production.ts'
import { Store } from '../src/server/store.ts'
import type { Edit, Project } from '../src/model.ts'

const steps: Direction['steps'] = [
  { role: 'setup', cue: 0, quote: '¿Qué precio?', why: 'Question' },
  {
    role: 'turn',
    cue: 1,
    quote: 'Otro precio para',
    focus: 1,
    why: 'Reversal',
    zoom: 5,
    emphasis: true,
    sound: 'tap',
  },
  { role: 'payoff', cue: 2, quote: 'otra opción.', why: 'Complete answer' },
]
const clip: Edit = {
  start: 1e6,
  end: 8e6,
  title: 'Sample',
  hook: '',
  x: 50,
  style: 'karaoke',
  position: 16,
  captionMotion: 'keys',
  wordWindow: 1,
  direction: { intent: 'Compare', check: 'Check the ending', steps },
}
const p: Project = {
  id: 'fixture',
  version: 1,
  name: 'Demo',
  width: 320,
  height: 180,
  duration: 10e6,
  clips: [clip],
  cues: [
    { start: 1e6, end: 2e6, text: '¿Qué precio?', wordStarts: [1e6, 1.4e6] },
    { start: 3e6, end: 4e6, text: 'Otro precio', wordStarts: [3e6, 3.3e6] },
    { start: 4e6, end: 7e6, text: 'para otra opción.' },
  ],
}
test('target a single word inside a cross-cue quote on the trimmed clock', () => {
  const { edit, marks } = direct(clip, p.cues)
  assert.equal(marks[1].at, 3.3e6)
  assert.equal(marks[1].from, 3e6)
  assert.ok(marks[1].until! > 4e6)
  assert.equal(marks[2].timed, false)
  assert.equal(zoomAt(edit, 3.3e6), 105)
  assert.deepEqual(
    mixAccents(edit, p.cues).map((a) => a.offset),
    [110400],
  )
  const ass = subtitles(edit, within(p.cues, clip.start, clip.end))
  assert.equal(ass.match(/PRECIO/g)?.length, 1)
  assert.match(ass, /precio\?/)
  assert.equal(clip.zoomBeats, undefined)
  const mute = structuredClone(clip)
  mute.direction!.steps[1].disabled = true
  const muted = direct(mute, p.cues).edit
  assert.equal(zoomAt(muted, 3.3e6), 100)
  assert.deepEqual(mixAccents(muted, p.cues), [])
  assert.ok(!subtitles(muted, within(p.cues, clip.start, clip.end)).includes('PRECIO'))
  assert.equal(direct({ ...clip, start: 3.2e6 }, p.cues).marks[1].issue, 'OUTSIDE_CUT')
  assert.equal(
    direct(
      { ...clip, inserts: [{ at: 3e6, duration: 1e6, offset: 0, asset: 'f'.repeat(64) }] },
      p.cues,
    ).marks[1].issue,
    'EFFECT_CONFLICT',
  )
})
test('refuse invented, ambiguous and stale quotes and preserve the source review', async () => {
  const store = new Store(':memory:')
  const home = await mkdtemp(join(tmpdir(), 'fc-story-'))
  try {
    store.create(p)
    await writeFile(join(home, p.id + '.video'), 'sample')
    const data = { source: p.id, version: 1, name: 'New', clips: [clip] }
    const create = (patch: object) => directDraft(store, home, p.id, { ...data, ...patch })
    const changed = structuredClone(clip)
    changed.direction!.steps[1].quote = 'Missing word'
    await assert.rejects(create({ clips: [changed] }), /QUOTE_MISMATCH/)
    assert.equal(
      direct(clip, [
        { ...p.cues[0], text: '¿Qué precio? ¿Qué precio?', wordStarts: undefined },
        ...p.cues.slice(1),
      ]).marks[0].issue,
      'QUOTE_MISMATCH',
    )
    await assert.rejects(create({ version: 2 }), /CONFLICT/)
    await assert.rejects(create({ source: 'wrong' }), /WRONG_SOURCE/)
    await assert.rejects(create({ render: true }))
    assert.equal(store.list().length, 1)
    const draft = await create({})
    assert.deepEqual(draft.jobs, [])
    assert.notEqual(draft.id, p.id)
    assert.equal(brief(store.read(draft.id), 0).first, 0)
    assert.equal(store.read(p.id).version, 1)
    const silent = {
      ...clip,
      start: 8e6,
      end: 10e6,
      direction: {
        ...clip.direction,
        steps: [
          {
            role: 'setup',
            visual: { at: 8e6, description: 'Door opens' },
            why: 'Establish the room',
          },
          {
            role: 'payoff',
            visual: { at: 9e6, description: 'Light goes out' },
            why: 'End on darkness',
            sound: 'tap',
          },
        ],
      },
    }
    await assert.rejects(create({ clips: [silent] }), /EMPTY_TRANSCRIPT/)
    const action = await create({ clips: [silent], allowUncaptioned: true })
    const saved = store.read(action.id)
    assert.deepEqual(brief(saved, 0).transcript, [])
    assert.equal(direct(saved.clips[0], []).edit.pins?.[0].at, 9e6)
    assert.equal(direct({ ...saved.clips[0], end: 9e6 }, []).marks[1].issue, 'OUTSIDE_CUT')
    await assert.rejects(
      create({
        clips: [
          {
            ...silent,
            direction: {
              ...silent.direction,
              steps: [
                { ...silent.direction.steps[0], quote: 'Fake', cue: 0 },
                silent.direction.steps[1],
              ],
            },
          },
        ],
        allowUncaptioned: true,
      }),
    )
  } finally {
    store.db.close()
    await rm(home, { recursive: true, force: true })
  }
})

test('resolve retained words and check step order on the output timeline', () => {
  const make = (segments: NonNullable<Edit['segments']>, order = steps) =>
    direct({ ...clip, segments, direction: { ...clip.direction!, steps: order } }, p.cues)
  const early = { start: 1e6, end: 2e6 },
    late = { start: 4e6, end: 8e6 }
  const gap = make([early, late])
  assert.equal(gap.marks[1].issue, 'OUTSIDE_CUT')
  assert.deepEqual(gap.edit.pins, [])
  assert.equal(
    make([early, { start: 3e6, end: 4e6 }, { start: 5e6, end: 8e6 }]).marks[1].issue,
    'OUTSIDE_CUT',
  )
  assert.equal(make([late, early], [steps[0], steps[2]]).marks[1].issue, 'UNORDERED_STEPS')
  const reordered = make(
    [late, early],
    [
      { ...steps[2], role: 'setup' },
      { ...steps[0], role: 'payoff' },
    ],
  )
  assert.ok(reordered.marks.every((m) => !m.issue))
  assert.equal(reordered.marks[1].at, 1e6)
  assert.equal(
    make([
      { start: 1e6, end: 1.2e6 },
      { start: 1.4e6, end: 8e6 },
    ]).marks[0].issue,
    'OUTSIDE_CUT',
  )
})
