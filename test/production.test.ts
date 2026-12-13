import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, stat, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Store } from '../src/server/store.ts'
import { produce, scout } from '../src/server/production.ts'
import { moments } from '../src/moments.ts'
import type { Project } from '../src/model.ts'

const campaign = {
  name: 'Demo',
  briefDate: '2026-01-01',
  minSeconds: 5,
  maxSeconds: 12,
  requireTitle: true,
  requireCaptions: true,
  requireLogo: false,
  audio: 'optional' as const,
  mood: 'calm' as const,
  notes: '',
}
const lines = [
  'Intro. ¿Por qué empezamos por las preguntas difíciles?',
  'Por ejemplo, el cliente conoce la respuesta.',
  'Sponsor. Subscribe to our exclusive weekly newsletter.',
  'Esta experiencia del equipo cambió nuestra estrategia.',
  'En cambio, probar la primera versión costó menos.',
  'Esta experiencia del equipo cambió nuestra estrategia.',
  'En cambio, probar la primera versión costó menos.',
]
const p: Project = {
  id: 'source',
  version: 1,
  name: 'Original',
  duration: 80e6,
  width: 1280,
  height: 720,
  campaign,
  clips: [{ start: 0, end: 12e6, x: 50, position: 20, title: 'Original', hook: '', style: 'gold' }],
  cues: lines.map((text, i) => ({
    start: i * 6e6,
    end: (i + 1) * 6e6,
    text,
    ...(!i ? { wordStarts: text.split(' ').map((_, n) => n * 600000) } : {}),
  })),
}
test('scouting respects marked sentence edges, focus, duration, repeats and saved ranges', () => {
  const result = scout(p, { version: 1, focus: 'dificiles', limit: 3 })
  assert.equal(result.moments.length, 1)
  const first = result.moments[0]
  assert.equal(first.start, 600000)
  assert.equal(first.before, 'Intro.')
  assert(first.text.startsWith('¿Por qué'))
  assert.deepEqual(first.overlaps, [0])
  assert.equal(moments(p, 3, 'dificiles', true).length, 0)
  const picks = moments(p, 8, '', true)
  assert.equal(picks.length, 1)
  assert(!picks[0].text.includes('Sponsor'))
  assert(picks.every((v) => v.end - v.start <= 12e6 && v.end - v.start >= 5e6))
  assert.throws(() => scout(p, { version: 2 }), /CONFLICT/)
  assert.throws(() => scout({ ...p, cues: [] }, { version: 1 }), /EMPTY_TRANSCRIPT/)
  assert.deepEqual(
    moments({ ...p, campaign: { ...campaign, minSeconds: 61, maxSeconds: 120 } }),
    [],
  )
})
test('produce creates an independent project on the same immutable source and queues exactly its cuts', async () => {
  const store = new Store(':memory:')
  const root = await mkdtemp(join(tmpdir(), 'fc-produce-'))
  const original = join(root, p.id + '.video')
  try {
    store.create(p)
    await writeFile(original, 'fixture')
    const first = {
      title: 'A',
      start: 600000,
      end: 12e6,
      hook: 'Opening',
      post: { title: 'Draft', description: 'Interview', hashtags: '#demo' },
    }
    const second = { title: 'B', start: 18e6, end: 30e6 }
    const recipe = {
      name: 'Selection',
      version: 1,
      clips: [first, second],
      render: true,
      autoZoom: true,
    }
    const run = (patch: object) => produce(store, root, p.id, { ...recipe, ...patch })
    await assert.rejects(run({ version: 2 }), /CONFLICT/)
    await assert.rejects(run({ clips: [first, first] }), /OVERLAPPING_CUTS/)
    await assert.rejects(
      run({ clips: [second, { ...second, start: 30e6, end: 42e6 }] }),
      /REPEATED_CUT/,
    )
    await assert.rejects(run({ clips: [{ ...first, end: 999e6 }] }), /INVALID_RANGE/)
    await assert.rejects(run({ clips: [{ ...first, start: 61e6, end: 65e6 }] }), /EMPTY_TRANSCRIPT/)
    await assert.rejects(run({ clips: [{ ...first, holdAt: 200000 }] }), /INVALID_RANGE/)
    assert.deepEqual(await readdir(root), ['source.video'])
    assert.equal(store.jobs().length, 0)
    const result = await run({})
    const fresh = store.read(result.id)
    assert.deepEqual(fresh.derivedFrom, { project: p.id, version: 1 })
    assert.deepEqual(result.flags, [[], ['TITLE']])
    assert.equal(fresh.clips[0].wordWindow, 2)
    assert.deepEqual(fresh.clips[0].post, first.post)
    assert(fresh.clips[1].zoomBeats?.length)
    assert.deepEqual(
      result.jobs.map((j) => [j.index, j.project]),
      [
        [0, result.id],
        [1, result.id],
      ],
    )
    assert.equal((await stat(original)).ino, (await stat(join(root, result.id + '.video'))).ino)
    assert.deepEqual(store.read(p.id), p)
  } finally {
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})
