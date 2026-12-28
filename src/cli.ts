import { captionPatch, captionPresets } from './caption-presets.ts'
import { youtubeCaptions } from './youtube-captions.ts'
import { soundbank } from './server/soundbank.ts'
import { validSourceRange } from './segments.ts'
import { eventFrames, previewPath } from './server/event-frames.ts'
import { checkoutScene, libraryId, renderScene, type SceneOptions } from './server/scenes.ts'
import { layerSchema, maxLayers } from './layers.ts'
import { clipDuration } from './segments.ts'
import { z } from 'zod'
import { edit, patch, validate } from './server/store.ts'
import { capabilities, creativeOptions } from './capabilities.ts'
import { audit } from './audit.ts'
import { sampleClipFrames, sampleScene, safeReviewSheet } from './server/frames.ts'
import type { Job } from './model.ts'
import { alignClip } from './align.ts'
import { registerOverlay } from './server/overlay.ts'
import { platforms, type Platform } from './layout.ts'
import { basePost, tailorClipPosts } from './post.ts'
import { compactReview, review, story } from './review.ts'
import { SECOND } from './time.ts'
import { applyLook, applyTemplate, starters } from './looks.ts'
import { spot } from './spotting.ts'
import { audio, listen, stitch } from './blocks.ts'
import { openAsBlob } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { stdin } from 'node:process'
import { text } from 'node:stream/consumers'
import type { Project } from './model.ts'
const [op, id, arg, extra] = process.argv.slice(2)
const base = 'http://127.0.0.1:' + Number(process.env.PORT || 3210) + '/api/'
async function request(path: string, method = 'GET', data?: unknown) {
  const form = data instanceof FormData
  const res = await fetch(base + path, {
    method,
    headers: form ? {} : { 'Content-Type': 'application/json' },
    body: form ? data : JSON.stringify(data),
    redirect: 'error',
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'HTTP ' + res.status)
  return result
}
async function readPlan(file: string) {
  return JSON.parse(file === '-' ? await text(stdin) : await readFile(file, 'utf8'))
}

function planArgs(start: number, required = false) {
  const { positionals, values } = parseArgs({
    args: process.argv.slice(start),
    allowPositionals: true,
    options: { compact: { type: 'boolean' } },
  })
  if (positionals.length > 1 || (required && !positionals[0])) throw Error('INVALID_ARGUMENT')
  return { file: positionals[0], compact: values.compact }
}

function projectSummary(p: Project) {
  return {
    id: p.id,
    version: p.version,
    duration: p.duration,
    clipCount: p.clips.length,
    cueCount: p.cues.length,
  }
}

const draftSchema = z
  .object({ version: patch.shape.version, clip: edit.strict(), cues: patch.shape.cues })
  .strict()

async function main() {
  if (op === 'capabilities') {
    if ((id !== undefined && id !== 'creative') || arg !== undefined)
      throw Error('INVALID_ARGUMENT')
    let runtime = null
    try {
      runtime = (await request('status?compact=1')).capabilities
    } catch (e) {
      if (!(e instanceof TypeError && (e.cause as NodeJS.ErrnoException)?.code === 'ECONNREFUSED'))
        throw e
    }
    return id === 'creative' ? { options: creativeOptions(runtime) } : { ...capabilities, runtime }
  }
  if (op === 'cutaway' && id) {
    const data = new FormData()
    data.append('media', await openAsBlob(id), basename(id))
    return request('cutaways', 'POST', data)
  }
  if (op === 'motion-asset') {
    if (!id) return request('motion-assets')
    const data = new FormData()
    data.append('media', await openAsBlob(id), basename(id))
    if (arg) data.append('name', arg)
    return request('motion-assets', 'POST', data)
  }
  if (op === 'panel') {
    if (!id) return request('panels')
    const data = new FormData()
    data.append('media', await openAsBlob(id), basename(id))
    if (arg) data.append('name', arg)
    return request('panels', 'POST', data)
  }
  if (op === 'motion-source' && id && arg)
    return checkoutScene(resolve(process.env.FRAMECOOK_HOME || '.framecook'), id, arg)
  if (op === 'motion-render' && id) {
    const options: SceneOptions = {}
    let target: string | undefined, at: number | undefined
    for (const token of process.argv.slice(4)) {
      const m = /^--(width|height|duration|name|props|attach|at)=(.+)$/.exec(token)
      if (!m) throw Error('INVALID_MOTION_FLAG')
      if (m[1] === 'width') options.width = Number(m[2])
      if (m[1] === 'height') options.height = Number(m[2])
      if (m[1] === 'duration') options.durationUs = Math.round(Number(m[2]) * SECOND)
      if (m[1] === 'name') options.name = m[2]
      if (m[1] === 'props') options.props = JSON.parse(await readFile(m[2], 'utf8'))
      if (m[1] === 'attach') target = m[2]
      if (m[1] === 'at')
        at = z
          .number()
          .int()
          .nonnegative()
          .parse(Math.round(Number(m[2]) * SECOND))
    }
    if (at !== undefined && !target) throw Error('INVALID_MOTION_FLAG')
    const home = resolve(process.env.FRAMECOOK_HOME || '.framecook')
    if ((await request('motion')).library !== libraryId(home))
      throw Error('MOTION_LIBRARY_MISMATCH')
    if (!target) return renderScene(home, id, options)
    const [project, version, index, key] = z
      .tuple([
        z.uuid(),
        z.coerce.number().int().positive(),
        z.coerce.number().int().nonnegative(),
        layerSchema.shape.id,
      ])
      .parse(target.split(':'))
    const path = 'projects/' + project
    const p: Project = await request(path)
    if (p.version !== version) throw Error('CONFLICT')
    const clip = p.clips[index]
    if (!clip) throw Error('INVALID_CLIP')
    const layers = clip.layers ?? []
    const existing = layers.find((l) => l.id === key)
    if (existing && existing.kind !== 'motion') throw Error('LAYER_ID_IN_USE')
    if (!existing && layers.length >= maxLayers) throw Error('LAYER_LIMIT')
    const start = at ?? existing?.start ?? 0
    const endLimit = existing?.anchor === 'source' ? p.duration : clipDuration(clip)
    if (start >= endLimit) throw Error('INVALID_LAYER_RANGE')
    const result = await renderScene(home, id, options)
    const replacement = layerSchema.parse({
      x: 50,
      y: 50,
      width: Math.max(6, result.width / 10.8),
      height: Math.max(4, result.height / 19.2),
      ...existing,
      id: key,
      kind: 'motion',
      asset: result.id,
      scene: result.scene,
      start,
      end:
        existing && at === undefined ? existing.end : Math.min(endLimit, start + result.duration),
    })
    if ((replacement.offset ?? 0) >= result.duration) throw Error('INVALID_MOTION_RANGE')
    if (existing?.asset !== result.id || existing.scene !== result.scene || at !== undefined) {
      clip.layers = existing
        ? layers.map((l) => (l.id === key ? replacement : l))
        : [...layers, replacement]
      const saved: Project = await request(path, 'PATCH', { version, clips: p.clips })
      p.version = saved.version
    }
    return { ...result, project, version: p.version, index, layer: key }
  }
  if (op === 'compose' && id) {
    const { file, compact } = planArgs(3, true)
    const result = await request('montages', 'POST', await readPlan(file))
    return compact ? { project: projectSummary(result.project), cache: result.cache } : result
  }
  if (op === 'soundbank') return soundbank(process.argv.slice(3))
  if (op === 'music') {
    if (!id) return request('music')
    const data = new FormData()
    data.append('audio', await openAsBlob(id), basename(id))
    if (arg) data.append('mood', arg)
    return request('music', 'POST', data)
  }
  if (op === 'sound') {
    if (!id) return request('audio')
    const data = new FormData()
    data.append('audio', await openAsBlob(id), basename(id))
    return request('audio', 'POST', data)
  }
  if (op === 'insights') {
    const params = new URLSearchParams()
    for (const token of process.argv.slice(3)) {
      const m = /^--(creator|niche|platform|campaign|variable)=(.+)$/.exec(token)
      if (!m) throw Error('INVALID_FILTER')
      params.set(m[1], m[2])
    }
    const qs = params.toString()
    return request('insights' + (qs ? '?' + qs : ''))
  }
  if (op === 'cache') {
    if (!id) return request('cache')
    if (!/^--limit-mb=\d+$/.test(id) || arg !== undefined) throw Error('INVALID_LIMIT')
    return request('cache/trim', 'POST', { limitMB: Number(id.slice(11)) })
  }
  if (op === 'status') {
    if (arg !== undefined || (id !== undefined && id !== '--compact'))
      throw Error('INVALID_ARGUMENT')
    return request(id ? 'status?compact=1' : 'status')
  }
  if (op === 'profiles') return request(op)
  if (op === 'projects' || op === 'jobs') return request(op)
  if (op === 'resume') return request('jobs/resume', 'POST', id ? { project: id } : {})
  if (op === 'overlay' && id) return registerOverlay(id)
  if (op === 'import' && id) {
    const data = new FormData()
    data.append('video', await openAsBlob(id), basename(id))
    return request('projects', 'POST', data)
  }
  if (op === 'youtube-captions' && id) {
    if (!arg || (extra !== undefined && extra !== '--auto') || process.argv.length > 6)
      throw Error('INVALID_TRACK')
    return youtubeCaptions(id, arg, extra === '--auto')
  }
  if (!id)
    return {
      commands: [
        'capabilities [creative]',
        'cutaway FILE',
        'motion-asset [FILE [NAME]]',
        'motion-render DIR_OR_HTML_OR_TEMPLATE [--attach=ID:VERSION:INDEX:LAYER] [--at=S] [--width=W] [--height=H] [--duration=S] [--name=NAME] [--props=JSON]',
        'motion-source SCENE DIR',
        'panel [FILE [NAME]]',
        'projects',
        'compose FILE_OR_STDIN [--compact]',
        'cache [--limit-mb=MB]',
        'import FILE',
        'music [FILE [neutral|calm|focus|energy]]',
        'sound [FILE]',
        'soundbank [QUERY] | soundbank PRESET FILE.wav [SECONDS]',
        'overlay PNG',
        'audio ID',
        'stitch ID DIRECTORY',
        'get ID [VERSION]',
        'youtube-captions VIDEO_ID LANGUAGE [--auto]',
        'captions ID FILE [OFFSET_SECONDS]',
        'context ID [FIRST_CUE [COUNT]]',
        'listen ID --range=START_US:END_US',
        'listen ID INDEX [PLAN]',
        'listen JOB_ID',
        'reading ID [next|BLOCK|notes [FROM]]',
        'scout ID [LIMIT [FOCUS]] [--multimodal] [--range=START_US:END_US]',
        'brief ID INDEX',
        'reading ID save|synthesize FILE_OR_STDIN_DASH',
        'direct ID FILE_OR_STDIN_DASH',
        'produce ID FILE_OR_STDIN_DASH',
        'analyze ID INDEX',
        'track ID INDEX X Y W H',
        'ocr ID INDEX [COUNT]',
        'speakers ID INDEX [--with-vision]',
        'align ID INDEX',
        'style ID INDEX NAME [PLAN] [--full|--captions]',
        'story ID INDEX [PLAN]',
        'spot ID INDEX [PLAN]',
        'review ID INDEX [PLAN] [--compact]',
        'preview ID INDEX [PLAN] [--compact]',
        'preview-frames ID INDEX [PLAN] [--compact]',
        'scene ID START_US END_US [COUNT]',
        'frames ID INDEX [COUNT]',
        'tighten ID INDEX [MIN_PAUSE_MS]',
        'hook-lab ID FILE_OR_STDIN_DASH',
        'post ID INDEX [tiktok|reels|shorts]',
        'edit ID FILE_OR_STDIN_DASH [--compact]',
        'lead ID VERSION INDEX FIRST_US LAST_US',
        'render ID VERSION INDEX',
        'audit JOB_ID',
        'safe-sheet JOB_ID [tiktok|reels|shorts]',
        'deliver ID',
        'deliver ID VERSION INDEX,INDEX',
        'outcomes ID [FILE_OR_STDIN_DASH]',
        'insights [--niche=N] [--platform=P] [--creator=C] [--campaign=K] [--variable=V]',
        'proxy ID',
        'resume [ID]',
        'batch ID',
        'batch ID VERSION INDEX,INDEX',
        'profiles',
        'status [--compact]',
        'jobs',
      ],
    }
  if (!/^[\da-f-]{36}$/.test(id)) throw Error('INVALID_ID')
  if (op === 'audit' || op === 'safe-sheet' || (op === 'listen' && !arg)) {
    const job = (await request('jobs')).find((j: Job) => j.id === id)
    if (!job) throw Error('NOT_FOUND')
    if (op === 'audit') return audit(job)
    if (op === 'listen') {
      if (job.status !== 'done') throw Error('JOB_NOT_READY')
      return {
        job: id,
        version: job.version,
        index: job.index,
        ...(await listen(previewPath('/api/jobs/' + id + '/clip.mp4'))),
      }
    }
    const plat = (arg || 'tiktok') as Platform
    if (!platforms.includes(plat)) throw Error('INVALID_PLATFORM')
    return safeReviewSheet(job, plat)
  }
  const path = 'projects/' + id
  if (op === 'reading') {
    const url = path + '/reading'
    if (process.argv.length > 6) throw Error('INVALID_ARGUMENT')
    if (arg === 'notes' && /^\d+$/.test(extra ?? '0'))
      return request(url + '?notes=' + (extra ?? '0'))
    if ((arg === 'save' || arg === 'synthesize') && extra)
      return request(url + '/' + arg, 'POST', await readPlan(extra))
    if (extra === undefined && (arg === 'next' || /^\d+$/.test(arg)))
      return request(url + '?block=' + arg)
    if (arg === undefined) return request(url)
    throw Error('INVALID_ARGUMENT')
  }
  if (op === 'batch' || op === 'deliver') {
    if (!arg && !extra) return request(path + (op === 'batch' ? '/batch' : '/deliveries'))
    if (!arg || !extra || !/^\d+(,\d+)*$/.test(extra)) throw Error('INVALID_RANGE')
    return request(path + (op === 'deliver' ? '/deliveries' : '/batch'), 'POST', {
      version: Number(arg),
      indices: extra.split(',').map(Number),
    })
  }
  if (op === 'proxy') return request(path + '/proxy', 'POST')
  if (op === 'outcomes') {
    if (!arg) return request(path + '/outcomes')
    return request(path + '/outcomes', 'POST', await readPlan(arg))
  }
  if (op === 'get') return request(path + (arg ? '?version=' + Number(arg) : ''))
  if (op === 'lead')
    return request(path + '/lead', 'POST', {
      version: Number(arg),
      index: Number(extra),
      first: Number(process.argv[6]),
      last: Number(process.argv[7]),
    })
  if (op === 'render')
    return request(path + '/render', 'POST', { version: Number(arg), index: Number(extra) })
  if (op === 'brief') return request(path + '/brief?index=' + Number(arg))
  if (op === 'edit') {
    const { file, compact } = planArgs(4, true)
    const saved = await request(path, 'PATCH', await readPlan(file))
    return compact ? projectSummary(saved) : saved
  }
  if (op === 'direct' || op === 'produce' || op === 'hook-lab') {
    const plan = await readPlan(arg)
    return request(
      path + '/' + op,
      'POST',
      op === 'hook-lab' ? plan : { ...plan, requireReading: true },
    )
  }
  const p: Project = await request(path)
  if (op === 'listen' && arg.startsWith('--range=')) {
    const match = /^--range=(\d+):(\d+)$/.exec(arg)
    const start = Number(match?.[1]),
      end = Number(match?.[2])
    if (
      extra !== undefined ||
      !validSourceRange(start, end, p.duration) ||
      end - start > 120 * SECOND
    )
      throw Error('INVALID_RANGE')
    return {
      version: p.version,
      ...(await listen(resolve(process.env.FRAMECOOK_HOME || '.framecook', id + '.video'), {
        start,
        end,
      })),
    }
  }
  if (op === 'align') return alignClip(p, Number(arg))
  if (
    op === 'style' ||
    op === 'spot' ||
    op === 'story' ||
    op === 'listen' ||
    op === 'preview' ||
    op === 'preview-frames' ||
    op === 'review'
  ) {
    const index = Number(arg)
    if (!p.clips[index]) throw Error('INVALID_CLIP')
    const style =
      op === 'style'
        ? parseArgs({
            args: process.argv.slice(5),
            allowPositionals: true,
            options: { full: { type: 'boolean' }, captions: { type: 'boolean' } },
          })
        : undefined
    if (style && style.positionals.length > 2) throw Error('INVALID_STYLE')
    const inspection = ['review', 'preview', 'preview-frames'].includes(op)
      ? planArgs(5)
      : undefined
    const file = inspection ? inspection.file : style ? style.positionals[1] : extra
    const draft = file ? draftSchema.parse(await readPlan(file)) : undefined
    if (draft) {
      if (draft.version !== p.version) throw Error('CONFLICT')
      p.clips[index] = draft.clip
      p.cues = draft.cues ?? p.cues
      validate(p)
    }
    if (style?.values.captions) {
      const preset = captionPresets.find(
        (s) => s.name.toLowerCase() === style.positionals[0]?.toLowerCase(),
      )
      if (!preset || style.values.full) throw Error('INVALID_STYLE')
      const clip = { ...p.clips[index], ...captionPatch(preset) }
      return { version: p.version, clip, cues: draft?.cues }
    }
    if (style) {
      const preset = starters.find(
        (s) => s.name.toLowerCase() === style.positionals[0]?.toLowerCase(),
      )
      if (!preset) throw Error('INVALID_STYLE')
      const clip = style.values.full
        ? applyTemplate(p.clips[index], preset, p.cues)
        : applyLook(p.clips[index], preset.look)
      validate({ ...p, clips: [clip] })
      return { version: p.version, clip, cues: draft?.cues }
    }
    if (op === 'spot') return spot(p, index)
    const report = review(p, index)
    if (op === 'story') return story(report)
    const summary = inspection?.compact ? compactReview(report) : report
    if (op === 'review') return summary
    const { url } = await request(path + '/preview', 'POST', {
      version: p.version,
      index,
      clip: p.clips[index],
      cues: p.cues,
    })
    if (op === 'listen') return { version: p.version, index, ...(await listen(previewPath(url))) }
    const samples =
      op === 'preview-frames' ? await eventFrames(url, p.clips[index], report) : undefined
    return { url: new URL(url, base).href, review: summary, ...samples }
  }
  if (op === 'scene') {
    const scene = await sampleScene(p, Number(arg), Number(extra), {
      count: process.argv[6] === undefined ? undefined : Number(process.argv[6]),
    })
    const video = new URL(path + '/video', base)
    video.hash = `t=${scene.start / SECOND},${scene.end / SECOND}`
    return { ...scene, url: video.href }
  }
  if (op === 'frames')
    return sampleClipFrames(p, Number(arg), { count: extra ? Number(extra) : undefined })
  if (op === 'tighten')
    return request(path + '/tighten', 'POST', {
      version: p.version,
      index: Number(arg),
      ...(extra ? { minPauseMs: Number(extra) } : {}),
    })
  if (op === 'post') {
    const index = Number(arg)
    const clip = p.clips[index]
    if (!clip) throw Error('INVALID_CLIP')
    if (extra && !platforms.includes(extra as Platform)) throw Error('INVALID_PLATFORM')
    const all = tailorClipPosts(clip, p.campaign?.postRules)
    if (extra) return { version: p.version, index, ...all[extra as Platform] }
    return { version: p.version, index, base: basePost(clip), platforms: all }
  }
  if (op === 'analyze')
    return request(path + '/analyze', 'POST', { version: p.version, clip: p.clips[Number(arg)] })
  if (op === 'track') {
    const target = {
      x: Number(extra),
      y: Number(process.argv[6]),
      w: Number(process.argv[7]),
      h: Number(process.argv[8]),
    }
    return request(path + '/track', 'POST', {
      version: p.version,
      clip: p.clips[Number(arg)],
      target,
    })
  }
  if (op === 'ocr')
    return request(path + '/ocr', 'POST', {
      version: p.version,
      clip: p.clips[Number(arg)],
      ...(extra ? { count: Number(extra) } : {}),
    })
  if (op === 'speakers')
    return request(path + '/speakers', 'POST', {
      version: p.version,
      clip: p.clips[Number(arg)],
      withVision: process.argv.slice(4).includes('--with-vision'),
    })
  if (op === 'audio') return audio(p)
  if (op === 'stitch' && arg) return stitch(p, arg)
  if (op === 'captions')
    return request(path + '/captions', 'POST', {
      version: p.version,
      offset: Math.round(Number(extra || 0) * 1e6),
      text: await readFile(arg, 'utf8'),
    })
  if (op === 'scout') {
    const { values, positionals } = parseArgs({
      args: process.argv.slice(4),
      allowPositionals: true,
      options: { multimodal: { type: 'boolean' }, range: { type: 'string' } },
    })
    if (positionals.length > 2) throw Error('INVALID_FILTER')
    if (values.range !== undefined && !/^\d+:\d+$/.test(values.range)) throw Error('INVALID_RANGE')
    const [start, end] = values.range?.split(':').map(Number) ?? []
    return request(path + '/scout', 'POST', {
      version: p.version,
      limit: positionals.length ? Number(positionals[0]) : undefined,
      focus: positionals[1],
      multimodal: values.multimodal,
      range: values.range ? { start, end } : undefined,
    })
  }
  if (op === 'context') {
    const first = Number(arg ?? 0),
      count = Number(extra ?? (arg ? 200 : p.cues.length))
    if (!Number.isSafeInteger(first) || first < 0 || !Number.isSafeInteger(count) || count < 0)
      throw Error('INVALID_RANGE')
    return {
      totalCues: p.cues.length,
      campaign: p.campaign,
      version: p.version,
      duration: p.duration,
      timebase: 'microseconds',
      clips: p.clips,
      cues: p.cues
        .slice(first, first + count)
        .map((c, index) => [first + index, c.start, c.end, c.text]),
    }
  }
  throw Error('UNKNOWN_COMMAND')
}
try {
  console.log(JSON.stringify(await main()))
} catch (e) {
  console.error(JSON.stringify({ error: e instanceof Error ? e.message : 'FAILED' }))
  process.exitCode = 1
}
