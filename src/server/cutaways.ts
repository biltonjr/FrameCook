import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { insertCardBox, insertLimit, insertModes, maxInserts, type Cutaway } from '../cutaways.ts'
import { SECOND } from '../time.ts'

const run = promisify(execFile)
const id = z.string().regex(/^[a-f0-9]{64}$/)
const us = z.number().int().nonnegative()
export const inserts = z
  .array(
    z.object({
      asset: id,
      at: us,
      duration: us.positive().max(insertLimit),
      offset: us.max(insertLimit),
      mode: z.enum(insertModes).optional(),
    }),
  )
  .max(maxInserts)
  .refine((items) =>
    items.every(
      (i, n) =>
        i.offset + i.duration <= insertLimit &&
        (!n || i.at >= items[n - 1].at + items[n - 1].duration),
    ),
  )
export const insertFile = (root: string, asset: string) =>
  join(root, 'cutaways', id.parse(asset) + '.mp4')
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex')

// Decode a bounded local input once, strip metadata and discard all audio.
export async function importInsert(root: string, path: string) {
  const dir = join(root, 'cutaways')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const out = join(dir, randomUUID() + '.mp4')
  try {
    const input = [
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-format_whitelist',
      'mov,matroska,webm,png_pipe,jpeg_pipe',
      '-i',
      path,
    ]
    const { stdout } = await run(
      'ffprobe',
      [
        ...input,
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=codec_name,width,height:format=format_name',
        '-of',
        'json',
      ],
      { timeout: 10000 },
    )
    const info = JSON.parse(stdout)
    const stream = info.streams[0]
    if (
      !stream ||
      !stream.width ||
      !stream.height ||
      stream.width * stream.height > 18000000 ||
      stream.width > 5 * stream.height ||
      stream.height > 5 * stream.width
    )
      throw Error('INVALID_MEDIA')
    const image = ['png_pipe', 'jpeg_pipe'].includes(info.format.format_name)
    await run(
      'ffmpeg',
      [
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
        "scale=w='min(1080,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=30" +
          (image ? ',tpad=stop_mode=clone:stop_duration=8' : ''),
        '-t',
        '8',
        '-c:v',
        'libx264',
        '-threads',
        '2',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'veryfast',
        '-crf',
        '18',
        '-maxrate',
        '10M',
        '-bufsize',
        '12M',
        '-movflags',
        '+faststart',
        out,
      ],
      { timeout: 90000 },
    )
    const duration = await lengthOf(out)
    if (!(duration >= 300000 && duration <= insertLimit)) throw Error('SHORT_INSERT')
    const asset = hash(await readFile(out))
    await rename(out, insertFile(root, asset))
    return { asset, duration }
  } finally {
    await rm(out, { force: true })
  }
}
async function lengthOf(out: string) {
  const probe = await run(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'stream=nb_frames',
      '-select_streams',
      'v:0',
      '-of',
      'csv=p=0',
      out,
    ],
    { timeout: 5000 },
  )
  return Math.floor((Number(probe.stdout) * SECOND) / 30)
}
export async function verifiedInsert(root: string, item: Cutaway) {
  const { asset } = item
  if (!((await lengthOf(insertFile(root, asset))) >= item.duration + item.offset))
    throw Error('INVALID_INSERT_RANGE')
  const data = await readFile(insertFile(root, asset))
  if (hash(data) !== asset) throw Error('CHANGED_INSERT')
  return data
}

export function insertFilter(items: Cutaway[], start: number, height: number) {
  return items
    .map(({ at, duration, offset, mode }, i) => {
      const from = (at - start) / SECOND
      const until = from + duration / SECOND
      if (mode === 'card') {
        const box = insertCardBox(height)
        const padW = box.width + box.border * 2
        const padH = box.height + box.border * 2
        return (
          '[main' +
          i +
          '];movie=insert' +
          i +
          '.mp4:dec_threads=1,trim=start=' +
          offset / SECOND +
          ':duration=' +
          duration / SECOND +
          ',setpts=PTS-STARTPTS+' +
          from +
          '/TB,scale=' +
          box.width +
          ':' +
          box.height +
          ':force_original_aspect_ratio=increase,crop=' +
          box.width +
          ':' +
          box.height +
          ',pad=' +
          padW +
          ':' +
          padH +
          ':' +
          box.border +
          ':' +
          box.border +
          ':color=0xfafaf7,setsar=1[cut' +
          i +
          '];[main' +
          i +
          '][cut' +
          i +
          ']overlay=x=' +
          (box.x - box.border) +
          ":y='" +
          (box.y - box.border) +
          '+36*pow(max(0,1-(t-' +
          from +
          ")/0.16),2)':enable='gte(t," +
          from +
          ')*lt(t,' +
          until +
          ")'"
        )
      }
      return (
        '[main' +
        i +
        '];movie=insert' +
        i +
        '.mp4:dec_threads=1,trim=start=' +
        offset / SECOND +
        ':duration=' +
        duration / SECOND +
        ',setpts=PTS-STARTPTS+' +
        from +
        '/TB,scale=1080:' +
        height +
        ':force_original_aspect_ratio=increase,crop=1080:' +
        height +
        ',setsar=1[cut' +
        i +
        '];[main' +
        i +
        '][cut' +
        i +
        "]overlay=enable='gte(t," +
        from +
        ')*lt(t,' +
        until +
        ")'"
      )
    })
    .join('')
}
