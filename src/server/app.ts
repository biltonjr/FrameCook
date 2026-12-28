import { libraryId } from './scenes.ts'
import { mediaCache } from './cache.ts'
import { compose } from './montage.ts'
import { spokenCaptions } from '../caption-presets.ts'
import { importInsert, insertFile } from './cutaways.ts'
import { audioFile, importAudio, listAudio } from './audio.ts'
import { importMotionAsset, listMotionAssets, motionPreviewFile } from './motion-assets.ts'
import { motionReady } from './graphics.ts'
import { brief, direct } from '../direction.ts'
import { archivedNote, handoff, saveHandoff } from './handoff.ts'
import { reading } from './reading.ts'
import { directDraft, produce, scout } from './production.ts'
import { deliveries } from './delivery.ts'
import { batch, decide, queueBatch } from './batch.ts'
import { importMusic, listMusic, activity, trackFile } from './music.ts'
import { moods, maxMusicDuration } from '../music.ts'
import { leadPlan, reorder } from '../lead.ts'
import { assemble } from './lead.ts'
import { loadOverlay } from './overlay.ts'
import { importPanel, listPanels, loadPanel } from './panels.ts'
import { panelFileLimit } from '../panels.ts'
import { inspect, trackObject } from './vision.ts'
import { inspectOnScreenText } from './ocr.ts'
import { analyzeSpeakers } from './speakers.ts'
import { trackTargetSchema } from '../tracking.ts'
import { edit, patch } from './store.ts'
import express, { type ErrorRequestHandler, type Response } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { mkdirSync, statfsSync } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { Store } from './store.ts'
import { previews, renderVersion } from './preview.ts'
import { ensureProxy, proxyPath, proxyStatus } from './proxy.ts'
import { serviceStatus } from './status.ts'
import { render, probe, waveform, detectEmbeddedText, detectSilences } from './media.ts'
import { clipSegments, tightenPauses } from '../segments.ts'
import { buildHookVariants, hookLabRequest } from '../hooklab.ts'
import {
  outcomeNiches,
  outcomePlatforms,
  outcomeTestedVariables,
  summarizeOutcomes,
} from '../outcomes.ts'
import { libraryInsights } from './insights.ts'
import { parseCaptions } from '../captions.ts'
import type { Job } from '../model.ts'

export function application(home: string, port: number) {
  const root = resolve(home)
  const incoming = join(root, 'incoming')
  mkdirSync(incoming, { recursive: true, mode: 0o700 })
  const store = new Store(join(root, 'projects.sqlite'))
  const startedAt = Date.now()
  const app = express()
  const limit = Number(process.env.FRAMECOOK_CACHE_MB ?? 4096)
  const cache = mediaCache(
    root,
    (Number.isSafeInteger(limit) && limit > 0 ? limit : 4096) * 1024 ** 2,
  )
  const clients = new Set<Response>()
  const source = (id: string) => join(root, id + '.video')
  const output = (id: string) => join(root, 'exports', id)
  const signal = (event: string) => {
    for (const c of clients) c.write('data: ' + event + '\n\n')
  }
  let busy = false
  async function next() {
    if (busy) return
    const job = store
      .jobs()
      .reverse()
      .find((j) => j.status === 'waiting')
    if (!job) return
    busy = true
    const update = (changes: Partial<Job>) => {
      Object.assign(job, changes)
      store.record(job)
      signal('jobs')
    }
    try {
      update({ status: 'running' })
      const p = store.read(job.project, job.version)
      let metrics: Job['metrics']
      const encoder = await cache.use(() =>
        render(
          source(p.id),
          output(job.id),
          p.clips[job.index],
          p.cues,
          (n) => {
            if (n !== job.progress) update({ progress: n })
          },
          root,
          (motion) => update({ motion }),
          (m) => {
            metrics = m
          },
        ),
      )
      update({ status: 'done', progress: 100, encoder, metrics, renderVersion })
    } catch (e) {
      console.error(e)
      const code = e instanceof Error ? e.message : ''
      update({
        status: 'failed',
        error: ['MOTION_UNAVAILABLE', 'MOTION_FAILED', 'STALE_DIRECTION'].includes(code)
          ? code
          : 'RENDER_FAILED',
      })
    } finally {
      busy = false
      setImmediate(next)
    }
  }
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    const host = req.get('host')
    const origin = req.get('origin')
    if (
      ![
        'localhost:' + (port || req.socket.localPort),
        '127.0.0.1:' + (port || req.socket.localPort),
      ].includes(host || '') ||
      (origin && origin !== 'http://' + host) ||
      req.get('sec-fetch-site') === 'cross-site'
    ) {
      res.sendStatus(403)
      return
    }
    res.set('X-Content-Type-Options', 'nosniff')
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'",
    )
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.use(express.json({ limit: '10mb' }))
  app.get('/api/overlays/:id', async (req, res) => {
    res.type('image/png').send(await loadOverlay(root, req.params.id))
  })
  app.get('/api/cutaways/:id', (req, res) =>
    res.type('video/mp4').sendFile(insertFile(root, req.params.id), { dotfiles: 'allow' }),
  )
  app.get('/api/panels', async (_, res) => res.json(await listPanels(root)))
  app.get('/api/panels/:id', async (req, res) =>
    res.type('image/png').send(await loadPanel(root, req.params.id)),
  )
  app.post(
    '/api/panels',
    multer({
      dest: incoming,
      limits: { fileSize: panelFileLimit + 5 * 1024 ** 2, files: 1, fields: 1 },
    }).single('media'),
    async (req, res) => {
      if (!req.file) throw Error('INVALID_MEDIA')
      try {
        const supplied =
          typeof req.body?.name === 'string' && req.body.name.trim()
            ? req.body.name.trim()
            : Buffer.from(req.file.originalname, 'latin1')
                .toString()
                .replace(/\.[^.]*$/, '')
        res.status(201).json(await importPanel(root, req.file.path, supplied))
      } finally {
        await rm(req.file.path, { force: true })
      }
    },
  )
  app.post(
    '/api/cutaways',
    multer({ dest: incoming, limits: { fileSize: 100 * 1024 ** 2, files: 1, fields: 0 } }).single(
      'media',
    ),
    async (req, res) => {
      if (!req.file) throw Error('INVALID_MEDIA')
      try {
        res.status(201).json(await importInsert(root, req.file.path))
      } finally {
        await rm(req.file.path, { force: true })
      }
    },
  )
  app.get('/api/motion-assets', async (_, res) => res.json(await listMotionAssets(root)))
  app.get('/api/motion-assets/:id/preview', (req, res) =>
    res.type('video/webm').sendFile(motionPreviewFile(root, req.params.id), { dotfiles: 'allow' }),
  )
  app.post(
    '/api/motion-assets',
    multer({ dest: incoming, limits: { fileSize: 100 * 1024 ** 2, files: 1, fields: 1 } }).single(
      'media',
    ),
    async (req, res) => {
      if (!req.file) throw Error('INVALID_MEDIA')
      try {
        const supplied =
          typeof req.body?.name === 'string' && req.body.name.trim()
            ? req.body.name.trim()
            : Buffer.from(req.file.originalname, 'latin1')
                .toString()
                .replace(/\.[^.]*$/, '')
        res.status(201).json(await importMotionAsset(root, req.file.path, supplied))
      } finally {
        await rm(req.file.path, { force: true })
      }
    },
  )
  app.get('/api/motion', (_, res) => res.json({ ready: motionReady(), library: libraryId(root) }))
  app.get('/api/status', (req, res) =>
    res.json(serviceStatus(store, root, startedAt, req.query.compact === '1')),
  )
  app.get('/api/music', async (_, res) => res.json(await listMusic(root)))
  app.get('/api/music/:id', (req, res) =>
    res.type('audio/wav').sendFile(trackFile(root, req.params.id), { dotfiles: 'allow' }),
  )
  app.get('/api/audio', async (_, res) => res.json(await listAudio(root)))
  app.get('/api/audio/:id', (req, res) =>
    res.type('audio/wav').sendFile(audioFile(root, req.params.id), { dotfiles: 'allow' }),
  )
  app.post(
    '/api/audio',
    multer({ dest: incoming, limits: { fileSize: 50 * 1024 * 1024, files: 1, fields: 0 } }).single(
      'audio',
    ),
    async (req, res) => {
      const file = req.file
      if (!file) throw Error('INVALID_AUDIO')
      try {
        const name = Buffer.from(file.originalname, 'latin1')
          .toString()
          .replace(/\.[^.]*$/, '')
        res.status(201).json(await importAudio(root, file.path, name))
      } finally {
        await rm(file.path, { force: true })
      }
    },
  )
  app.post(
    '/api/music',
    multer({ dest: incoming, limits: { fileSize: 100 * 1024 * 1024, files: 1, fields: 1 } }).single(
      'audio',
    ),
    async (req, res) => {
      const file = req.file
      if (!file) throw Error('INVALID_MUSIC')
      try {
        const mood = z.enum(moods).default('neutral').parse(req.body.mood)
        const name = Buffer.from(file.originalname, 'latin1')
          .toString()
          .replace(/\.[^.]*$/, '')
        res.status(201).json(await importMusic(root, file.path, name, mood))
      } finally {
        await rm(file.path, { force: true })
      }
    },
  )
  app.get('/api/projects/:id/activity', async (req, res) => {
    const p = store.read(req.params.id)
    const { start, end } = z
      .object({
        start: z.coerce.number().int().nonnegative(),
        end: z.coerce.number().int().positive(),
      })
      .parse(req.query)
    if (end <= start || end > p.duration || end - start > maxMusicDuration)
      throw Error('INVALID_RANGE')
    res.json(await activity(source(p.id), start, end).catch(() => []))
  })
  app.get('/api/events', (req, res) => {
    res.set('Content-Type', 'text/event-stream')
    res.flushHeaders()
    res.write('data: jobs\n\n')
    clients.add(res)
    res.on('close', () => clients.delete(res))
  })
  app.get('/api/projects', (_req, res) => res.json(store.list()))
  app.post(
    '/api/projects',
    (req, res, next) => {
      const { bsize, bavail } = statfsSync(root)
      const max = bsize * bavail - 5 * 1024 ** 3
      if (max < 1) {
        res.status(507).json({ error: 'LOW_SPACE' })
        return
      }
      multer({ dest: incoming, limits: { fileSize: max, files: 1, fields: 1 } }).single('video')(
        req,
        res,
        next,
      )
    },
    async (req, res) => {
      if (!req.file) throw Error('INVALID_MEDIA')
      const f = req.file,
        id = randomUUID()
      try {
        const { width, height, duration, codec } = await probe(f.path).catch(() => {
          throw Error('INVALID_MEDIA')
        })
        if (!['h264', 'vp8', 'vp9', 'av1'].includes(codec)) throw Error('INVALID_MEDIA')
        await rename(f.path, source(id))
        const name =
          Buffer.from(f.originalname, 'latin1')
            .toString()
            .replace(/\.[^.]*$/, '')
            .slice(0, 120) || 'Video'
        const p = store.create({
          id,
          container: ['vp8', 'vp9'].includes(codec) ? 'webm' : 'mp4',
          version: 1,
          name,
          width,
          height,
          duration,
          cues: [],
          clips: [
            {
              title: name,
              start: 0,
              end: Math.min(duration, 30e6),
              x: 50,
              ...spokenCaptions,
              position: 22,
              hook: '',
            },
          ],
        })
        signal('project ' + id)
        res.status(201).json(p)
      } finally {
        await rm(f.path, { force: true })
      }
    },
  )
  app.get('/api/projects/:id', (req, res) => {
    const v = req.query.version
    res.json(store.read(req.params.id, v ? z.coerce.number().int().positive().parse(v) : undefined))
  })
  app.get('/api/projects/:id/brief', (req, res) => {
    const p = store.read(req.params.id)
    const i = z.coerce.number().int().nonnegative().parse(req.query.index)
    res
      .attachment('framecook-' + p.id.slice(0, 8) + '-v' + p.version + '-' + i + '.json')
      .json(brief(p, i))
  })
  app.post('/api/projects/:id/direct', async (req, res) => {
    const result = await directDraft(store, root, req.params.id, req.body)
    signal('project ' + result.id)
    res.status(201).json(result)
  })
  app.get('/api/projects/:id/handoff', (req, res) => {
    res.json(handoff(store, req.params.id))
  })
  app.get('/api/projects/:id/handoff/:sequence', (req, res) => {
    const sequence = z.coerce.number().int().positive().parse(req.params.sequence)
    res.json(archivedNote(store, req.params.id, sequence))
  })
  app.post('/api/projects/:id/handoff', (req, res) => {
    res.status(201).json(saveHandoff(store, req.params.id, req.body))
  })
  app.get('/api/projects/:id/reading', (req, res) => {
    const offset = z.string().regex(/^\d+$/).transform(Number)
    const query = z
      .union([
        z.object({ block: z.union([z.literal('next'), offset]) }).strict(),
        z.object({ notes: offset }).strict(),
        z.object({}).strict(),
      ])
      .parse(req.query)
    const current = reading(store, store.read(req.params.id))
    if ('notes' in query) res.json(current.page(query.notes))
    else if ('block' in query && query.block !== 'next') res.json(current.block(query.block))
    else if ('block' in query && current.status.next) res.json(current.block())
    else res.json(current.status)
  })
  app.post('/api/projects/:id/reading/:action', (req, res) => {
    const action = z.enum(['save', 'synthesize']).parse(req.params.action)
    const p = store.read(req.params.id)
    reading(store, p)[action](req.body)
    res.json(reading(store, p).status)
  })
  app.post('/api/projects/:id/scout', async (req, res) => {
    const p = store.read(req.params.id)
    res.json(await scout(p, req.body, source(p.id)))
  })
  app.post('/api/projects/:id/produce', async (req, res) => {
    const result = await produce(store, root, req.params.id, req.body)
    signal('project ' + result.id)
    if (result.jobs.length) {
      signal('jobs')
      setImmediate(next)
    }
    res.status(201).json(result)
  })
  app.get('/api/cache', async (_req, res) => {
    res.json(await cache.report())
  })
  app.post('/api/cache/trim', async (req, res) => {
    const { limitMB } = z
      .strictObject({ limitMB: z.number().int().min(0).max(1048576) })
      .parse(req.body)
    res.json(await cache.trim(limitMB * 1024 ** 2))
  })
  let assembling = false
  app.post('/api/montages', async (req, res) => {
    if (assembling) throw Error('LEAD_BUSY')
    const { bsize, bavail } = statfsSync(root)
    if (bsize * bavail < 5 * 1024 ** 3) throw Error('LOW_SPACE')
    assembling = true
    try {
      const result = await cache.use(() => compose(root, store, req.body))
      signal('project ' + result.project.id)
      res.status(201).json(result)
    } finally {
      assembling = false
    }
  })
  app.post('/api/projects/:id/lead', async (req, res) => {
    const data = z
      .object({
        version: z.number().int().positive(),
        index: z.number().int().nonnegative(),
        first: z.number().int().nonnegative(),
        last: z.number().int().nonnegative(),
      })
      .parse(req.body)
    const p = store.read(req.params.id)
    if (p.version !== data.version) throw Error('CONFLICT')
    const c = p.clips[data.index]
    const parts = c && leadPlan(c, p.cues, data.first, data.last)
    if (!parts) throw Error('INVALID_LEAD')
    if (assembling) throw Error('LEAD_BUSY')
    const { bsize, bavail } = statfsSync(root)
    if (bsize * bavail < 5 * 1024 ** 3) throw Error('LOW_SPACE')
    const { pins, ...timeline } = direct(c, p.cues).edit
    const draft = reorder(timeline, p.cues, parts)
    const id = randomUUID()
    assembling = true
    try {
      const { width, height, duration } = await assemble(source(p.id), source(id), parts)
      const result = store.create({
        id,
        name: c.title.slice(0, 105) + ' · B',
        version: 1,
        width,
        height,
        duration,
        container: 'mp4',
        clips: [draft.clip],
        cues: draft.cues,
        campaign: p.campaign,
        origin: { project: p.id, version: p.version, index: data.index, parts },
      })
      signal('project ' + id)
      res.status(201).json(result)
    } catch (error) {
      await rm(source(id), { force: true })
      throw error
    } finally {
      assembling = false
    }
  })
  app.post('/api/projects/:id/tighten', async (req, res) => {
    const p = store.read(req.params.id)
    const { version, index, minPauseMs, padMs } = z
      .object({
        version: z.number().int().positive(),
        index: z.number().int().nonnegative(),
        minPauseMs: z.number().int().min(300).max(5000).optional(),
        padMs: z.number().int().min(40).max(500).optional(),
      })
      .parse(req.body)
    if (version !== p.version) throw Error('CONFLICT')
    const clip = p.clips[index]
    if (!clip) throw Error('INVALID_CLIP')
    const segs = clipSegments(clip)
    const silences = []
    for (const s of segs) {
      if (s.end - s.start > 300e6) throw Error('INVALID_RANGE')
      silences.push(
        ...(await detectSilences(source(p.id), s.start, s.end, {
          minSeconds: Math.min(0.45, (minPauseMs ?? 650) / 1000),
        })),
      )
    }
    const proposal = tightenPauses(clip, p.cues, silences, {
      minPauseUs: minPauseMs !== undefined ? minPauseMs * 1000 : undefined,
      padUs: padMs !== undefined ? padMs * 1000 : undefined,
    })
    res.json({ version: p.version, index, timebase: 'source microseconds', ...proposal })
  })
  app.post('/api/projects/:id/embedded-text', async (req, res) => {
    const p = store.read(req.params.id)
    const { start, end } = z
      .object({
        start: z.number().int().nonnegative(),
        end: z.number().int().positive(),
      })
      .parse(req.body)
    if (end <= start || end > p.duration || end - start > 120e6) throw Error('INVALID_RANGE')
    res.json(await detectEmbeddedText(source(p.id), start, end))
  })
  app.post('/api/projects/:id/analyze', async (req, res) => {
    const p = store.read(req.params.id)
    const data = z.object({ version: z.number().int(), clip: edit }).parse(req.body)
    if (p.version !== data.version) throw Error('CONFLICT')
    res.json(await inspect(source(p.id), p, data.clip))
  })
  app.post('/api/projects/:id/track', async (req, res) => {
    const p = store.read(req.params.id)
    const data = z
      .object({ version: z.number().int(), clip: edit, target: trackTargetSchema })
      .parse(req.body)
    if (p.version !== data.version) throw Error('CONFLICT')
    res.json(await trackObject(source(p.id), p, data.clip, data.target))
  })
  app.post('/api/projects/:id/ocr', async (req, res) => {
    const p = store.read(req.params.id)
    const data = z
      .object({
        version: z.number().int(),
        clip: edit,
        count: z.number().int().min(1).max(8).optional(),
      })
      .parse(req.body)
    if (p.version !== data.version) throw Error('CONFLICT')
    res.json(await inspectOnScreenText(source(p.id), p, data.clip, { count: data.count }))
  })
  app.post('/api/projects/:id/speakers', async (req, res) => {
    const p = store.read(req.params.id)
    const data = z
      .object({
        version: z.number().int(),
        clip: edit,
        withVision: z.boolean().optional(),
      })
      .parse(req.body)
    if (p.version !== data.version) throw Error('CONFLICT')
    res.json(await analyzeSpeakers(source(p.id), p, data.clip, { withVision: data.withVision }))
  })
  app.get('/api/projects/:id/waveform', async (req, res) => {
    const p = store.read(req.params.id)
    const { start, end } = z
      .object({
        start: z.coerce.number().int().nonnegative(),
        end: z.coerce.number().int().positive(),
      })
      .parse(req.query)
    if (end <= start || end > p.duration || end - start > 300e6) throw Error('INVALID_RANGE')
    res.json(await waveform(source(p.id), start, end).catch(() => []))
  })
  const preview = previews(root, store)
  app.post('/api/projects/:id/preview', async (req, res) => {
    const controller = new AbortController()
    res.on('close', () => controller.abort())
    const url = await cache.use(() => preview.prepare(req.params.id, req.body, controller.signal))
    res.json({ url })
  })
  app.get('/api/previews/:key', (req, res) => {
    res.type('video/mp4').sendFile(preview.path(req.params.key), { dotfiles: 'allow' })
  })
  app.get('/api/projects/:id/proxy', async (req, res) => {
    store.read(req.params.id)
    res.json(await proxyStatus(root, req.params.id))
  })
  app.post('/api/projects/:id/proxy', async (req, res) => {
    const p = store.read(req.params.id)
    res.status(201).json(await ensureProxy(root, p.id, source(p.id)))
  })
  app.get('/api/projects/:id/proxy/video', (req, res) => {
    const p = store.read(req.params.id)
    res.type('video/mp4').sendFile(proxyPath(root, p.id), { dotfiles: 'allow' })
  })
  app.get('/api/projects/:id/video', (req, res) => {
    const p = store.read(req.params.id)
    res
      .type('video/' + (p.container === 'webm' ? 'webm' : 'mp4'))
      .sendFile(p.id + '.video', { root })
  })
  app.patch('/api/projects/:id', async (req, res) => {
    const data = patch.parse(req.body)
    if (data.clips?.some((c) => c.music)) {
      const library = await listMusic(root)
      for (const { music } of data.clips) {
        if (music && !library.some((t) => t.id === music.track && t.duration >= music.end))
          throw Error('INVALID_MUSIC_RANGE')
      }
    }
    const p = store.change(req.params.id, data)
    signal('project ' + p.id)
    res.json(p)
  })
  app.post('/api/projects/:id/captions', (req, res) => {
    const { text, offset, version } = z
      .object({
        text: z.string().max(5000000),
        offset: z.number().int().default(0),
        version: z.number().int(),
      })
      .parse(req.body)
    const old = store.read(req.params.id)
    const cues = parseCaptions(text, old.duration, offset)
    const p = store.change(old.id, { version, cues })
    signal('project ' + p.id)
    res.json(p)
  })
  app.get('/api/profiles', (_, res) => {
    const seen = new Set<string>()
    res.json(
      store.list().flatMap((s) => {
        const c = store.read(s.id).campaign
        if (!c || seen.has(c.name)) return []
        seen.add(c.name)
        return [c]
      }),
    )
  })
  app.get('/api/insights', (req, res) => {
    const q = z
      .object({
        creator: z.string().trim().min(1).max(80).optional(),
        niche: z.enum(outcomeNiches).optional(),
        platform: z.enum(outcomePlatforms).optional(),
        campaign: z.string().trim().min(1).max(120).optional(),
        variable: z.enum(outcomeTestedVariables).optional(),
      })
      .strict()
      .parse(
        Object.fromEntries(
          Object.entries(req.query).filter(([, v]) => typeof v === 'string' && v.trim() !== ''),
        ),
      )
    res.json(
      libraryInsights(store, {
        ...(q.creator ? { creator: q.creator } : {}),
        ...(q.niche ? { niche: q.niche } : {}),
        ...(q.platform ? { platform: q.platform } : {}),
        ...(q.campaign ? { campaign: q.campaign } : {}),
        ...(q.variable ? { testedVariable: q.variable } : {}),
      }),
    )
  })
  app.get('/api/projects/:id/outcomes', (req, res) => {
    const items = store.listOutcomes(req.params.id)
    res.json({ items, summary: summarizeOutcomes(items) })
  })
  app.post('/api/projects/:id/outcomes', (req, res) => {
    const saved = store.saveOutcome(req.params.id, req.body)
    signal('review ' + req.params.id)
    res.status(201).json(saved)
  })
  app.patch('/api/projects/:id/outcomes/:outcomeId', (req, res) => {
    const saved = store.saveOutcome(req.params.id, req.body, z.uuid().parse(req.params.outcomeId))
    signal('review ' + req.params.id)
    res.json(saved)
  })
  app.delete('/api/projects/:id/outcomes/:outcomeId', (req, res) => {
    store.deleteOutcome(req.params.id, z.uuid().parse(req.params.outcomeId))
    signal('review ' + req.params.id)
    res.json({ deleted: true })
  })
  app.get('/api/projects/:id/batch', (req, res) => res.json(batch(store, req.params.id)))
  app.get('/api/projects/:id/variants', (req, res) => {
    const id = req.params.id
    store.read(id)
    const history = new Map<number, ReturnType<typeof store.read>>()
    const list = store
      .jobs()
      .filter((j) => j.project === id && j.status === 'done')
      .flatMap((j) => {
        if (!history.has(j.version)) {
          try {
            history.set(j.version, store.read(id, j.version))
          } catch {
            return []
          }
        }
        const clip = history.get(j.version)!.clips[j.index]
        if (!clip) return []
        const auditRow = store.db.prepare('SELECT body FROM audits WHERE job=?').get(j.id) as
          { body: string } | undefined
        const lufs = auditRow
          ? (JSON.parse(String(auditRow.body)).integratedLUFS as number | null | undefined)
          : undefined
        return [
          {
            job: j.id,
            version: j.version,
            index: j.index,
            label: j.label,
            clip,
            ...(typeof lufs === 'number' ? { integratedLUFS: lufs } : {}),
          },
        ]
      })
    res.json(list)
  })
  app.post('/api/projects/:id/hook-lab', (req, res) => {
    const p = store.read(req.params.id)
    const { version, index, variants, render: enqueue } = hookLabRequest.parse(req.body)
    if (version !== p.version) throw Error('CONFLICT')
    const built = buildHookVariants(p, index, variants)
    const startIdx = p.clips.length
    const saved = store.change(p.id, {
      version,
      clips: [...p.clips, ...built.map((b) => b.clip)],
    })
    const createdIndices = built.map((_, i) => startIdx + i)
    const jobs = enqueue ? createdIndices.map((i) => store.enqueue(saved.id, saved.version, i)) : []
    signal('project ' + saved.id)
    if (jobs.length) {
      signal('jobs')
      setImmediate(next)
    }
    res.status(201).json({
      project: saved,
      createdIndices,
      diffs: built.map((b) => b.diff),
      jobs,
    })
  })
  app.post('/api/projects/:id/decisions', (req, res) => {
    const saved = decide(store, req.params.id, req.body)
    signal('review ' + req.params.id)
    res.json(saved)
  })
  app.post('/api/projects/:id/batch', (req, res) => {
    const jobs = queueBatch(store, req.params.id, req.body)
    signal('jobs')
    res.status(202).json(jobs)
    setImmediate(next)
  })
  const delivery = deliveries(store, root)
  app.get('/api/projects/:id/deliveries', async (req, res) =>
    res.json(await delivery.history(req.params.id)),
  )
  app.post('/api/projects/:id/deliveries', async (req, res) => {
    res.status(201).json(await delivery.prepare(req.params.id, req.body))
  })
  app.get('/api/deliveries/:id', async (req, res) => delivery.download(req.params.id, res))
  app.post('/api/jobs/:id/audit', async (req, res) => {
    const job = store.jobs().find((j) => j.id === req.params.id)
    if (!job) throw Error('NOT_FOUND')
    res.json(await delivery.inspect(job))
  })
  app.get('/api/jobs', (_, res) => res.json(store.jobs()))
  app.post('/api/jobs/resume', (req, res) => {
    const { project } = z.object({ project: z.string().optional() }).parse(req.body ?? {})
    const resumed = store.resumeFailed(project)
    if (resumed.length) {
      signal('jobs')
      setImmediate(next)
    }
    res.json({ resumed })
  })
  app.post('/api/projects/:id/render', (req, res) => {
    const { version, index } = z
      .object({ version: z.number().int(), index: z.number().int().nonnegative() })
      .parse(req.body)
    const j = store.enqueue(req.params.id, version, index)
    res.status(202).json(j)
    signal('jobs')
    setImmediate(next)
  })
  app.get('/api/jobs/:id/:file', (req, res) => {
    const j = store.jobs().find((j) => j.id === req.params.id && j.status === 'done')
    if (!j) throw Error('NOT_FOUND')
    const file = z.enum(['clip.mp4', 'clip.srt', 'clip.ass']).parse(req.params.file)
    res.download(file, 'framecook-' + j.id.slice(0, 8) + file.slice(4), { root: output(j.id) })
  })
  app.use(express.static('dist', { dotfiles: 'deny' }))
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    if (res.headersSent) {
      res.end()
      return
    }
    const code =
      err instanceof multer.MulterError
        ? err.code
        : err instanceof z.ZodError
          ? 'INVALID_DATA'
          : err.message
    const safe = /^[A-Z_]+$/.test(code) ? code : 'INVALID_REQUEST'
    res.status(safe === 'CONFLICT' ? 409 : safe === 'NOT_FOUND' ? 404 : 400).json({ error: safe })
  }
  app.use(errors)
  return { app, store, resume: next }
}
