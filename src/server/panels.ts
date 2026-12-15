import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  panelFileLimit,
  panelHeight,
  panelId,
  panelWidth,
  type PanelImage,
} from '../panels.ts'

const run = promisify(execFile)
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const imageFormats = ['png_pipe', 'jpeg_pipe', 'webp_pipe', 'image2']
const imageCodecs = ['png', 'mjpeg', 'webp']

export function panelFile(home: string, id: string) {
  return join(home, 'panels', panelId.parse(id) + '.png')
}

function panelMetaFile(home: string, id: string) {
  return join(home, 'panels', panelId.parse(id) + '.json')
}

// Normalize an authorized still image into a private 1080 x 960 PNG panel.
// The bottom half is reusable across clips and always fills its 50/50 frame.
export async function importPanel(
  home: string,
  filePath: string,
  name: string,
): Promise<PanelImage> {
  const dir = join(home, 'panels')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const tmp = join(dir, '.' + randomUUID() + '.png')
  try {
    const input = [
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-i',
      filePath,
    ]
    const { stdout } = await run(
      'ffprobe',
      [
        ...input,
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height,codec_name:format=format_name',
        '-of',
        'json',
      ],
      { timeout: 10000 },
    )
    const info = JSON.parse(stdout)
    const stream = info.streams?.[0]
    const format = String(info.format?.format_name ?? '')
    if (
      !stream?.width ||
      !stream?.height ||
      !imageFormats.includes(format) ||
      !imageCodecs.includes(String(stream.codec_name ?? '')) ||
      stream.width * stream.height > 24_000_000
    )
      throw Error('INVALID_MEDIA')
    await run(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-nostdin',
        '-threads',
        '2',
        ...input,
        '-map',
        '0:v:0',
        '-an',
        '-map_metadata',
        '-1',
        '-map_chapters',
        '-1',
        '-vf',
        `scale=${panelWidth}:${panelHeight}:force_original_aspect_ratio=increase,crop=${panelWidth}:${panelHeight},setsar=1`,
        '-frames:v',
        '1',
        '-c:v',
        'png',
        '-pix_fmt',
        'rgb24',
        tmp,
      ],
      { timeout: 30000 },
    )
    const png = await readFile(tmp)
    if (
      png.length > panelFileLimit ||
      png.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      png.readUInt32BE(16) !== panelWidth ||
      png.readUInt32BE(20) !== panelHeight
    )
      throw Error('INVALID_MEDIA')
    const id = hash(png)
    await writeFile(panelFile(home, id), png, { mode: 0o600, flag: 'wx' }).catch((e) => {
      if (e.code !== 'EEXIST') throw e
    })
    const meta: PanelImage = {
      id,
      name: name.trim().slice(0, 100) || 'Bottom panel',
      width: panelWidth,
      height: panelHeight,
    }
    await writeFile(panelMetaFile(home, id), JSON.stringify(meta), {
      mode: 0o600,
      flag: 'wx',
    }).catch((e) => {
      if (e.code !== 'EEXIST') throw e
    })
    return JSON.parse(await readFile(panelMetaFile(home, id), 'utf8')) as PanelImage
  } finally {
    await rm(tmp, { force: true })
  }
}

export async function loadPanel(home: string, id: string) {
  const png = await readFile(panelFile(home, id)).catch(() => {
    throw Error('MISSING_PANEL_IMAGE')
  })
  if (hash(png) !== id) throw Error('CHANGED_PANEL_IMAGE')
  return png
}

export async function listPanels(home: string): Promise<PanelImage[]> {
  const files = await readdir(join(home, 'panels')).catch((e) => {
    if (e.code === 'ENOENT') return [] as string[]
    throw e
  })
  const rows = await Promise.all(
    files
      .filter((f) => /^[0-9a-f]{64}\.json$/.test(f))
      .map(
        async (f) =>
          JSON.parse(await readFile(join(home, 'panels', f), 'utf8')) as PanelImage,
      ),
  )
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}
