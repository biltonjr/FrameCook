import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

export const overlayId = z.string().regex(/^[0-9a-f]{64}$/)
export const overlayPath = (home: string, id: string) =>
  join(home, 'overlays', overlayId.parse(id) + '.png')

function digest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex')
}

export async function registerOverlay(
  file: string,
  home = process.env.FRAMECOOK_HOME || '.framecook',
) {
  if ((await stat(file)).size > 10 * 1024 ** 2) throw Error('OVERLAY_TOO_LARGE')
  const png = await readFile(file)
  if (
    png.length < 33 ||
    png.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
    png.toString('ascii', 12, 16) !== 'IHDR' ||
    png.readUInt32BE(16) !== 1080 ||
    png.readUInt32BE(20) !== 1920 ||
    png[25] !== 6
  )
    throw Error('EXPECTED_RGBA_PNG_1080_1920')
  const overlay = digest(png)
  await mkdir(join(home, 'overlays'), { recursive: true, mode: 0o700 })
  await writeFile(overlayPath(home, overlay), png, { mode: 0o600, flag: 'wx' }).catch((e) => {
    if (e.code !== 'EEXIST') throw e
  })
  await loadOverlay(home, overlay)
  return { overlay }
}

export async function loadOverlay(home: string, id: string) {
  const png = await readFile(overlayPath(home, id))
  if (digest(png) !== id) throw Error('CHANGED_OVERLAY')
  return png
}
