import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rename, rm, stat, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { probe } from './media.ts'

const run = promisify(execFile)
const restrict = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm']

export function proxyPath(home: string, id: string) {
  return join(home, 'proxies', id + '.mp4')
}

export async function proxyStatus(home: string, id: string) {
  const file = proxyPath(home, id)
  if (!existsSync(file)) return { ready: false as const }
  try {
    const [info, meta] = await Promise.all([stat(file), probe(file)])
    return {
      ready: true as const,
      bytes: info.size,
      width: meta.width,
      height: meta.height,
      duration: meta.duration,
    }
  } catch {
    return { ready: false as const }
  }
}

let active = false

// Generate a lightweight 480p faststart edit proxy without altering the original source.
export async function ensureProxy(home: string, id: string, source: string) {
  const existing = await proxyStatus(home, id)
  const srcStat = await stat(source)
  if (existing.ready) {
    return { ...existing, originalBytes: srcStat.size, cached: true, elapsedMs: 0, syncDeltaMs: 0 }
  }
  if (active) throw Error('PROXY_BUSY')
  const { bsize, bavail } = await statfs(home)
  if (bsize * bavail < 512 * 1024 ** 2) throw Error('LOW_SPACE')
  const dir = join(home, 'proxies')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const target = proxyPath(home, id)
  const temp = join(dir, '.' + id + '.mp4')
  active = true
  const started = Date.now()
  try {
    const original = await probe(source)
    await run(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-nostdin',
        '-threads',
        '2',
        '-filter_threads',
        '2',
        ...restrict,
        '-i',
        source,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-vf',
        'scale=-2:min(ih\\,480)',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '28',
        '-g',
        '30',
        '-pix_fmt',
        'yuv420p',
        ...(original.audio ? ['-c:a', 'aac', '-b:a', '96k'] : []),
        '-movflags',
        '+faststart',
        '-map_metadata',
        '-1',
        temp,
      ],
      { timeout: 600000 },
    )
    const out = await probe(temp)
    const syncDeltaMs = Math.round(Math.abs(out.duration - original.duration) / 1000)
    if (syncDeltaMs > 250) throw Error('PROXY_SYNC_DRIFT')
    await rename(temp, target)
    const outStat = await stat(target)
    return {
      ready: true as const,
      cached: false,
      width: out.width,
      height: out.height,
      duration: out.duration,
      bytes: outStat.size,
      originalBytes: srcStat.size,
      elapsedMs: Date.now() - started,
      syncDeltaMs,
    }
  } catch (err) {
    await rm(temp, { force: true })
    throw err
  } finally {
    active = false
  }
}
