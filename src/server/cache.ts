import { lstat, readdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'

// Only reproducible intermediates. Never enumerate project media, registered assets or jobs.
const groups = [
  ['cache/segments', 'mkv'],
  ['cache/montage', 'mp4'],
  ['graphics', 'mov'],
] as const
export async function scanCache(root: string, limitBytes = Infinity) {
  if ((await lstat(join(root, 'cache')).catch(() => undefined))?.isSymbolicLink())
    throw Error('INVALID_CACHE')
  const entries: { path: string; size: number; time: number }[] = []
  for (const [dir, ext] of groups) {
    const folder = join(root, dir)
    try {
      if (!(await lstat(folder)).isDirectory()) continue
      const files = await readdir(folder, { withFileTypes: true })
      for (const file of files) {
        if (
          !file.isFile() ||
          !file.name.endsWith('.' + ext) ||
          !/^([a-f0-9]{64})\.[a-z0-9]+$/.test(file.name)
        )
          continue
        const path = join(folder, file.name)
        const info = await lstat(path)
        if (info.isFile()) entries.push({ path, size: info.size, time: info.mtimeMs })
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
  }
  let bytes = entries.reduce((sum, f) => sum + f.size, 0),
    removed = 0,
    freedBytes = 0
  if (bytes > limitBytes) {
    for (const entry of entries.sort((a, b) => a.time - b.time)) {
      if (bytes <= limitBytes) break
      await unlink(entry.path)
      bytes -= entry.size
      freedBytes += entry.size
      removed++
    }
  }
  return { files: entries.length - removed, bytes, removed, freedBytes }
}

// Exports and previews may run together. Eviction needs a quiet library.
export function mediaCache(root: string, limitBytes: number) {
  let users = 0
  let maintenance: ReturnType<typeof scanCache> | undefined
  let nextScan = 0
  function trim(limit: number) {
    if (users || maintenance) throw Error('CACHE_BUSY')
    maintenance = scanCache(root, limit).finally(() => {
      maintenance = undefined
    })
    return maintenance
  }
  async function use<T>(work: () => Promise<T>) {
    while (maintenance) await maintenance.catch(() => {})
    users++
    try {
      return await work()
    } finally {
      users--
      if (users === 0 && Date.now() >= nextScan) {
        nextScan = Date.now() + 60000
        void trim(limitBytes).catch(() => console.warn('CACHE_TRIM_FAILED'))
      }
    }
  }
  return {
    use,
    trim,
    report: async () => {
      await maintenance
      return scanCache(root)
    },
  }
}
