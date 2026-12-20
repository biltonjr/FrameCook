import { spokenCaptions } from '../caption-presets.ts'
import { captionCheck } from '../caption-check.ts'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { link, rm } from 'node:fs/promises'
import { z } from 'zod'
import { direct } from '../direction.ts'
import { reading } from './reading.ts'
import { verifiedInsert } from './cutaways.ts'
import { activityMap, scoutReport } from '../moments.ts'
import { scanMediaSignals } from './media.ts'
import { clipCues, overlapUs, validSourceRange } from '../segments.ts'
import type { Project, Edit } from '../model.ts'
import { profile } from './batch.ts'
import { edit, type Store } from './store.ts'
import { loadOverlay } from './overlay.ts'
import { listMusic } from './music.ts'
import { inspect } from './vision.ts'
import { suggestBeat } from '../zoom.ts'
import { checks, postChecks } from '../campaign.ts'

const version = z.number().int().positive()
const options = z
  .object({
    version,
    limit: z.number().int().min(1).max(20).default(8),
    focus: z.string().trim().max(100).default(''),
    exclude: z.boolean().default(false),
    multimodal: z.boolean().default(false),
    range: z.object({ start: z.number(), end: z.number() }).strict().optional(),
  })
  .strict()
const plan = z
  .object({
    version,
    requireReading: z.literal(true).optional(),
    name: z.string().trim().min(1).max(120),
    campaign: profile.nullable().optional(),
    autoFrame: z.boolean().default(false),
    autoZoom: z.boolean().default(false),
    allowUncaptioned: z.boolean().default(false),
    render: z.boolean().default(false),
    clips: z
      .array(
        edit
          .extend({
            hook: edit.shape.hook.default(''),
            style: edit.shape.style.default(spokenCaptions.style),
            x: edit.shape.x.default(50),
            position: edit.shape.position.default(20),
          })
          .strict()
          .transform((c) => (c.style === 'karaoke' ? { ...spokenCaptions, ...c } : c)),
      )
      .min(1)
      .max(20),
  })
  .strict()

// The import surface deliberately excludes rendering, campaign overrides and automatic edits.
export async function directDraft(store: Store, home: string, source: string, raw: unknown) {
  const data = plan
    .pick({ requireReading: true, name: true, version: true, clips: true, allowUncaptioned: true })
    .extend({ source: z.string() })
    .strict()
    .parse(raw)
  if (source !== data.source) throw Error('WRONG_SOURCE')
  if (data.clips.some((c) => !c.direction)) throw Error('MISSING_DIRECTION')
  const { source: _source, ...proposal } = data
  return produce(store, home, source, proposal)
}

export async function scout(p: Project, raw: unknown, sourcePath?: string) {
  const data = options.parse(raw)
  if (data.version !== p.version) throw Error('CONFLICT')
  const { range } = data
  if (range && !validSourceRange(range.start, range.end, p.duration)) throw Error('INVALID_RANGE')
  if (!p.cues.length && !(data.multimodal && sourcePath)) throw Error('EMPTY_TRANSCRIPT')
  const media =
    data.multimodal && sourcePath
      ? await scanMediaSignals(sourcePath, p.duration, range)
      : undefined
  const report = scoutReport(p, data.limit, data.focus, data.exclude, media, range)
  return {
    version: p.version,
    source: p.id,
    timebase: 'source microseconds',
    campaign: p.campaign,
    multimodal: !!media,
    range,
    coverage: media?.coverage,
    activity:
      media && !data.focus && !data.exclude
        ? activityMap(media, range ?? { start: 0, end: p.duration }, data.limit)
        : undefined,
    moments: report.moments,
    rejectedDuplicates: report.rejectedDuplicates,
  }
}
function validateRanges(p: Project, clips: Edit[], allowUncaptioned: boolean) {
  const seen = new Set<string>()
  for (const [i, c] of clips.entries()) {
    if (c.start + 500000 > c.end || c.end > p.duration) throw Error('INVALID_RANGE')
    if (clips.slice(0, i).some((x) => overlapUs(x, c).total > 0)) throw Error('OVERLAPPING_CUTS')
    const text = clipCues(c, p.cues)
      .map((q) => q.text)
      .join(' ')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
    if (!text && allowUncaptioned) continue
    if (!text) throw Error('EMPTY_TRANSCRIPT')
    if (seen.has(text)) throw Error('REPEATED_CUT')
    seen.add(text)
  }
}
export async function produce(store: Store, home: string, source: string, raw: unknown) {
  const data = plan.parse(raw)
  const p = store.read(source)
  if (data.version !== p.version) throw Error('CONFLICT')
  function checkReading() {
    if (!data.requireReading || !p.cues.length) return
    const { stage } = reading(store, p).status
    if (stage === 'reading') throw Error('INCOMPLETE_READING')
    if (stage !== 'synthesized') throw Error('SYNTHESIS_REQUIRED')
  }
  checkReading()
  validateRanges(p, data.clips, data.allowUncaptioned)
  const captionChecks = data.clips.map((c) => captionCheck(c, clipCues(c, p.cues)))
  const campaign = data.campaign === undefined ? p.campaign : data.campaign
  const id = randomUUID(),
    original = join(home, p.id + '.video'),
    target = join(home, id + '.video')
  const tracks = data.clips.some((c) => c.music) ? await listMusic(home) : []
  const clips: Edit[] = []
  const uncertain: number[] = []
  for (const [i, item] of data.clips.entries()) {
    const c: Edit = { ...item }
    if (campaign?.requireLogo && campaign.logo && !c.overlay && !c.brandOverlay) {
      c.overlay = campaign.logo
      c.captionBand ??= true
      if (c.captionBand) c.position = 16
    }
    if (c.overlay) await loadOverlay(home, c.overlay)
    if (c.brandOverlay) await loadOverlay(home, c.brandOverlay)
    const music = c.music
    if (music && !tracks.some((t) => t.id === music.track && t.duration >= music.end))
      throw Error('INVALID_MUSIC_RANGE')
    if (data.autoFrame) {
      const result = await inspect(original, p, c)
      Object.assign(c, result.framing)
      if (result.views.some((v) => v.reason === 'group' || v.reason === 'missing'))
        uncertain.push(i)
    }
    if (data.autoZoom && !c.zoomBeats?.length) {
      const beat = suggestBeat(c, p.cues)
      if (beat) c.zoomBeats = [beat]
    }
    if (c.direction) {
      const { edit: resolved, marks } = direct(c, p.cues)
      const issue = marks.find((m) => m.issue)?.issue
      if (issue) throw Error(issue)
      for (const item of resolved.inserts ?? [])
        await verifiedInsert(home, item).catch(() => {
          throw Error('INVALID_INSERT_RANGE')
        })
    }
    clips.push(c)
  }
  // Sources are immutable. A new hard link keeps the same bytes and timebase
  // without copying a multi-gigabyte recording or inheriting its review history.
  await link(original, target)
  try {
    if (store.read(source).version !== p.version) throw Error('CONFLICT')
    // A note may have changed while we inspected media.
    checkReading()
    const project: Project = {
      ...p,
      id,
      version: 1,
      name: data.name,
      campaign,
      clips,
      derivedFrom: {
        project: p.id,
        version: p.version,
        ...(uncertain.length ? { uncertain } : {}),
      },
    }
    store.db.exec('BEGIN IMMEDIATE')
    try {
      store.create(project)
      const jobs = data.render ? clips.map((_, i) => store.enqueue(id, 1, i)) : []
      const flags = clips.map((_, i) => checks(project, i))
      const postFlags = clips.map((_, i) => postChecks(project, i))
      store.db.exec('COMMIT')
      return { id, version: 1, jobs, flags, postFlags, uncertain, captionChecks }
    } catch (error) {
      store.db.exec('ROLLBACK')
      throw error
    }
  } catch (error) {
    await rm(target, { force: true })
    throw error
  }
}
