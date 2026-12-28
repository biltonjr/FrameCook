import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { link, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { previews, renderVersion } from '../src/server/preview.ts'
import { application } from '../src/server/app.ts'

const run = promisify(execFile)

test('agents can inspect and revise an unsaved reorder without creating a revision or job', async () => {
  // The montage API checks disk space. /tmp can be a small RAM disk.
  const root = await mkdtemp(join(process.cwd(), '.framecook-smoke-cli-'))
  const { app, store } = application(root, 0)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const addr = server.address()
    assert(addr && typeof addr === 'object')
    const env = {
      ...process.env,
      PORT: String(addr.port),
      FRAMECOOK_HOME: root,
      FRAMECOOK_CPU: '1',
    }
    async function fc(...args: string[]) {
      const { stdout } = await run(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
        env,
      })
      return JSON.parse(stdout)
    }
    const caps = await fc('capabilities')
    assert.equal(typeof caps.runtime.motion, 'boolean')
    const catalog = await fc('capabilities', 'creative')
    assert.equal(catalog.cuts, undefined)
    assert.ok(catalog.topics.includes('motion'))
    const motion = await fc('capabilities', 'motion')
    assert.deepEqual(motion.motion.templates, caps.layers.templates)
    assert.deepEqual(motion.runtime, caps.runtime)
    assert.equal(motion.captions, undefined)
    await assert.rejects(fc('capabilities', 'motion', 'extra'), /INVALID_ARGUMENT/)
    for (const dep of ['motion', 'tracker'])
      assert.equal(
        catalog.options.find((item: { requires?: string }) => item.requires === dep).ready,
        caps.runtime[dep],
      )
    await assert.rejects(fc('capabilities', 'unknown'), /INVALID_ARGUMENT/)
    assert.ok(caps.cuts.joinSounds.includes('chime'))
    const id = randomUUID()
    const source = join(root, id + '.video')
    await run('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=320x180:r=30:d=3,drawbox=c=blue:t=fill:enable=gte(t\\,1.5)',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=700:duration=3',
      '-c:v',
      'libx264',
      '-f',
      'mp4',
      source,
    ])
    const p = store.create({
      id,
      version: 1,
      name: 'Demo',
      duration: 3e6,
      width: 320,
      height: 180,
      cues: [],
      clips: [{ title: 'Demo', hook: '', start: 0, end: 3e6, style: 'off', position: 16, x: 50 }],
    })
    assert.equal(caps.montage.maxTakes, 32)
    assert.match(caps.montage.command, /compose/)
    const health = await fc('status', '--compact')
    assert.equal(health.projectCount, 1)
    assert.deepEqual(health.activeJobs, [])
    assert.equal(health.projects, undefined)
    assert.equal(health.pendingDecisions, undefined)
    assert.deepEqual(health.capabilities, caps.runtime)
    const take = await fc('listen', id, '--range=500000:2000000')
    assert.equal(take.start, 500000)
    const duration = await run('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      take.file,
    ])
    assert.ok(Math.abs(Number(duration.stdout) - 1.5) < 0.1)
    await assert.rejects(fc('listen', id, '--range=0:4000000'), /INVALID_RANGE/)
    const scan = await fc('scout', p.id, '--range=500000:2500000', '4', '--multimodal')
    assert.deepEqual(scan.range, { start: 500000, end: 2500000 })
    assert.equal(scan.coverage.videoUs, 2000000)
    await assert.rejects(fc('scout', p.id, '--range=1:2:3'), /INVALID_RANGE/)
    const scene = await fc('scene', p.id, '1000000', '2000000', '3')
    assert.equal(scene.frames[1].sourceUs, 1500000)
    assert.equal(scene.first, null)
    assert.equal(scene.url, `http://127.0.0.1:${addr.port}/api/projects/${id}/video#t=1,2`)
    const playback = await fetch(scene.url, { headers: { Range: 'bytes=0-15' } })
    assert.equal(playback.status, 206)
    assert.equal((await playback.arrayBuffer()).byteLength, 16)
    assert.equal(scene.version, p.version)
    assert.deepEqual(store.read(p.id), p)
    await assert.rejects(fc('scene', p.id, '0', '4000000'), /INVALID_RANGE/)
    const { asset } = await fc('cutaway', source)
    const file = join(root, 'draft.json')
    const clip = {
      ...p.clips[0],
      layout: 'split' as const,
      zoomBeats: [{ at: 0, duration: 800000, amount: 8 }],
      start: 0,
      end: 2500000,
      segments: [
        { start: 1500000, end: 2500000, joinSound: 'air' as const },
        { start: 0, end: 1000000 },
      ],
      hook: 'Test',
      inserts: [{ asset, at: 1700000, duration: 600000, mode: 'card', offset: 0 }],
    }
    const draft = { version: p.version, clip }
    await writeFile(file, JSON.stringify(draft))
    assert.ok(caps.styles.includes('Podcast'))
    const tide = await fc('style', p.id, '0', 'tide', file, '--captions')
    assert.equal(tide.clip.wordWindow, 2)
    assert.equal(tide.clip.captionTheme, 'highlight')
    assert.equal(tide.clip.highlightColor, '#73e4d3')
    assert.deepEqual(tide.clip.segments, clip.segments)
    await assert.rejects(fc('style', p.id, '0', 'tide', '--full', '--captions'), /INVALID_STYLE/)
    const look = await fc('style', p.id, '0', 'Podcast', file)
    assert.equal(look.version, p.version)
    assert.equal(look.clip.style, 'off')
    assert.equal(look.clip.graphics.template, 'marker')
    assert.equal(look.clip.hookSound, undefined)
    assert.deepEqual(look.clip.segments, clip.segments)
    const variant = join(root, 'variant.json')
    await writeFile(
      variant,
      JSON.stringify({ ...look, cues: [{ start: 0, end: 1e6, text: 'First' }] }),
    )
    const full = await fc('style', p.id, '0', 'podcast', variant, '--full')
    assert.equal(full.clip.hookSound, 'tap')
    assert.deepEqual(full.clip.zoomBeats, clip.zoomBeats)
    assert.equal(full.cues[0].text, 'First')
    await writeFile(variant, JSON.stringify(full))
    assert.equal((await fc('review', p.id, '0', variant)).openingTitle.soundAt, 40000)
    await assert.rejects(fc('style', p.id, '0', 'missing'), /INVALID_STYLE/)
    const summary = await fc('story', p.id, '0', file)
    assert.equal(summary.hook, 'Test')
    assert.equal(summary.firstLine, null)
    assert.deepEqual(summary.beats, [])
    assert.equal(summary.platformPosts, undefined)
    assert.equal(summary.segments[1].outStart, 1000000)
    const report = await fc('review', p.id, '0', file)
    assert.equal(report.duration, 2000000)
    const compact = await fc('review', p.id, '0', file, '--compact')
    assert.deepEqual(compact.warnings, report.plan.warnings)
    assert.deepEqual(compact.flags, report.flags)
    assert.equal(compact.platformPosts, undefined)
    assert.equal(compact.opening, undefined)
    assert.ok(JSON.stringify(compact).length < JSON.stringify(report).length / 2)
    assert.equal((await fc('review', p.id, '0', '--compact')).duration, 3e6)
    const sheet = await fc('spot', p.id, '0', file)
    assert.deepEqual(sheet.joins[0].soundIndices, [0])
    assert.equal(sheet.sounds[0].endUs, 1100000)
    assert.deepEqual((await fc('spot', p.id, '0')).joins, [])
    assert.ok(report.plan.warnings.some((w: { code: string }) => w.code === 'POSSIBLE_OVERLAP'))
    clip.hook = ''
    await writeFile(file, JSON.stringify(draft))
    const preview = await fc('preview-frames', p.id, '0', file)
    const heard = await fc('listen', p.id, '0', file)
    assert.equal(heard.timebase, 'clip microseconds')
    assert.equal(heard.review, undefined)
    assert.match(heard.file, /speech.mp3$/)
    assert.equal(preview.review.hook, '')
    assert.deepEqual(preview.review.plan.warnings, [])
    assert.equal(preview.omitted, 0)
    const brief = await fc('preview-frames', p.id, '0', '--compact', file)
    assert.deepEqual(brief.frames, preview.frames)
    assert.equal(brief.review.plan, undefined)
    assert.deepEqual(brief.review.warnings, preview.review.plan.warnings)
    async function color(reason: string, y: number) {
      const frame = preview.frames.find((f: { reasons: string[] }) => f.reasons.includes(reason))
      assert.ok(frame, reason)
      const { stdout } = await run(
        'ffmpeg',
        [
          '-v',
          'error',
          '-i',
          frame.file,
          '-vf',
          'crop=2:2:216:' + y,
          '-frames:v',
          '1',
          '-pix_fmt',
          'rgb24',
          '-f',
          'rawvideo',
          '-',
        ],
        { encoding: 'buffer' },
      )
      return stdout[0] > stdout[2] ? 'red' : 'blue'
    }
    assert.equal(await color('insert active', 180), 'red')
    assert.equal(await color('before cut', 450), 'blue')
    assert.equal(await color('sound start', 450), 'blue')
    assert.equal(await color('sound end', 450), 'red')
    assert.equal(await color('cut', 450), 'red')
    assert.equal(await color('after cut', 450), 'red')
    const result = await fetch(preview.url)
    assert.equal(result.status, 200)
    assert.ok((await result.arrayBuffer()).byteLength)
    const directed = {
      ...clip,
      inserts: [{ ...clip.inserts[0], mode: 'full' }],
      direction: {
        intent: 'Recognize the color switch',
        check: 'Can we see the blue frame?',
        steps: [
          { role: 'setup', visual: { at: 1900000, description: 'Blue' }, why: 'Show baseline' },
          { role: 'payoff', visual: { at: 200000, description: 'Red' }, why: 'Show change' },
        ],
      },
    }
    await writeFile(file, JSON.stringify({ ...draft, clip: directed }))
    const planned = await fc('story', p.id, '0', file)
    assert.equal(planned.warnings[0].outputUs, 400000)
    const inspected = await fc('preview-frames', p.id, '0', file)
    assert.ok(
      inspected.frames.some(
        (f: { reasons: string[]; outputUs: number }) =>
          f.reasons.includes('COVERED_VISUAL_BEAT') && f.outputUs === 400000,
      ),
    )
    assert.deepEqual(store.read(p.id), p)
    assert.deepEqual(store.jobs(), [])
    await writeFile(file, JSON.stringify({ ...draft, version: p.version + 1 }))
    await assert.rejects(fc('style', p.id, '0', 'Podcast', file), /CONFLICT/)
    await assert.rejects(fc('story', p.id, '0', file), /CONFLICT/)
    await assert.rejects(fc('spot', p.id, '0', file), /CONFLICT/)
    await assert.rejects(fc('preview', p.id, '0', file), /CONFLICT/)

    // Reusing a pre-fix export here would silently remove the upper camera move.
    store.change(id, { version: 1, clips: [clip] })
    const job = store.enqueue(id, 2, 0)
    const folder = join(root, 'exports', job.id)
    await mkdir(folder, { recursive: true })
    await link(source, join(folder, 'clip.mp4'))
    store.record({ ...job, status: 'done' })
    const service = previews(root, store)
    const prepare = () =>
      service.prepare(id, { version: 2, index: 0, clip, cues: [] }, new AbortController().signal)
    assert.equal(await prepare(), new URL(preview.url).pathname)
    store.record({ ...job, status: 'done', renderVersion })
    const savedAudio = await fc('listen', job.id)
    assert.equal(savedAudio.version, job.version)
    assert.equal(savedAudio.job, job.id)
    assert.equal(await prepare(), '/api/jobs/' + job.id + '/clip.mp4')

    const picture = [{ project: id, version: 1, start: 0, end: 1e6 }]
    await writeFile(file, JSON.stringify({ name: 'One take', picture }))
    const composed = await fc('compose', file, '--compact')
    const savedSummary = {
      id: composed.project.id,
      version: 1,
      duration: 1e6,
      clipCount: 1,
      cueCount: 0,
    }
    assert.deepEqual(composed, { project: savedSummary, cache: { hits: 0, total: 1 } })
    const original = await fc('get', savedSummary.id)
    assert.deepEqual(original.montage.picture, picture)
    await writeFile(file, JSON.stringify({ version: 1, clips: original.clips }))
    await assert.rejects(fc('edit', savedSummary.id, file, file), /INVALID_ARGUMENT/)
    await assert.rejects(fc('edit', savedSummary.id, file, '--typo'), /Unknown option/)
    assert.deepEqual(await fc('edit', savedSummary.id, '--compact', file), {
      ...savedSummary,
      version: 2,
    })
    await assert.rejects(fc('edit', savedSummary.id, file, '--compact'), /CONFLICT/)
    await writeFile(file, JSON.stringify({ version: 2, clips: original.clips }))
    assert.deepEqual((await fc('edit', savedSummary.id, file)).clips, original.clips)
  } finally {
    server.close()
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})
