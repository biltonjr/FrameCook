import { designs } from '../graphics.ts'
import { profile } from './batch.ts'
import { trackID } from './music.ts'
import { maxMusicDuration } from '../music.ts'
import { hookSounds } from '../sound.ts'
import { maxBeats } from '../zoom.ts'
import { hookMotions, hookStyles } from '../hooks.ts'
import { overlayId } from './overlay.ts'
import { validStarts } from '../captions.ts'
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
  })
  .refine((c) => !c.wordStarts || validStarts(c, c.wordStarts))
export const musicMix = z
  .object({
    track: trackID,
    start: us.max(maxMusicDuration),
    end: us.max(maxMusicDuration),
    gain: z.number().min(-48).max(0),
    duck: z.number().min(0).max(24),
    fadeIn: us.max(10e6),
    fadeOut: us.max(10e6),
    enabled: z.boolean(),
  })
  .refine((m) => m.end - m.start >= 500000)
export const publication = z.object({
  title: z.string().trim().min(1).max(250),
  description: z.string().trim().max(4000),
  hashtags: z.string().trim().max(600),
})
export const edit = z.object({
  graphics: z
    .object({
      template: z.enum(designs),
      color: z.string().regex(/^#[a-f0-9]{6}$/i),
      pace: z.number().min(0.6).max(1.6),
      matchCaptions: z.boolean(),
      focus: z.number().int().min(0).max(79).optional(),
    })
    .strict()
    .optional(),
  post: publication.optional(),
  music: musicMix.optional(),
  title: z.string().trim().min(1).max(120),
  start: us,
  end: us,
  x: z.number().min(0).max(100),
  overlay: overlayId.optional(),
  captionBand: z.boolean().optional(),
  wordWindow: z.union([z.literal(1), z.literal(2), z.literal(4)]).optional(),
  zoom: z.number().int().min(100).max(130).optional(),
  zoomBeats: z
    .array(
      z.object({
        at: us,
        duration: us.min(500000).max(5000000),
        amount: z.number().int().min(1).max(15),
      }),
    )
    .max(maxBeats)
    .refine((items) => items.every((s, i) => !i || s.at > items[i - 1].at))
    .optional(),
  holdAt: us.optional(),
  shots: z
    .array(z.object({ at: us, x: z.number().min(0).max(100), smooth: z.boolean().optional() }))
    .max(60)
    .refine((a) => a.every((s, i) => !i || s.at > a[i - 1].at))
    .optional(),
  style: z.enum(['gold', 'white', 'karaoke', 'off']),
  position: z.number().min(10).max(45),
  hook: z.string().trim().max(80),
  hookSound: z.enum(hookSounds).optional(),
  hookLevel: z.number().int().min(-36).max(-18).optional(),
  hookMotion: z.enum(hookMotions).optional(),
  hookStyle: z.enum(hookStyles).optional(),
  hookDuration: us.min(500000).max(5000000).optional(),
  hookTop: z.number().min(3).max(40).optional(),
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
function validate(p: Project) {
  patch.parse({ version: p.version, campaign: p.campaign, clips: p.clips, cues: p.cues })
  for (const [i, c] of p.cues.entries())
    if (c.end <= c.start || c.end > p.duration || c.start < (p.cues[i - 1]?.end ?? 0))
      throw Error('INVALID_CUE')
  for (const c of p.clips)
    if (c.music?.enabled && c.end - c.start > maxMusicDuration) throw Error('MUSIC_LENGTH')
    else if (
      c.holdAt !== undefined &&
      (c.holdAt < c.start + 200000 || c.holdAt >= c.end || c.end - c.holdAt > 500000)
    )
      throw Error('INVALID_RANGE')
    else if (c.end > p.duration || c.end - c.start < 500000) throw Error('INVALID_RANGE')
  return p
}
export class Store {
  db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
 PRAGMA journal_mode = WAL;
 CREATE TABLE IF NOT EXISTS revisions(id TEXT, version INTEGER, body TEXT NOT NULL, PRIMARY KEY(id,version));
 CREATE TABLE IF NOT EXISTS audits(job TEXT PRIMARY KEY,stamp TEXT NOT NULL,body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS decisions(fingerprint TEXT NOT NULL,body TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS for_cut ON decisions(fingerprint);
 CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, body TEXT NOT NULL);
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
  read(id: string, version?: number): Project {
    const row =
      version === undefined
        ? this.db
            .prepare('SELECT body FROM revisions WHERE id=? ORDER BY version DESC LIMIT 1')
            .get(id)
        : this.db.prepare('SELECT body FROM revisions WHERE id=? AND version=?').get(id, version)
    if (!row) throw Error('NOT_FOUND')
    return JSON.parse(String(row.body))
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
  jobs(): Job[] {
    return this.db
      .prepare('SELECT body FROM jobs ORDER BY rowid DESC')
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
}
