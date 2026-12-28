import { z } from 'zod'
import { reading } from './reading.ts'
import type { Store } from './store.ts'

const text = z.string().trim().min(1).max(240)
const draft = z.strictObject({
  version: z.int().positive(),
  sequence: z.int().nonnegative(),
  done: text,
  pending: text.optional(),
  next: text,
})

export function handoff(store: Store, id: string) {
  const p = store.read(id)
  const { stage, reviewedCues, totalCues, next } = reading(store, p).status
  const latest = store.db
    .prepare(
      'SELECT sequence, version, body FROM handoffs WHERE project=? ORDER BY sequence DESC LIMIT 1',
    )
    .get(id)
  const stale = !!latest && latest.version !== p.version
  return {
    project: id,
    version: p.version,
    clipCount: p.clips.length,
    reading: { stage, reviewedCues, totalCues, nextBlock: next?.block ?? null },
    sequence: latest?.sequence ?? 0,
    stale,
    note: latest && !stale ? JSON.parse(String(latest.body)) : null,
  }
}

export function archivedNote(store: Store, id: string, sequence: number) {
  const row = store.db
    .prepare('SELECT version, body FROM handoffs WHERE project=? AND sequence=?')
    .get(id, sequence)
  if (!row) throw Error('NOT_FOUND')
  return { project: id, sequence, version: row.version, note: JSON.parse(String(row.body)) }
}

export function saveHandoff(store: Store, id: string, raw: unknown) {
  const { version, sequence, ...fields } = draft.parse(raw)
  const note = { ...fields, savedAt: new Date().toISOString() }
  // Check the current edit and the latest handoff in the same atomic write.
  const result = store.db
    .prepare(
      `
    INSERT INTO handoffs(project, sequence, version, body)
    SELECT ?, ?, ?, ?
    WHERE (SELECT max(version) FROM revisions WHERE id=?) = ?
      AND (SELECT coalesce(max(sequence), 0) FROM handoffs WHERE project=?) = ?
  `,
    )
    .run(id, sequence + 1, version, JSON.stringify(note), id, version, id, sequence)
  if (!result.changes) throw Error('CONFLICT')
  return { project: id, version, sequence: sequence + 1 }
}
