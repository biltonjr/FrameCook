import { randomUUID } from 'node:crypto'
import {
  copyFile,
  mkdir,
  rename,
  rm,
  lstat,
  readFile,
  readdir,
  statfs,
  writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'
import { ZipFile } from 'yazl'
import type { Response } from 'express'
import { z } from 'zod'
import { audit } from '../audit.ts'
import { platforms } from '../layout.ts'
import { basePost, tailorClipPosts } from '../post.ts'
import { review } from '../review.ts'
import { clipCues, clipSegments } from '../segments.ts'
import { clock } from '../time.ts'
import type { Job } from '../model.ts'
import { batch, selection } from './batch.ts'
import type { Store } from './store.ts'

export type Report = Omit<Awaited<ReturnType<typeof audit>>, 'sheet'>
const mediaFiles = ['clip.mp4', 'clip.ass', 'clip.srt']
const included = [...mediaFiles, 'review.jpg', 'post.txt', 'source.txt']
const platformPostFiles = platforms.map((p) => 'post-' + p + '.txt')
const stringify = (v: unknown) => JSON.stringify(v, null, 2) + '\n'
async function fileStamp(path: string) {
  const s = await lstat(path, { bigint: true })
  if (!s.isFile()) throw Error('MISSING_EXPORT')
  return [s.ino, s.size, s.mtimeNs, s.ctimeNs].join('-')
}

// Serialize the costly decodes on a small laptop. Reuse only an unchanged MP4.
export function deliveries(store: Store, home: string) {
  const root = join(home, 'deliveries')
  const output = (job: Job) => join(home, 'exports', job.id)
  let queue = Promise.resolve()
  const pending = new Map<string, Promise<Report>>()
  function inspect(job: Job) {
    if (job.status !== 'done') throw Error('JOB_NOT_READY')
    const existing = pending.get(job.id)
    if (existing) return existing
    const task = queue
      .then(async () => {
        const file = join(output(job), 'clip.mp4')
        const stamp = await fileStamp(file)
        const row = store.db
          .prepare('SELECT body FROM audits WHERE job=? AND stamp=?')
          .get(job.id, stamp)
        if (
          row &&
          (await lstat(join(output(job), 'review.jpg')).then(
            (s) => s.isFile(),
            () => false,
          ))
        )
          return JSON.parse(String(row.body)) as Report
        const { sheet, ...report } = await audit(job, home)
        if ((await fileStamp(file)) !== stamp) throw Error('CHANGED_EXPORT')
        store.db
          .prepare('INSERT OR REPLACE INTO audits(job,stamp,body) VALUES(?,?,?)')
          .run(job.id, stamp, JSON.stringify(report))
        return report
      })
      .finally(() => pending.delete(job.id))
    pending.set(job.id, task)
    queue = task.then(
      () => {},
      () => {},
    )
    return task
  }
  let preparing = false
  async function prepare(project: string, raw: unknown) {
    const { version, indices } = selection.parse(raw)
    const p = store.read(project)
    if (version !== p.version) throw Error('CONFLICT')
    if (preparing) throw Error('DELIVERY_BUSY')
    const { rows } = batch(store, project)
    const jobs = store.jobs()
    const chosen = [...new Set(indices)].map((index) => {
      const row = rows[index]
      if (!row) throw Error('INVALID_RANGE')
      const job = jobs.find((j) => j.id === row.job)
      if (!job) throw Error('JOB_NOT_READY')
      return { index, row, job }
    })
    const id = randomUUID(),
      temp = join(root, '.' + id),
      folder = join(root, id)
    preparing = true
    try {
      let bytes = 0
      for (const { job } of chosen)
        for (const name of mediaFiles) {
          const s = await lstat(join(output(job), name)).catch(() => null)
          if (!s?.isFile()) throw Error('MISSING_EXPORT')
          bytes += s.size
        }
      const { bavail, bsize } = await statfs(home)
      if (bavail * bsize < bytes + 512 * 1024 ** 2) throw Error('LOW_SPACE')
      await mkdir(temp, { recursive: true, mode: 0o700 })
      const items = []
      for (const { index, row, job } of chosen) {
        const clip = p.clips[index]
        const number = String(index + 1).padStart(3, '0')
        const target = join(temp, number)
        await mkdir(target, { mode: 0o700 })
        const original = join(output(job), 'clip.mp4')
        const stamp = await fileStamp(original)
        const report = await inspect(job)
        for (const file of [...mediaFiles, 'review.jpg']) {
          const from = join(output(job), file)
          await fileStamp(from)
          await copyFile(from, join(target, file))
        }
        if ((await fileStamp(original)) !== stamp) throw Error('CHANGED_EXPORT')
        const details = review(p, index)
        const post = basePost(clip, details.hook)
        const tailored = tailorClipPosts(clip, p.campaign?.postRules, details.hook)
        const platformPosts = Object.fromEntries(
          platforms.map((plat) => {
            const { fileText: _fileText, ...summary } = tailored[plat]
            return [plat, summary]
          }),
        )
        const platformAlerts = platforms.flatMap((plat) =>
          tailored[plat].warnings.map((w) => plat + ':' + w),
        )
        const videoChecks = [...new Set([...row.flags, ...report.flags, ...details.flags])]
        if (details.estimatedWordTiming) videoChecks.push('ESTIMATED_TIMING')
        if (report.quietAtSeconds.length) videoChecks.push('CHECK_PAUSES')
        const copyChecks = [...row.postFlags]
        if (!clip.post) copyChecks.push('DRAFT_COPY')
        const manualChecks = details.postManualChecks ?? []
        const checks = [...new Set([...videoChecks, ...copyChecks])]
        const segs = clipSegments(clip)
        const item = {
          index,
          folder: number,
          job: job.id,
          renderVersion: job.version,
          title: clip.title,
          start: clip.start,
          end: clip.end,
          ...(clip.segments?.length ? { segments: segs } : {}),
          hook: details.hook,
          ...(details.overlay ? { overlay: details.overlay } : {}),
          post,
          platformPosts,
          ...(details.vocabulary?.length ? { vocabulary: details.vocabulary } : {}),
          checks,
          videoChecks,
          postChecks: copyChecks,
          ...(manualChecks.length ? { manualChecks } : {}),
          decision: row.decision ?? { state: 'pending' },
          timing: details.timing,
          related: details.related,
          report,
        }
        items.push(item)
        await writeFile(
          join(target, 'post.txt'),
          [post.title, post.description, post.hashtags].filter(Boolean).join('\n\n') + '\n',
        )
        for (const plat of platforms) {
          await writeFile(join(target, 'post-' + plat + '.txt'), tailored[plat].fileText)
        }
        await writeFile(
          join(target, 'source.txt'),
          [
            p.name + ' · v' + version,
            clip.segments?.length
              ? segs
                  .map(
                    (s) =>
                      clock(s.outStart, true) +
                      ' – ' +
                      clock(s.outEnd, true) +
                      ' ← ' +
                      clock(s.start, true) +
                      ' – ' +
                      clock(s.end, true),
                  )
                  .join(' | ')
              : clock(clip.start, true) + ' – ' + clock(clip.end, true),
            job.id + ' · v' + job.version,
            p.campaign?.name,
            p.campaign?.notes,
            row.decision?.note,
            videoChecks.length ? 'Video: ' + videoChecks.join(' · ') : '',
            copyChecks.length ? 'Post: ' + copyChecks.join(' · ') : '',
            platformAlerts.length ? 'Platforms: ' + platformAlerts.join(' · ') : '',
            manualChecks.length ? 'Manual: ' + manualChecks.join(' · ') : '',
            ...clipCues(clip, p.cues).map((c) => clock(c.start, true) + '  ' + c.text),
          ]
            .filter(Boolean)
            .join('\n') + '\n',
        )
      }
      const manifest = {
        id,
        created: new Date().toISOString(),
        project,
        version,
        name: p.name,
        origin: p.origin,
        derivedFrom: p.derivedFrom,
        campaign: p.campaign,
        timebase: 'source microseconds',
        items,
      }
      await writeFile(join(temp, 'manifest.json'), stringify(manifest))
      // Never present a stale edit or review snapshot as the current selection.
      const latest = batch(store, project)
      if (
        latest.version !== version ||
        chosen.some(({ row, index }) => JSON.stringify(latest.rows[index]) !== JSON.stringify(row))
      )
        throw Error('CONFLICT')
      await rename(temp, folder)
      return {
        id,
        folder,
        version,
        items: items.map(({ index, checks, videoChecks, postChecks, report }) => ({
          index,
          checks,
          videoChecks,
          postChecks,
          report,
        })),
      }
    } catch (e) {
      await rm(temp, { recursive: true, force: true })
      throw e
    } finally {
      preparing = false
    }
  }
  async function history(project: string) {
    store.read(project)
    const entries = await readdir(root, { withFileTypes: true }).catch((e) => {
      if (e.code === 'ENOENT') return []
      throw e
    })
    const list = []
    for (const entry of entries) {
      if (!entry.isDirectory() || !z.uuid().safeParse(entry.name).success) continue
      const path = join(root, entry.name, 'manifest.json')
      try {
        await fileStamp(path)
        const m = JSON.parse(await readFile(path, 'utf8'))
        if (m.project !== project || m.id !== entry.name) continue
        if (
          typeof m.created !== 'string' ||
          !Number.isFinite(Date.parse(m.created)) ||
          !Number.isSafeInteger(m.version)
        )
          continue
        const clips = z
          .array(z.object({ index: z.number().int().nonnegative(), title: z.string().max(120) }))
          .max(100)
          .parse(m.items)
        list.push({ id: entry.name, version: m.version, created: m.created, clips })
      } catch {
        // An incomplete or removed archive must not hide other deliveries.
        continue
      }
    }
    return list.sort((a, b) => b.created.localeCompare(a.created))
  }
  async function download(id: string, res: Response) {
    const folder = join(root, z.uuid().parse(id))
    const dirs = await readdir(folder, { withFileTypes: true }).catch(() => {
      throw Error('NOT_FOUND')
    })
    const clipDirs = dirs.filter((d) => d.isDirectory() && /^\d{3}$/.test(d.name))
    const files = [
      'manifest.json',
      ...clipDirs.flatMap((d) => included.map((f) => d.name + '/' + f)),
    ]
    for (const d of clipDirs) {
      for (const f of platformPostFiles) {
        const rel = d.name + '/' + f
        const ok = await lstat(join(folder, rel)).then(
          (s) => s.isFile(),
          () => false,
        )
        if (ok) files.push(rel)
      }
    }
    for (const name of files) await fileStamp(join(folder, name))
    const zip = new ZipFile()
    zip.on('error', () => res.destroy())
    res.attachment('FrameCook-' + id.slice(0, 8) + '.zip')
    zip.outputStream.on('error', () => res.destroy()).pipe(res)
    for (const name of files)
      zip.addFile(join(folder, name), name, { compress: !name.endsWith('.mp4') })
    zip.end()
  }
  return { prepare, inspect, download, history }
}
