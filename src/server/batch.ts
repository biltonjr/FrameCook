import { createHash } from 'node:crypto'
import { z } from 'zod'
import { checks, decisions, postChecks, type BatchRow, type Decision } from '../campaign.ts'
import type { Job, Project } from '../model.ts'
import { clipCues } from '../segments.ts'
import type { Store } from './store.ts'
import { vocabularySchema } from '../vocabulary.ts'
import { moods } from '../music.ts'
import { overlayId } from './overlay.ts'

const hashtag = z
  .string()
  .trim()
  .regex(/^#[\p{L}\p{N}_]{1,60}$/u)
const mention = z
  .string()
  .trim()
  .regex(/^@[\p{L}\p{N}._-]{1,60}$/u)
export const postRules = z
  .object({
    requireTitle: z.boolean().optional(),
    strictTitle: z.boolean().optional(),
    titlePrefix: z.string().trim().min(1).max(80).optional(),
    allowedVerbs: z.array(z.string().trim().min(1).max(40)).min(1).max(40).optional(),
    source: z.string().trim().min(1).max(120).optional(),
    hashtags: z.array(hashtag).min(1).max(20).optional(),
    finalMention: mention.optional(),
  })
  .strict()
export const profile = z
  .object({
    name: z.string().trim().min(1).max(100),
    briefDate: z.iso.date(),
    minSeconds: z.number().min(0).max(3600),
    maxSeconds: z.number().min(0.5).max(3600),
    requireTitle: z.boolean(),
    requireCaptions: z.boolean(),
    requireLogo: z.boolean(),
    logo: overlayId.optional(),
    audio: z.enum(['optional', 'required', 'forbidden']),
    mood: z.enum(moods),
    notes: z.string().trim().max(2000),
    vocabulary: vocabularySchema.optional(),
    postRules: postRules.optional(),
  })
  .refine((p) => p.minSeconds <= p.maxSeconds)
const version = z.number().int().positive(),
  index = z.number().int().nonnegative()
const ballot = z.object({
  index,
  version,
  state: z.enum(decisions),
  note: z.string().trim().max(1200),
  seconds: z.number().int().min(0).max(86400),
})
export const selection = z.object({ version, indices: z.array(index).min(1).max(100) })

// Include only the cues used by this clip. Render reuse ignores unrelated edits
// and human notes. A changed brief must invalidate the review even if pixels match.
function digest(data: unknown) {
  return createHash('sha256')
    .update(
      JSON.stringify(data, (_, v) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
          : v,
      ),
    )
    .digest('hex')
}
export function cutKey(p: Project, i: number) {
  // Publication copy, overlay declarations and preview guides do not alter rendered pixels or audio.
  const { post, overlayDeclaration, safePlatform, ...c } = p.clips[i]
  return digest([c, clipCues(c, p.cues)])
}
function decisionKey(p: Project, i: number, cut = cutKey(p, i)) {
  const { overlayDeclaration } = p.clips[i]
  return digest(
    overlayDeclaration
      ? [p.id, i, cut, p.campaign, overlayDeclaration]
      : [p.id, i, cut, p.campaign],
  )
}
function current(store: Store, id: string, v: number) {
  const p = store.read(id)
  if (p.version !== v) throw Error('CONFLICT')
  return p
}
export function decide(store: Store, id: string, data: unknown) {
  const d = ballot.parse(data)
  const p = current(store, id, d.version)
  if (!p.clips[d.index]) throw Error('INVALID_RANGE')
  const key = decisionKey(p, d.index)
  const previous = last(store, key)
  const result = { ...d, seconds: (previous?.seconds ?? 0) + d.seconds }
  store.db
    .prepare('INSERT INTO decisions(fingerprint,body) VALUES (?,?)')
    .run(key, JSON.stringify(result))
  return result
}
function last(store: Store, key: string): Decision | undefined {
  const row = store.db
    .prepare('SELECT body FROM decisions WHERE fingerprint=? ORDER BY rowid DESC LIMIT 1')
    .get(key)
  return row ? JSON.parse(String(row.body)) : undefined
}
export function batch(store: Store, id: string) {
  return batchSnapshot(store, store.read(id), store.jobs())
}

export function batchSnapshot(store: Store, p: Project, records: Job[]) {
  const history = new Map<number, Project>()
  const jobs = records.filter((j) => j.project === p.id && j.status === 'done')
  const rows: BatchRow[] = p.clips.map((clip, index) => {
    const key = cutKey(p, index)
    const job = jobs.find((j) => {
      if (j.index !== index) return false
      if (j.version === p.version) return true
      if (!history.has(j.version)) history.set(j.version, store.read(p.id, j.version))
      return cutKey(history.get(j.version)!, index) === key
    })
    return {
      index,
      flags: checks(p, index),
      postFlags: postChecks(p, index),
      decision: last(store, decisionKey(p, index, key)),
      job: job?.id,
    }
  })
  return { version: p.version, rows }
}
export function queueBatch(store: Store, id: string, data: unknown) {
  const d = selection.parse(data)
  const p = current(store, id, d.version)
  const indices = [...new Set(d.indices)]
  if (indices.some((i) => !p.clips[i])) throw Error('INVALID_RANGE')
  store.db.exec('BEGIN IMMEDIATE')
  try {
    const jobs = indices.map((i) => store.enqueue(id, d.version, i))
    store.db.exec('COMMIT')
    return jobs
  } catch (err) {
    store.db.exec('ROLLBACK')
    throw err
  }
}
