import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rename, rm, stat, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { hasActiveAudioClips } from '../audio.ts'
import { hasMotionLayers, hasVisibleLayers } from '../layers.ts'
import { hasSpeedChanges } from '../segments.ts'
import { cutKey } from './batch.ts'
import { render } from './media.ts'
import { edit, patch, validate, type Store } from './store.ts'

// v2 adds upper split-pane timed zooms; v3 adds segment speed changes, timeline layers and custom audio.
// v4 shares animation and tracking geometry between SVG and ASS; v5 adds transparent motion video layers.
// v6 invalidates pre-HyperFrames opening previews.
// v7 evaluates motion paths during export.
export const renderVersion = 7

const request = z.object({
  version: patch.shape.version,
  index: z.number().int().min(0).max(99),
  clip: edit,
  cues: patch.shape.cues.unwrap(),
})

export function previews(root: string, store: Store) {
  const folder = join(root, 'cache', 'previews')
  const path = (key: string) =>
    join(
      folder,
      z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .parse(key) + '.mp4',
    )
  let active = false

  async function prepare(id: string, data: unknown, signal: AbortSignal) {
    const { version, index, clip, cues } = request.parse(data)
    const project = store.read(id)
    if (project.version !== version) throw Error('CONFLICT')
    const draft = validate({ ...project, clips: [clip], cues })
    const cut = cutKey(draft, 0)
    const splitZoom = (layout: string | undefined) => layout === 'split' || layout === 'split-photo'
    const needsSplitZoom =
      (splitZoom(clip.layout) || clip.shots?.some((s) => splitZoom(s.layout))) &&
      (clip.zoomBeats?.length || clip.direction?.steps.some((s) => s.zoom && !s.disabled))
    const requiredVersion = clip.layers?.some((l) => l.kind === 'motion' && l.path?.length)
      ? renderVersion
      : clip.graphics
        ? 6
        : hasMotionLayers(clip)
          ? 5
          : hasVisibleLayers(clip) || hasSpeedChanges(clip)
            ? 4
            : hasActiveAudioClips(clip)
              ? 3
              : needsSplitZoom
                ? 2
                : 1
    for (const job of store.jobs()) {
      if (job.project !== id || job.index !== index || job.status !== 'done') continue
      if ((job.renderVersion ?? 1) < requiredVersion) continue
      const saved = store.read(id, job.version)
      if (cutKey(saved, index) !== cut) continue
      // Direction steps can also refer to cue indices outside the retained spans.
      if (clip.direction && JSON.stringify(saved.cues) !== JSON.stringify(cues)) continue
      if (existsSync(join(root, 'exports', job.id, 'clip.mp4')))
        return '/api/jobs/' + job.id + '/clip.mp4'
    }
    const key = createHash('sha256')
      .update(JSON.stringify([id, cut, clip.direction && cues, requiredVersion]))
      .digest('hex')
    const url = '/api/previews/' + key
    if (existsSync(path(key))) return url
    if (active) throw Error('PREVIEW_BUSY')
    active = true
    try {
      const { bsize, bavail } = await statfs(root)
      if (bsize * bavail < 512 * 1024 ** 2) throw Error('LOW_SPACE')
      await mkdir(folder, { recursive: true, mode: 0o700 })
      const dir = await mkdtemp(join(folder, '.work-'))
      try {
        signal.throwIfAborted()
        await render(
          join(root, project.id + '.video'),
          dir,
          clip,
          cues,
          () => {},
          root,
          undefined,
          undefined,
          { signal },
        )
        signal.throwIfAborted()
        await rename(join(dir, 'clip.mp4'), path(key))
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
      const files = (await readdir(folder)).filter(
        (name) => /^[a-f0-9]{64}\.mp4$/.test(name) && name !== key + '.mp4',
      )
      const older = await Promise.all(
        files.map(async (name) => ({ name, time: (await stat(join(folder, name))).mtimeMs })),
      )
      for (const file of older.sort((a, b) => b.time - a.time).slice(3))
        await rm(join(folder, file.name), { force: true })
      return url
    } finally {
      active = false
    }
  }
  return { prepare, path }
}
