// Local authoring only. The HTTP service must never accept HTML or launch authored code.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
  access,
} from 'node:fs/promises'
import { join, resolve, basename, relative, isAbsolute, sep } from 'node:path'
import { motionTemplate } from './motion-templates.ts'
import { fps } from '../graphics.ts'
import { motionAssetId } from '../motion-assets.ts'
import { SECOND } from '../time.ts'
import { composition, projectInfo, renderCustomMotion } from './graphics.ts'
import { importMotionAsset, motionPreviewFile, verifiedMotionAsset } from './motion-assets.ts'

export function libraryId(home: string) {
  return createHash('sha256').update(resolve(home)).digest('hex')
}

// Copy a dedicated project, including nested compositions, fonts and scripts.
// Exclude secrets, dependency trees and HyperFrames' own generated history.
async function snapshot(dir: string, dest?: string) {
  const digest = createHash('sha256').update('framecook-scene-v1')
  async function visit(folder: string) {
    for (const name of (await readdir(join(dir, folder))).sort()) {
      if (name.startsWith('.') || ['node_modules', 'renders'].includes(name)) continue
      const path = join(folder, name)
      const file = join(dir, path)
      const info = await lstat(file)
      if (info.isDirectory()) {
        if (dest) await mkdir(join(dest, path))
        await visit(path)
      } else {
        if (!info.isFile()) throw Error('UNSAFE_SCENE_FILE')
        const target = dest ? join(dest, path) : file
        if (dest) await copyFile(file, target)
        const hash = createHash('sha256')
        for await (const chunk of createReadStream(target)) hash.update(chunk)
        digest.update(JSON.stringify([path, hash.digest('hex')]))
      }
    }
  }
  await visit('')
  return digest.digest('hex')
}

export async function checkoutScene(home: string, key: string, dest: string) {
  const src = join(home, 'motion-scenes', motionAssetId.parse(key), 'source')
  const child = relative(resolve(src), resolve(dest))
  if (!isAbsolute(child) && child !== '..' && !child.startsWith('..' + sep))
    throw Error('INVALID_DESTINATION')
  await mkdir(dest, { mode: 0o700 })
  try {
    if ((await snapshot(src, dest)) !== key) throw Error('CHANGED_SCENE')
    return { scene: key, directory: resolve(dest) }
  } catch (e) {
    await rm(dest, { recursive: true, force: true })
    throw e
  }
}

export interface SceneOptions {
  width?: number
  height?: number
  durationUs?: number
  props?: Record<string, unknown>
  name?: string
}
export async function renderScene(home: string, entry: string, options: SceneOptions) {
  if (entry.startsWith('@')) {
    const template = motionTemplate(entry, options)
    return renderScene(home, template.entry, template.options)
  }
  const root = join(home, 'motion-scenes')
  const input = resolve(entry)
  const entryInfo = await lstat(input)
  const native = entryInfo.isDirectory()
  if (!native && !entryInfo.isFile()) throw Error('UNSAFE_SCENE_FILE')
  const child = relative(input, root)
  if (native && child !== '..' && !child.startsWith('..' + sep) && !isAbsolute(child))
    throw Error('USE_DEDICATED_SCENE_DIRECTORY')
  await mkdir(root, { recursive: true, mode: 0o700 })
  const dir = await mkdtemp(join(root, '.draft-'))
  try {
    const source = join(dir, 'source')
    await mkdir(source)
    const index = join(source, 'index.html')
    let scene: string
    if (native) {
      if (options.props) throw Error('PROPS_REQUIRE_FRAGMENT')
      scene = await snapshot(input, source)
    } else {
      if (!/\.html?$/i.test(entry)) throw Error('INVALID_MOTION_ENTRY')
      const body = await readFile(input, 'utf8')
      const full = /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(body)
      if (full && options.props) throw Error('PROPS_REQUIRE_FRAGMENT')
      await writeFile(
        index,
        full
          ? body
          : composition(
              body,
              options.width ?? 1080,
              options.height ?? 1920,
              Math.round(((options.durationUs ?? 3 * SECOND) * fps) / SECOND),
              options.props,
            ),
      )
      scene = await snapshot(source)
    }
    await access(index)
    const dest = join(root, scene)
    const info = await projectInfo(source)
    const width = options.width ?? info.width,
      height = options.height ?? info.height,
      durationUs = options.durationUs ?? info.durationUs
    const renderKey = createHash('sha256')
      .update(JSON.stringify([info.version, fps, width, height, durationUs]))
      .digest('hex')
    const record = join(dest, renderKey + '.json')
    try {
      const id = motionAssetId.parse(JSON.parse(await readFile(record, 'utf8')).id)
      const { meta } = await verifiedMotionAsset(home, { asset: id })
      await access(motionPreviewFile(home, id))
      return { ...meta, scene, cached: true }
    } catch (e) {
      if (
        (e as NodeJS.ErrnoException).code !== 'ENOENT' &&
        (e as Error).message !== 'MISSING_MOTION_ASSET'
      )
        throw e
    }
    const rendered = await renderCustomMotion(index, { width, height, durationUs }, source, dir)
    const asset = await importMotionAsset(
      home,
      rendered.movPath,
      options.name || basename(input).replace(/\.html?$/i, ''),
      true,
    )
    await mkdir(dest, { recursive: true })
    await rename(source, join(dest, 'source')).catch(async (e) => {
      if (
        !['ENOTEMPTY', 'EEXIST'].includes(e.code) ||
        (await snapshot(join(dest, 'source'))) !== scene
      )
        throw e
    })
    const tmp = join(dir, 'record.json')
    await writeFile(tmp, JSON.stringify({ id: asset.id }))
    await rename(tmp, record)
    return { ...asset, scene, cached: false }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
