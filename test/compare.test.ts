import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { alignSourceTime, diffVariants, matchedPlaybackVolumes } from '../src/compare.ts'
import { buildHookVariants, hookVariantSpec } from '../src/hooklab.ts'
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

    for (const [variant, error] of [
      [{ hook: 'Hook B' }, 'IDENTICAL_VARIANT'],
      [{ hook: 'Test', hookSound: 'hit' }, 'MULTIPLE_VARIABLES'],
    ] as const) {
      const response = await fetch(base + 'projects/ab-demo/hook-lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: 2,
          index: 0,
          render: true,
          variants: [{ hook: 'Valid' }, variant],
        }),
      })
      assert.equal(response.status, 400)
      assert.equal((await response.json()).error, error)
      assert.equal(store.read('ab-demo').version, 2)
      assert.equal(store.jobs().length, 2)
    }
    // Hook Lab creates single-variable hook and cold-open teaser variants cleanly via API.
    const labRes = await fetch(base + 'projects/ab-demo/hook-lab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 2,
        index: 0,
        variants: [
          { label: 'Question hook', hook: 'Why did it fail?' },
          { label: 'Climax teaser', teaser: { start: 4.5e6, end: 5.8e6 } },
        ],
      }),
    })
    assert.equal(labRes.status, 201)
    const lab = await labRes.json()
    assert.deepEqual(lab.createdIndices, [1, 2])
    assert.equal(lab.project.clips.length, 3)
    assert.equal(lab.diffs[0].singleVariable, true)
    assert.deepEqual(lab.diffs[0].changedVariables, ['hook'])
    assert.equal(lab.diffs[1].singleVariable, true)
    assert.deepEqual(lab.diffs[1].changedVariables, ['timing'])
    assert.equal(lab.project.clips[2].segments[0].start, 4.5e6)
    assert.equal(lab.project.clips[2].segments[0].end, 5.8e6)
  } finally {
    server.close()
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('matchedPlaybackVolumes attenuates the louder draft to equal LUFS without clipping', () => {
  const m = matchedPlaybackVolumes(-14, -20)
  assert.equal(m.matched, true)
  assert.equal(m.deltaDb, 6)
  assert.equal(m.b, 1)
  assert(Math.abs(m.a - 0.501) < 0.01)
  assert.equal(matchedPlaybackVolumes(null, -14).matched, false)

  const fakeProject = {
    id: 'p',
    version: 1,
    name: 'P',
    duration: 10e6,
    width: 1280,
    height: 720,
    cues: [],
    clips: [clipA],
  }
  const built = buildHookVariants(fakeProject, 0, [{ hook: 'Alt hook' }])
  assert.equal(built[0].clip.title, 'Take A · B')
  assert.equal(built[0].diff.singleVariable, true)
  const [animated] = buildHookVariants(fakeProject, 0, [{ graphics: { template: 'kinetic' } }])
  assert.deepEqual(animated.diff.changedVariables, ['hook'])
  assert.equal(animated.clip.graphics?.matchCaptions, false)
  const project = { ...fakeProject, clips: [animated.clip] }
  const [tagged] = buildHookVariants(project, 0, [
    hookVariantSpec.parse({ graphics: { badge: ' PART TWO ' } }),
  ])
  assert.deepEqual(tagged.clip.graphics, { ...animated.clip.graphics, badge: 'PART TWO' })
  assert.equal(animated.clip.graphics?.badge, undefined)
  assert.throws(
    () => buildHookVariants(project, 0, [{ graphics: { badge: 'NEW' }, hookSound: 'ding' }]),
    /MULTIPLE_VARIABLES/,
  )
  assert.equal(hookVariantSpec.safeParse({ graphics: { pace: 1 } }).success, false)
})

test('compare graphic controls as separate variables', () => {
  const callouts: Edit['callouts'] = [
    { at: 2e6, duration: 1e6, text: 'Demo', style: 'stat', position: 'middle' },
  ]
  assert.deepEqual(diffVariants(clipA, { ...clipA, progressBar: true }).changedVariables, [
    'progressBar',
  ])
  assert.deepEqual(diffVariants(clipA, { ...clipA, callouts }).changedVariables, ['callouts'])
  assert.equal(diffVariants(clipA, { ...clipA, callouts, progressBar: true }).singleVariable, false)
  assert.ok(diffVariants(clipA, { ...clipA, callouts: [], progressBar: false }).identical)
})

test('A/B distinguishes active layers, custom sound and source overlap at different speeds', () => {
  const layers: Edit['layers'] = [
    { id: 'badge', kind: 'pointer', start: 0, end: 1e6, x: 20, y: 20 },
  ]
  const audioClips: Edit['audioClips'] = [
    { id: 'sting', at: 1e6, asset: 'a'.repeat(64), offset: 0, duration: 1e6 },
  ]
  const diff = (changes: Partial<Edit>) => diffVariants(clipA, { ...clipA, ...changes })
  assert.deepEqual(diff({ layers }).changedVariables, ['layers'])
  assert.deepEqual(diff({ audioClips }).changedVariables, ['audio'])
  const mixed = diff({ hook: 'New', layers, audioClips })
  assert.deepEqual(mixed.changedVariables, ['hook', 'audio', 'layers'])
  assert.equal(mixed.singleVariable, false)
  assert.ok(
    diff({
      layers: [{ ...layers[0], visible: false }],
      audioClips: [{ ...audioClips[0], muted: true }],
    }).identical,
  )
  assert.equal(
    diff({ start: 4e6, end: 9e6, segments: [{ start: 4e6, end: 9e6, speed: 2 }] }).samePassage,
    false,
  )
})

test('a teaser keeps the existing outgoing sound when a split shifts its segment index', () => {
  const base: Edit = {
    ...clipA,
    segments: [
      { start: 1e6, end: 4e6, speed: 2, joinSound: 'tap' },
      { start: 4e6, end: 6e6 },
    ],
  }
  const project = {
    id: 'p',
    version: 1,
    name: 'P',
    duration: 6e6,
    width: 1280,
    height: 720,
    cues: [],
    clips: [base],
  }
  const [variant] = buildHookVariants(project, 0, [{ teaser: { start: 2e6, end: 3e6 } }])
  assert.deepEqual(variant.diff.changedVariables, ['timing'])
  assert.equal(variant.clip.segments?.[2].joinSound, 'tap')
  const changed = {
    ...base,
    segments: [
      { start: 1e6, end: 4e6, speed: 2 },
      { start: 4e6, end: 6e6 },
    ],
  }
  assert.deepEqual(diffVariants(base, changed).changedVariables, ['audio'])
})

test('opening alternatives preserve the story clock and require explicit creative pairing', () => {
  const base = { ...clipA, hook: '' }
  const p = {
    id: 'p',
    version: 1,
    name: 'p',
    width: 160,
    height: 90,
    duration: 12e6,
    cues: [],
    clips: [base],
  }
  const openingAudio = { start: 7e6, end: 8e6 }
  const openingPicture = { start: 9e6, end: 10e6 }
  const [voice] = buildHookVariants(p, 0, [{ openingAudio }])
  assert.deepEqual(voice.diff.changedVariables, ['audio'])
  assert.deepEqual(voice.clip.sourceAudio, [{ at: 0, ...openingAudio }])
  const both = { openingAudio, openingPicture }
  assert.throws(() => buildHookVariants(p, 0, [both]), /MULTIPLE_VARIABLES/)
  const [creative] = buildHookVariants(p, 0, [hookVariantSpec.parse({ ...both, creative: true })])
  assert.equal(creative.diff.singleVariable, false)
  assert.deepEqual(creative.diff.changedVariables, ['audio', 'timing'])
  assert.deepEqual(creative.clip.segments, [openingPicture, { start: 2e6, end: 6e6 }])
  assert.equal(alignSourceTime(base, creative.clip, 0), undefined)
  assert.equal(alignSourceTime(base, creative.clip, 1e6)?.targetOutUs, 1e6)
  assert.throws(
    () => buildHookVariants(p, 0, [{ ...both, creative: true, hook: 'Extra' }]),
    /MULTIPLE_VARIABLES/,
  )
  assert.throws(
    () => buildHookVariants(p, 0, [{ openingPicture: { start: 3e6, end: 4e6 } }]),
    /INVALID_RANGE/,
  )
  assert.throws(
    () => buildHookVariants(p, 0, [{ openingAudio: { start: 10e6, end: 14e6 } }]),
    /INVALID_RANGE/,
  )
  assert.throws(
    () => buildHookVariants({ ...p, clips: [voice.clip] }, 0, [{ hookSound: 'tap' }]),
    /INACTIVE_HOOK/,
  )
  assert.deepEqual(p.clips, [{ ...clipA, hook: '' }])
})
