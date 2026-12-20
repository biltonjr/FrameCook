import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, stat, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Store } from '../src/server/store.ts'
import { produce, scout } from '../src/server/production.ts'
import { activityMap, moments, scoutReport } from '../src/moments.ts'
import { scanMediaSignals } from '../src/server/media.ts'
import { registerOverlay } from '../src/server/overlay.ts'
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
test('scouting respects marked sentence edges, focus, duration, repeats and saved ranges', async () => {
  const result = await scout(p, { version: 1, focus: 'dificiles', limit: 3 })
  assert.equal(result.moments.length, 1)
  const first = result.moments[0]
  assert.equal(first.start, 600000)
  assert.equal(first.before, 'Intro.')
  assert(first.text.startsWith('¿Por qué'))
  assert.ok(first.payoff.length > 0)
  assert.deepEqual(first.overlaps, [0])
  assert.equal(moments(p, 3, 'dificiles', true).length, 0)
  const picks = moments(p, 8, '', true)
  assert.equal(picks.length, 1)
  assert(!picks[0].text.includes('Sponsor'))
  assert(picks.every((v) => v.end - v.start <= 12e6 && v.end - v.start >= 5e6))
  await assert.rejects(scout(p, { version: 2 }), /CONFLICT/)
  await assert.rejects(scout({ ...p, cues: [] }, { version: 1 }), /EMPTY_TRANSCRIPT/)
  assert.deepEqual(
    moments({ ...p, campaign: { ...campaign, minSeconds: 61, maxSeconds: 120 } }),
    [],
  )
  // Multimodal signals enrich candidates and record rejected duplicate ideas.
  const report = scoutReport(p, 8, '', false, {
    cuts: [20e6, 25e6],
    visual: [{ start: 19e6, end: 29e6, score: 24 }],
    audio: [{ start: 20e6, end: 28e6, peak: 85 }],
  })
  const visualMoment = report.moments.find((m) => m.start >= 18e6 && m.end <= 30e6)
  assert.ok(visualMoment?.signals.includes('scene_cut'))
  assert.ok(visualMoment?.signals.includes('visual_activity'))
  assert.ok(visualMoment?.signals.includes('audio_peak'))
  assert.deepEqual(visualMoment?.media?.visualWindow, { start: 19e6, end: 29e6 })
  assert.deepEqual(visualMoment?.media?.audioWindow, { start: 20e6, end: 28e6 })
  assert.ok(report.rejectedDuplicates.some((d) => d.reason === 'DUPLICATE_IDEA'))
})

test('scout expands only declared campaign spellings and keeps literal topic boundaries', () => {
  const source = {
    ...p,
    cues: [
      { start: 0, end: 6e6, text: 'La nueva versión de Frame Cook mejora el sonido.' },
      { start: 18e6, end: 24e6, text: 'Este ejemplo usa SuperFrameCook para editar en C.' },
    ],
  }
  assert.equal(moments(source, 8, 'FrameCook')[0].start, 18e6)
  const branded = {
    ...source,
    campaign: {
      ...campaign,
      vocabulary: [{ term: 'FrameCook', variants: ['Frame Cook'] }, { term: 'C++' }],
    },
  }
  for (const focus of ['framecook', 'Frame Cook']) {
    const picks = moments(branded, 8, focus)
    assert.deepEqual(
      picks.map((m) => m.start),
      [0],
    )
    assert.ok(picks[0].signals.includes('topic'))
  }
  assert.deepEqual(moments(branded, 8, 'C++'), [])
  assert.deepEqual(moments(branded, 8, '!!!'), [])
  assert.deepEqual(moments(branded, 8, '日本語'), [])
})

test('a scout range keeps absolute cue indices and never cuts a sentence to fit', async () => {
  const range = { start: 30e6, end: 42e6 }
  const result = await scout(p, { version: 1, range, focus: 'experiencia' })
  assert.deepEqual(result.range, range)
  assert.deepEqual(
    result.moments.map((m) => [m.first, m.start, m.end]),
    [[5, 30e6, 42e6]],
  )
  const partial = await scout(p, {
    version: 1,
    range: { ...range, start: 31e6 },
    focus: 'experiencia',
  })
  assert.deepEqual(partial.moments, [])
  for (const [start, end] of [
    [-1, 5e6],
    [2e6, 1e6],
    [0, 81e6],
    [0, 1],
    [0.5, 5e6],
  ]) {
    await assert.rejects(
      scout(p, { version: 1, range: { start, end }, multimodal: true }, 'missing'),
      /INVALID_RANGE/,
    )
  }
})

test('scout locates the earliest strongest sample in each channel without inventing a payoff', () => {
  const source = { ...p, duration: 5e6, cues: [], campaign: null }
  const [m] = moments(source, 1, '', false, {
    cuts: [],
    visual: [
      { start: 0, end: 500000, score: 12 },
      { start: 1e6, end: 1.5e6, score: 35 },
      { start: 2e6, end: 2.5e6, score: 35 },
    ],
    audio: [{ start: 4e6, end: 5e6, peak: 86 }],
  })
  assert.deepEqual(m.media, {
    cuts: 0,
    visualPeak: 35,
    audioPeak: 86,
    visualWindow: { start: 1e6, end: 1.5e6 },
    audioWindow: { start: 4e6, end: 5e6 },
  })
  assert.equal(m.payoff, '')
  const [quiet] = moments(source, 1, '', false, { cuts: [1e6, 2e6], visual: [], audio: [] })
  assert.deepEqual(quiet.media, { cuts: 2, visualPeak: 0, audioPeak: 0 })
})

test('activity map spreads leads across the source and keeps tied peaks in order', () => {
  const visual = [
    { start: 4e6, end: 4.5e6, score: 12 },
    { start: 5e6, end: 5.5e6, score: 31 },
    { start: 6e6, end: 6.5e6, score: 31 },
    { start: 11e6, end: 11.5e6, score: 9 },
  ]
  const audio = [{ start: 10e6, end: 11e6, peak: 81 }]
  const map = activityMap({ cuts: [4e6, 5e6, 10e6], visual, audio }, { start: 4e6, end: 13e6 }, 3)
  assert.deepEqual(map, [
    { cutUs: 4e6, visual: visual[1] },
    { cutUs: 10e6, visual: visual[3], audio: audio[0] },
  ])
})

test('scanMediaSignals extracts scene cuts, motion and audio energy from synthetic media', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-signals-'))
  try {
    const file = join(dir, 'media.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=160x90:r=10:d=2',
      '-f',
      'lavfi',
      '-i',
      'color=white:s=160x90:r=10:d=2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=4',
      '-filter_complex',
      '[0:v][1:v]concat=n=2:v=1:a=0[v]',
      '-map',
      '[v]',
      '-map',
      '2:a',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      file,
    ])
    const signals = await scanMediaSignals(file, 4e6)
    assert.ok(signals.cuts.length >= 1)
    assert.ok(signals.visual.length >= 1)
    assert.ok(signals.audio.length >= 1)
    const result = await scout(
      { ...p, campaign: null, cues: [], duration: 4e6 },
      { version: 1, multimodal: true },
      file,
    )
    assert.ok(result.moments.some((m) => m.uncaptioned))
    assert.equal(result.coverage?.videoUs, 4e6)
    const range = { start: 1e6, end: 3e6 }
    const section = await scout(
      { ...p, campaign: null, cues: [], duration: 4e6 },
      { version: 1, multimodal: true, range },
      file,
    )
    assert.deepEqual(section.coverage, { videoUs: 2e6, audioUs: 2e6 })
    assert.deepEqual(
      section.moments.map((m) => [m.start, m.end]),
      [[1e6, 3e6]],
    )
    assert.equal(section.moments[0].media?.visualWindow?.start, 2e6)
    const spoken = await scout(
      { ...p, duration: 4e6, cues: [{ start: 0, end: 4e6, text: 'Wait.' }] },
      { version: 1, multimodal: true, limit: 1 },
      file,
    )
    assert.deepEqual(spoken.moments, [])
    assert.equal(spoken.activity?.[0].visual?.start, 2e6)
    assert.equal(spoken.activity?.[0].cutUs, 2e6)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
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
    assert.equal(fresh.clips[0].captionTheme, 'highlight')
    assert.equal(result.captionChecks[0]?.activeBackground, true)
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

test('review and production use retained segments, including interleaved cuts', async () => {
  const { review } = await import('../src/review.ts')
  const store = new Store(':memory:')
  const root = await mkdtemp(join(tmpdir(), 'fc-gaps-'))
  try {
    const range = (a: number, b: number) => ({ start: a * 1e6, end: b * 1e6 })
    const a = { ...p.clips[0], ...range(0, 18), segments: [range(0, 6), range(12, 18)] }
    const b = { ...p.clips[0], ...range(6, 12) }
    const source = { ...p, clips: [a, b] }
    store.create(source)
    await writeFile(join(root, p.id + '.video'), 'fixture')
    const run = (clips: Project['clips']) =>
      produce(store, root, p.id, { version: 1, name: 'Segments', clips })
    assert.deepEqual(review(source, 0).related, [])
    assert.ok((await run([a, b])).id)
    await assert.rejects(run([a, { ...b, end: 13e6 }]), /OVERLAPPING_CUTS/)
    const repeated = { ...a, ...range(18, 42), segments: [range(36, 42), range(18, 24)] }
    await assert.rejects(run([repeated, { ...b, ...range(24, 36) }]), /REPEATED_CUT/)
  } finally {
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('action in a long cue gap is independently selectable without manufacturing dialogue', async () => {
  const project = { ...p, duration: 24e6, cues: [p.cues[0], p.cues[3]] }
  const media = { cuts: [10e6, 12e6], visual: [{ start: 9e6, end: 10e6, score: 42 }], audio: [] }
  const picks = moments(project, 8, '', false, media)
  const action = picks.find((m) => m.uncaptioned)!
  assert.deepEqual(
    [action.start, action.end, action.text, action.first, action.last],
    [6e6, 18e6, '', null, null],
  )
  assert.ok(!moments(project, 8, 'preguntas', false, media).some((m) => m.uncaptioned))
  assert.ok(!moments(project, 8, '', true, media).some((m) => m.uncaptioned))
  assert.deepEqual(
    moments({ ...project, cues: [] }, 8, '', false, { cuts: [], visual: [], audio: [] }),
    [],
  )
  const store = new Store(':memory:')
  const root = await mkdtemp(join(tmpdir(), 'fc-action-'))
  try {
    store.create(project)
    await writeFile(join(root, p.id + '.video'), 'fixture')
    const result = await produce(store, root, p.id, {
      version: 1,
      name: 'Action',
      allowUncaptioned: true,
      clips: [{ start: action.start, end: action.end, title: 'Action' }],
    })
    assert.ok(result.flags[0].includes('CAPTIONS'))
  } finally {
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('scan preserves absolute timestamps beyond the old audio and video limits', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-long-signals-'))
  try {
    const file = join(dir, 'long.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      "color=black:s=32x24:r=2:d=1803,drawbox=color=white:t=fill:enable='gte(t,1801)'",
      '-f',
      'lavfi',
      '-i',
      'sine=sample_rate=8000:duration=304',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      file,
    ])
    const evidence = await scanMediaSignals(file, 1803e6)
    assert.ok(evidence.audio.some((w) => w.start >= 300e6))
    assert.ok(evidence.visual.some((w) => w.start === 1801e6))
    assert.ok(evidence.cuts.includes(1801e6))
    assert.ok(evidence.coverage!.audioUs < 305e6)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('produce preserves brandOverlay and caption position when campaign requires a logo', async () => {
  const store = new Store(':memory:')
  const root = await mkdtemp(join(tmpdir(), 'fc-brand-'))
  try {
    const brandPng = join(root, 'brand.png')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=white@0.2:s=1080x1920,format=rgba',
      '-frames:v',
      '1',
      brandPng,
    ])
    const { overlay: brandHash } = await registerOverlay(brandPng, root)
    const branded = {
      ...p,
      campaign: { ...campaign, requireLogo: true, logo: brandHash },
    }
    store.create(branded)
    await writeFile(join(root, p.id + '.video'), 'fixture')
    const result = await produce(store, root, p.id, {
      version: 1,
      name: 'Branded cut',
      clips: [
        {
          start: 0,
          end: 10e6,
          title: 'With brand',
          hook: 'What changes?',
          position: 31,
          brandOverlay: brandHash,
        },
      ],
    })
    const fresh = store.read(result.id)
    assert.deepEqual(result.flags, [[]])
    assert.equal(fresh.clips[0].brandOverlay, brandHash)
    assert.equal(fresh.clips[0].overlay, undefined)
    assert.equal(fresh.clips[0].captionBand, undefined)
    assert.equal(fresh.clips[0].position, 31)
  } finally {
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})
