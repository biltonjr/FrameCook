import { gainCurveSchema } from '../gain.ts'
import { audioClipSchema, maxAudioClips, sourceAudioSchema, validSourceAudio } from '../audio.ts'
import { calloutSchema, maxCallouts } from '../callouts.ts'
import { layerSchema, maxLayers } from '../layers.ts'
import { overlayRoles } from '../campaign.ts'
import { layouts, platforms } from '../layout.ts'
import { outcomeInput, type Outcome } from '../outcomes.ts'
import {
  clipDuration,
  joinSounds,
  joinTransitions,
  maxSegments,
  maxSpeed,
  minSpeed,
  sourceToOutput,
  validSegments,
} from '../segments.ts'
import { directionSchema } from '../direction.ts'
import { inserts } from './cutaways.ts'
import { visualFields } from '../looks.ts'
import { profile } from './batch.ts'
import { trackID } from './music.ts'
import { maxMusicDuration } from '../music.ts'
import { hookSounds, hookSoundTimings, voicePresets, wordSoundModes } from '../sound.ts'
import { maxBeats, zoomModes } from '../zoom.ts'
import { overlayId } from './overlay.ts'
import { panelId } from '../panels.ts'
import { timingSources, validStarts } from '../captions.ts'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Project, Job, Summary } from '../model.ts'

const us = z.number().int().nonnegative()
const cue = z
  .object({
    start: us,
    end: us,
    text: z.string().trim().min(1).max(1500),
    wordStarts: z.array(us).max(1500).optional(),
    timingSource: z.enum(timingSources).optional(),
  })
  .refine((c) => !c.wordStarts || validStarts(c, c.wordStarts))
export const musicMix = z
  .object({
    track: trackID,
    start: us.max(maxMusicDuration),
    end: us.max(maxMusicDuration),
    gain: z.number().min(-48).max(0),
    gainCurve: gainCurveSchema.optional(),
    duck: z.number().min(0).max(24),
    fadeIn: us.max(10e6),
    fadeOut: us.max(10e6),
    enabled: z.boolean(),
  })
  .refine((m) => m.end - m.start >= 500000)
export const platformPostOverride = z
  .object({
    title: z.string().trim().max(250).optional(),
    description: z.string().trim().max(4000).optional(),
    hashtags: z.string().trim().max(600).optional(),
  })
  .strict()
export const publication = z.object({
  title: z.string().trim().min(1).max(250),
  description: z.string().trim().max(4000),
  hashtags: z.string().trim().max(600),
  platforms: z
    .object({
      tiktok: platformPostOverride.optional(),
      reels: platformPostOverride.optional(),
      shorts: platformPostOverride.optional(),
    })
    .strict()
    .optional(),
})
export const overlayDeclaration = z
  .object({
    overlay: overlayId,
    role: z.enum(overlayRoles),
  })
  .strict()
export const edit = z.object({
  ...visualFields,
  direction: directionSchema.optional(),
  callouts: z.array(calloutSchema).max(maxCallouts).optional(),
  layers: z
    .array(layerSchema)
    .max(maxLayers)
    .refine((items) => new Set(items.map((l) => l.id)).size === items.length)
    .optional(),
  sourceAudio: z.array(sourceAudioSchema).max(maxAudioClips).optional(),
  audioClips: z
    .array(audioClipSchema)
    .max(maxAudioClips)
    .refine((items) => new Set(items.map((a) => a.id)).size === items.length)
    .optional(),
  inserts: inserts.optional(),
  wordSound: z.enum(wordSoundModes).optional(),
  wordLevel: z.number().int().min(-36).max(-18).optional(),
  voice: z.enum(voicePresets).optional(),
  keywords: z.array(z.string().trim().min(1).max(36)).max(12).optional(),
  post: publication.optional(),
  music: musicMix.optional(),
  title: z.string().trim().min(1).max(120),
  start: us,
  end: us,
  segments: z
    .array(
      z
        .object({
          start: us,
          end: us,
          speed: z.number().min(minSpeed).max(maxSpeed).optional(),
          joinTransition: z.enum(joinTransitions).optional(),
          joinSound: z.enum(joinSounds).optional(),
        })
        .strict(),
    )
    .min(1)
    .max(maxSegments)
    .optional(),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100).optional(),
  layout: z.enum(layouts).optional(),
  splitX: z.number().min(0).max(100).optional(),
  splitRatio: z.number().int().min(20).max(70).optional(),
  camRect: z
    .object({
      x: z.number().min(0).max(0.92),
      y: z.number().min(0).max(0.92),
      w: z.number().min(0.08).max(1),
      h: z.number().min(0.08).max(1),
    })
    .strict()
    .refine((r) => r.x + r.w <= 1.001 && r.y + r.h <= 1.001)
    .optional(),
  safePlatform: z.enum(platforms).optional(),
  overlay: overlayId.optional(),
  overlayDeclaration: overlayDeclaration.optional(),
  brandOverlay: overlayId.optional(),
  panelImage: panelId.optional(),
  captionBand: z.boolean().optional(),
  zoom: z.number().int().min(100).max(130).optional(),
  zoomBeats: z
    .array(
      z.object({
        at: us,
        duration: us.min(500000).max(5000000),
        amount: z.number().int().min(1).max(15),
        mode: z.enum(zoomModes).optional(),
      }),
    )
    .max(maxBeats)
    .refine((items) => items.every((s, i) => !i || s.at > items[i - 1].at))
    .optional(),
  holdAt: us.optional(),
  shots: z
    .array(
      z.object({
        at: us,
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100).optional(),
        smooth: z.boolean().optional(),
        layout: z.enum(layouts).optional(),
        splitX: z.number().min(0).max(100).optional(),
        splitRatio: z.number().int().min(20).max(70).optional(),
      }),
    )
    .max(60)
    .refine((a) => a.every((s, i) => !i || s.at > a[i - 1].at))
    .optional(),
  hook: z.string().trim().max(80),
  hookSound: z.enum(hookSounds).optional(),
  hookSoundAt: z.enum(hookSoundTimings).optional(),
  hookLevel: z.number().int().min(-36).max(-18).optional(),
})
export const patch = z
  .object({
    version: z.number().int().positive(),
    name: z.string().trim().min(1).max(120).optional(),
    campaign: profile.nullable().optional(),
    cues: z.array(cue).max(50000).optional(),
    clips: z.array(edit).min(1).max(100).optional(),
  })
  .strict()
export function validate(p: Project) {
  patch.parse({ version: p.version, campaign: p.campaign, clips: p.clips, cues: p.cues })
  for (const [i, c] of p.cues.entries())
    if (c.end <= c.start || c.end > p.duration || c.start < (p.cues[i - 1]?.end ?? 0))
      throw Error('INVALID_CUE')
  for (const c of p.clips) {
    if (c.segments && !validSegments(c.segments, p.duration)) throw Error('INVALID_RANGE')
    const total = clipDuration(c)
    if (c.sourceAudio && !validSourceAudio(c.sourceAudio, p.duration, total))
      throw Error('INVALID_RANGE')
    if (c.music?.enabled && total > maxMusicDuration) throw Error('MUSIC_LENGTH')
    if (c.holdAt !== undefined) {
      const holdOut = sourceToOutput(c, c.holdAt)
      if (holdOut === undefined || holdOut < 200000 || holdOut >= total || total - holdOut > 500000)
        throw Error('INVALID_RANGE')
    }
    if (c.end > p.duration || (!c.segments && c.end - c.start < 500000))
      throw Error('INVALID_RANGE')
  }
  return p
}
export class Store {
  db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
 PRAGMA journal_mode = WAL;
 CREATE TABLE IF NOT EXISTS revisions(id TEXT, version INTEGER, body TEXT NOT NULL, PRIMARY KEY(id,version));
 CREATE TABLE IF NOT EXISTS handoffs(project TEXT, sequence INTEGER, version INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(project,sequence));
 CREATE TABLE IF NOT EXISTS reading(project TEXT, block INTEGER, stamp TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(project,block));
 CREATE TABLE IF NOT EXISTS audits(job TEXT PRIMARY KEY,stamp TEXT NOT NULL,body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS decisions(fingerprint TEXT NOT NULL,body TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS for_cut ON decisions(fingerprint);
 CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS outcomes(id TEXT PRIMARY KEY, project TEXT NOT NULL, body TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS outcomes_project ON outcomes(project);
 `)
    for (const j of this.jobs())
      if (j.status === 'running') this.record({ ...j, status: 'waiting', progress: 0 })
  }
  list(): Summary[] {
    return this.db
      .prepare(
        "SELECT id, max(version) AS version, json_extract(body, '$.name') AS name, json_extract(body, '$.duration') AS duration FROM revisions GROUP BY id ORDER BY max(rowid) DESC",
      )
      .all() as unknown as Summary[]
  }
  readOptional(id: string, version?: number): Project | undefined {
    const row =
      version === undefined
        ? this.db
            .prepare('SELECT body FROM revisions WHERE id=? ORDER BY version DESC LIMIT 1')
            .get(id)
        : this.db.prepare('SELECT body FROM revisions WHERE id=? AND version=?').get(id, version)
    return row ? (JSON.parse(String(row.body)) as Project) : undefined
  }
  read(id: string, version?: number): Project {
    const found = this.readOptional(id, version)
    if (!found) throw Error('NOT_FOUND')
    return found
  }
  create(project: Project) {
    validate(project)
    this.db
      .prepare('INSERT INTO revisions VALUES(?,?,?)')
      .run(project.id, project.version, JSON.stringify(project))
    return project
  }
  change(id: string, data: unknown) {
    const current = this.read(id)
    const fields = patch.parse(data)
    if (current.version !== fields.version) throw Error('CONFLICT')
    return this.create({ ...current, ...fields, version: current.version + 1 })
  }
  readingNotes(project: string, stamp: string) {
    const rows = this.db
      .prepare('SELECT block,body FROM reading WHERE project=? AND stamp=? ORDER BY block')
      .all(project, stamp) as { block: number; body: string }[]
    return new Map(rows.map((r) => [r.block, r.body]))
  }
  saveReading(project: string, block: number, stamp: string, body: string) {
    this.db
      .prepare('INSERT OR REPLACE INTO reading(project,block,stamp,body) VALUES(?,?,?,?)')
      .run(project, block, stamp, body)
  }
  projectCount() {
    return Number(this.db.prepare('SELECT count(DISTINCT id) AS n FROM revisions').get()!.n)
  }
  jobs(activeOnly = false): Job[] {
    return this.db
      .prepare(
        activeOnly
          ? "SELECT body FROM jobs WHERE json_extract(body, '$.status') IN ('running','waiting') ORDER BY rowid DESC"
          : 'SELECT body FROM jobs ORDER BY rowid DESC',
      )
      .all()
      .map((row) => JSON.parse(String(row.body)))
  }
  record(j: Job) {
    this.db
      .prepare('INSERT INTO jobs VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body')
      .run(j.id, JSON.stringify(j))
    return j
  }
  enqueue(id: string, version: number, index: number) {
    const p = this.read(id)
    if (p.version !== version) throw Error('CONFLICT')
    if (!p.clips[index]) throw Error('INVALID_RANGE')
    return (
      this.jobs().find(
        (j) =>
          j.project === id && j.version === version && j.index === index && j.status !== 'failed',
      ) ??
      this.record({
        id: randomUUID(),
        project: id,
        version,
        index,
        label: p.clips[index].title,
        status: 'waiting',
        progress: 0,
      })
    )
  }
  listAllOutcomes(): Outcome[] {
    return this.db
      .prepare('SELECT body FROM outcomes ORDER BY rowid DESC')
      .all()
      .map((row) => JSON.parse(String(row.body)))
  }
  listOutcomes(project: string): Outcome[] {
    this.read(project)
    return this.db
      .prepare('SELECT body FROM outcomes WHERE project=? ORDER BY rowid DESC')
      .all(project)
      .map((row) => JSON.parse(String(row.body)))
  }
  saveOutcome(project: string, raw: unknown, existingId?: string): Outcome {
    const data = outcomeInput.parse(raw)
    const rev = this.read(project, data.version)
    if (!rev.clips[data.clip]) throw Error('INVALID_RANGE')
    const id = existingId ?? randomUUID()
    if (existingId) {
      const found = this.db
        .prepare('SELECT id FROM outcomes WHERE id=? AND project=?')
        .get(existingId, project)
      if (!found) throw Error('NOT_FOUND')
    }
    const item: Outcome = {
      ...data,
      id,
      project,
      recordedAt: new Date().toISOString(),
    }
    this.db
      .prepare(
        'INSERT INTO outcomes(id, project, body) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',
      )
      .run(id, project, JSON.stringify(item))
    return item
  }
  deleteOutcome(project: string, id: string) {
    const res = this.db.prepare('DELETE FROM outcomes WHERE id=? AND project=?').run(id, project)
    if (!res.changes) throw Error('NOT_FOUND')
  }
  resumeFailed(project?: string): Job[] {
    const all = this.jobs()
    const requeued: Job[] = []
    for (const j of all) {
      if (j.status !== 'failed') continue
      if (project && j.project !== project) continue
      const superseded = all.some(
        (o) =>
          o.id !== j.id &&
          o.project === j.project &&
          o.version === j.version &&
          o.index === j.index &&
          o.status !== 'failed',
      )
      if (superseded) continue
      const next: Job = { ...j, status: 'waiting', progress: 0, error: undefined }
      this.record(next)
      requeued.push(next)
    }
    return requeued
  }
}
