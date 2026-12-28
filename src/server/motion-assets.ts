import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { link, copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { motionGeometry, type PlacedLayer } from '../layers.ts'
import {
  minMotionAssetDuration,
  motionAssetId,
  motionAssetLimit,
  type MotionAsset,
} from '../motion-assets.ts'
import { SECOND } from '../time.ts'

const run = promisify(execFile)
async function hash(file: string) {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(file)) h.update(chunk)
  return h.digest('hex')
}

export async function stageMotion(source: string, target: string) {
  await link(source, target).catch(async (e) => {
    if (e.code !== 'EXDEV') throw e
    await copyFile(source, target)
  })
}

export function motionAssetFile(home: string, id: string) {
  return join(home, 'motion-assets', motionAssetId.parse(id) + '.mov')
}

export function motionPreviewFile(home: string, id: string) {
  return join(home, 'motion-assets', motionAssetId.parse(id) + '.webm')
}

function motionMetaFile(home: string, id: string) {
  return join(home, 'motion-assets', motionAssetId.parse(id) + '.json')
}

function pixelFormatHasAlpha(pixFmt: string | undefined): boolean {
  if (!pixFmt) return false
  return /(rgba|argb|bgra|abgr|yuva|ya8|ya16|gbrap|pal8)/i.test(pixFmt)
}

async function probeStream(path: string) {
  const { stdout } = await run(
    'ffprobe',
    [
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-format_whitelist',
      'mov,matroska,webm,png_pipe,webp_pipe',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height,pix_fmt,nb_frames:format=format_name,duration',
      '-of',
      'json',
      path,
    ],
    { timeout: 10000 },
  )
  const parsed = JSON.parse(stdout)
  const stream = parsed.streams?.[0]
  if (!stream?.width || !stream?.height) throw Error('INVALID_MEDIA')
  return {
    codec: stream.codec_name,
    width: Number(stream.width),
    height: Number(stream.height),
    pixFmt: String(stream.pix_fmt ?? ''),
    nbFrames: Number(stream.nb_frames),
    formatName: String(parsed.format?.format_name ?? ''),
  }
}

// Normalize a transparent video or RGBA image into a lossless 30 fps qtrle .mov for export
// plus a companion VP9 yuva420p .webm for transparent browser preview.
export async function importMotionAsset(
  home: string,
  filePath: string,
  name: string,
  captured = false,
): Promise<MotionAsset> {
  const dir = join(home, 'motion-assets')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const tmpMov = join(dir, `.${randomUUID()}.mov`)
  const tmpWebm = join(dir, `.${randomUUID()}.webm`)
  try {
    const info = await probeStream(filePath)
    if (
      info.width * info.height > 18_000_000 ||
      info.width > 5 * info.height ||
      info.height > 5 * info.width
    )
      throw Error('INVALID_MEDIA')
    const isImage = ['png_pipe', 'webp_pipe'].includes(info.formatName)
    const hasAlpha = pixelFormatHasAlpha(info.pixFmt)
    const scaleFilter =
      "scale=w='min(1080,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=30,format=argb" +
      (isImage ? ',tpad=stop_mode=clone:stop_duration=4' : '')

    if (captured && info.codec === 'qtrle' && info.pixFmt === 'argb')
      await stageMotion(filePath, tmpMov)
    else
      await run(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-nostdin',
          '-threads',
          '2',
          '-protocol_whitelist',
          'file',
          '-format_whitelist',
          'mov,matroska,webm,png_pipe,webp_pipe',
          '-i',
          filePath,
          '-map',
          '0:v:0',
          '-an',
          '-map_metadata',
          '-1',
          '-map_chapters',
          '-1',
          '-t',
          String(motionAssetLimit / SECOND),
          '-vf',
          scaleFilter,
          '-c:v',
          'qtrle',
          '-pix_fmt',
          'argb',
          tmpMov,
        ],
        { timeout: 600000 },
      )

    const outInfo = await probeStream(tmpMov)
    const duration = Math.floor((outInfo.nbFrames * SECOND) / 30)
    if (!(duration >= minMotionAssetDuration && duration <= motionAssetLimit))
      throw Error('MOTION_ASSET_LENGTH')

    const id = await hash(tmpMov)

    // Companion VP9 alpha webm for fast transparent playback in Chromium/Firefox preview.
    await run(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-nostdin',
        '-threads',
        '2',
        '-i',
        tmpMov,
        '-an',
        '-map_metadata',
        '-1',
        '-c:v',
        'libvpx-vp9',
        '-pix_fmt',
        'yuva420p',
        '-auto-alt-ref',
        '0',
        '-crf',
        '32',
        '-b:v',
        '0',
        '-deadline',
        'realtime',
        '-cpu-used',
        '6',
        tmpWebm,
      ],
      { timeout: 600000 },
    )

    const asset: MotionAsset = {
      id,
      name: name.trim().slice(0, 100) || 'Motion graphic',
      width: outInfo.width,
      height: outInfo.height,
      duration,
      hasAlpha,
    }
    const finalMov = motionAssetFile(home, id)
    const finalWebm = motionPreviewFile(home, id)
    const finalMeta = motionMetaFile(home, id)
    await rename(tmpMov, finalMov)
    await rename(tmpWebm, finalWebm)
    await writeFile(finalMeta, JSON.stringify(asset), { flag: 'wx' }).catch((e) => {
      if (e.code !== 'EEXIST') throw e
    })
    return JSON.parse(await readFile(finalMeta, 'utf8'))
  } finally {
    await rm(tmpMov, { force: true })
    await rm(tmpWebm, { force: true })
  }
}

export async function listMotionAssets(home: string): Promise<MotionAsset[]> {
  const files = await readdir(join(home, 'motion-assets')).catch((e) => {
    if (e.code === 'ENOENT') return [] as string[]
    throw e
  })
  const rows = await Promise.all(
    files
      .filter((f) => /^[0-9a-f]{64}\.json$/.test(f))
      .map(
        async (f) =>
          JSON.parse(await readFile(join(home, 'motion-assets', f), 'utf8')) as MotionAsset,
      ),
  )
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

export async function verifiedMotionAsset(
  home: string,
  layer: Pick<PlacedLayer, 'asset' | 'offset'>,
) {
  if (!layer.asset) throw Error('MISSING_MOTION_ASSET')
  const movPath = motionAssetFile(home, layer.asset)
  const metaPath = motionMetaFile(home, layer.asset)
  const [digest, metaRaw] = await Promise.all([
    hash(movPath).catch(() => {
      throw Error('MISSING_MOTION_ASSET')
    }),
    readFile(metaPath, 'utf8').catch(() => {
      throw Error('MISSING_MOTION_ASSET')
    }),
  ])
  if (digest !== layer.asset) throw Error('CHANGED_MOTION_ASSET')
  const meta = JSON.parse(metaRaw) as MotionAsset
  const offset = layer.offset ?? 0
  if (offset < 0 || offset >= meta.duration) throw Error('INVALID_MOTION_RANGE')
  return { movPath, meta }
}

// Project the same piecewise linear path used by layerPositionAt onto the FFmpeg clock.
// Summing clamped ramps avoids deeply nested if() expressions for long tracks.
function coordinate(layer: PlacedLayer, axis: 'x' | 'y', size: number, fixed: number) {
  const path = layer.outPath
  if (!path?.length) return String(fixed)
  const span = axis === 'x' ? 1080 : 1920
  const terms = path
    .slice(1)
    .map((p, i) => {
      const prev = path[i]
      const delta = p[axis] - prev[axis]
      return delta === 0 ? '' : `+(${delta})*clip((t*1000000-${prev.at})/${p.at - prev.at},0,1)`
    })
    .join('')
  return `'round(clip((${path[0][axis]}${terms})*${span}/100-${size / 2},0,${span - size}))'`
}

export function motionLayerFilter(items: { layer: PlacedLayer; file: string; tag: string }[]) {
  return items
    .map(({ layer, file, tag }) => {
      const from = layer.outStart / SECOND
      const dur = (layer.outEnd - layer.outStart) / SECOND
      const until = layer.outEnd / SECOND
      const offset = (layer.offset ?? 0) / SECOND
      const box = motionGeometry(layer, layer.outStart)
      const alpha =
        layer.resolvedOpacity < 0.999
          ? `,colorchannelmixer=aa=${layer.resolvedOpacity.toFixed(3)}`
          : ''
      return (
        `[mbase_${tag}];movie=${file}:dec_threads=1,` +
        `trim=start=${offset}:duration=${dur},setpts=PTS-STARTPTS+${from}/TB,` +
        `scale=${box.width}:${box.height}:force_original_aspect_ratio=decrease,` +
        `pad=${box.width}:${box.height}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,` +
        `format=rgba${alpha},setsar=1[mfx_${tag}];` +
        `[mbase_${tag}][mfx_${tag}]overlay=x=${coordinate(layer, 'x', box.width, box.left)}:y=${coordinate(layer, 'y', box.height, box.top)}:eof_action=pass:repeatlast=0:` +
        `enable='gte(t,${from})*lt(t,${until})'`
      )
    })
    .join('')
}
