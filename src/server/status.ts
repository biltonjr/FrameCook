import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { batchSnapshot } from './batch.ts'
import { motionReady } from './graphics.ts'
import { ocrReady } from './ocr.ts'
import { proxyPath } from './proxy.ts'
import { trackerReady, visionReady } from './vision.ts'
import type { Store } from './store.ts'

const pkg = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8'),
) as { version: string }

// Read-only operational snapshot for agent handoffs. Never includes transcript text.
export function serviceStatus(store: Store, root: string, startedAt: number, compact = false) {
  const health = {
    ok: true,
    appVersion: pkg.version,
    uptimeSeconds: Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
    timebase: 'microseconds',
    capabilities: {
      motion: motionReady(),
      vision: visionReady(),
      tracker: trackerReady(),
      ocr: ocrReady(),
      speech: existsSync(resolve('.framecook-tools/vosk-model-small-es-0.42')),
    },
  }
  const allJobs = store.jobs(compact)
  const activeJobs = allJobs
    .filter((j) => j.status === 'running' || j.status === 'waiting')
    .map(({ id, project, version, index, label, status, progress, motion }) => ({
      id,
      project,
      version,
      index,
      label,
      status,
      progress,
      ...(motion ? { motion } : {}),
    }))
  if (compact) return { ...health, activeJobs, projectCount: store.projectCount() }
  const recentRenders = allJobs
    .filter((j) => j.status === 'done' || j.status === 'failed')
    .slice(0, 10)
    .map(({ id, project, version, index, label, status, encoder, error, metrics }) => ({
      id,
      project,
      version,
      index,
      label,
      status,
      ...(encoder ? { encoder } : {}),
      ...(error ? { error } : {}),
      ...(metrics ? { metrics } : {}),
    }))

  const pendingDecisions: {
    project: string
    name: string
    version: number
    index: number
    title: string
    state: string
    rendered: boolean
    flags: string[]
    postFlags: string[]
  }[] = []
  let pendingTotal = 0

  const jobsByProject = new Map<string, typeof allJobs>()
  for (const job of allJobs) {
    const group = jobsByProject.get(job.project)
    if (group) group.push(job)
    else jobsByProject.set(job.project, [job])
  }
  const projects = store.list().map((summary) => {
    const p = store.read(summary.id)
    const { rows } = batchSnapshot(store, p, jobsByProject.get(p.id) ?? [])
    const counts = { keep: 0, changes: 0, skip: 0, pending: 0 }
    let renderedClips = 0
    let videoWarnings = 0
    let postWarnings = 0
    for (const row of rows) {
      const state = row.decision?.state ?? 'pending'
      counts[state]++
      if (row.job) renderedClips++
      if (row.flags.length) videoWarnings++
      if (row.postFlags.length) postWarnings++
      if (state === 'pending' || state === 'changes') {
        pendingTotal++
        if (pendingDecisions.length < 50) {
          pendingDecisions.push({
            project: p.id,
            name: p.name,
            version: p.version,
            index: row.index,
            title: p.clips[row.index]?.title ?? '',
            state,
            rendered: !!row.job,
            flags: row.flags,
            postFlags: row.postFlags,
          })
        }
      }
    }
    return {
      id: p.id,
      name: p.name,
      version: p.version,
      duration: p.duration,
      clips: p.clips.length,
      cues: p.cues.length,
      campaign: p.campaign?.name ?? null,
      proxyReady: existsSync(proxyPath(root, p.id)),
      renderedClips,
      videoWarnings,
      postWarnings,
      decisions: counts,
    }
  })

  return {
    ...health,
    activeJobs,
    recentRenders,
    projects,
    pendingTotal,
    pendingDecisions,
  }
}
