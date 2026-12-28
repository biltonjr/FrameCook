import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, statSync } from 'node:fs'
import {
  cp,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { fps, stripHeight, type GraphicPlan } from '../graphics.ts'
import { minMotionAssetDuration, motionAssetLimit } from '../motion-assets.ts'
import { SECOND } from '../time.ts'

const run = promisify(execFile)
const root = resolve(import.meta.dirname, '../..')

function executable() {
  const override = process.env.FRAMECOOK_HYPERFRAMES
  const candidates = override
    ? [resolve(override)]
    : (process.env.PATH ?? '')
        .split(delimiter)
        .filter(Boolean)
        .map((dir) => resolve(dir, 'hyperframes'))
  return candidates.find((file) => {
    try {
      accessSync(file, constants.X_OK)
      return statSync(file).isFile()
    } catch {
      return false
    }
  })
}
export const motionReady = () => !!executable()

export function cacheKey(plan: GraphicPlan, revision: string) {
  return createHash('sha256')
    .update(JSON.stringify([revision, plan]))
    .digest('hex')
}

// Bundle the same SVG used by Quick preview once per Studio process, only on demand.
async function buildTitle() {
  const { build } = await import('vite')
  const result = await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    envFile: false,
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      write: false,
      lib: { entry: join(root, 'motion/title.tsx'), name: 'Title', formats: ['iife'] },
    },
  })
  const bundle = Array.isArray(result) ? result[0] : result
  if (!('output' in bundle)) throw Error('MOTION_BUILD_FAILED')
  const files = bundle.output
  const code = files.find((f) => f.type === 'chunk')?.code
  const css = files.find((f) => f.type === 'asset' && f.fileName.endsWith('.css'))
  if (!code || css?.type !== 'asset') throw Error('MOTION_BUILD_FAILED')
  return { code, css: String(css.source) }
}
let title: ReturnType<typeof buildTitle> | undefined

// Only the CLI supplies authored HTML. Editor data always enters as encoded JSON.
export function composition(
  body: string,
  width: number,
  height: number,
  frames: number,
  props: unknown,
) {
  const duration = frames / fps
  const encoded = Buffer.from(JSON.stringify(props ?? {})).toString('base64')
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:transparent}#fc{position:relative;overflow:hidden;width:${width}px;height:${height}px}</style></head>
 <body><main id="fc" data-composition-id="fc" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}" data-fps="${fps}" data-track-index="0">${body}</main>
 <script>
 const fcProps = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('${encoded}'), c=>c.charCodeAt(0))))
 let fcTime=0
 const fcTimeline={
 duration:()=>${duration},totalDuration:()=>${duration},paused:()=>true,pause(){return this},play(){return this},
 seek(t){fcTime=t; window.drawFrame(Math.min(${frames - 1},Math.round(t*${fps})),fcProps);return this},
 time(t){return t===undefined?fcTime:this.seek(t)},totalTime(t){return this.time(t)}}
 window.__timelines=window.__timelines||{}
 window.__timelines.fc=fcTimeline
 fcTimeline.seek(0)
 document.fonts.ready.then(()=>fcTimeline.seek(fcTime))
 </script></body></html>`
}

async function capture(
  work: string,
  html: string,
  width: number,
  height: number,
  frames: number,
  assets?: { code: string; css: string },
  project?: string,
) {
  const binary = executable()
  if (!binary) throw Error('MOTION_UNAVAILABLE')
  const dir = join(work, 'scene')
  if (project) await cp(project, dir, { recursive: true })
  else await mkdir(dir)
  if (assets) {
    await writeFile(join(dir, 'title.js'), assets.code)
    await writeFile(join(dir, 'title.css'), assets.css)
  }
  await writeFile(join(dir, 'index.html'), html)
  await run(
    binary,
    [
      'render',
      dir,
      '--format',
      'png-sequence',
      '-o',
      join(work, 'frames'),
      '--fps',
      String(fps),
      '--workers',
      '1',
      '--no-browser-gpu',
      '--quiet',
      '--refuse-outside-files',
    ],
    {
      cwd: work,
      env: { ...process.env, HYPERFRAMES_TELEMETRY_DISABLED: '1' },
      timeout: Math.max(240000, frames * 600),
      maxBuffer: 2_000_000,
    },
  )
  const movPath = join(work, 'strip.mov')
  await run(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-framerate',
      String(fps),
      '-start_number',
      '1',
      '-i',
      'frames/frame_%06d.png',
      '-threads',
      '2',
      '-c:v',
      'qtrle',
      '-pix_fmt',
      'argb',
      movPath,
    ],
    { cwd: work, timeout: 60000 },
  )
  const { stdout } = await run(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=nb_frames,width,height',
      '-of',
      'json',
      movPath,
    ],
    { timeout: 10000 },
  )
  const video = JSON.parse(stdout).streams[0]
  if (Number(video.nb_frames) !== frames || video.width !== width || video.height !== height)
    throw Error('INCOMPLETE_LAYER')
  return movPath
}

export async function layer(
  home: string,
  output: string,
  plan: GraphicPlan,
  status: (phase: 'animating' | 'cached' | 'rendered') => void,
) {
  const assets = await (title ??= buildTitle().catch((e) => {
    title = undefined
    throw e
  }))
  const html = composition(
    '<link rel="stylesheet" href="title.css"><div id="title" style="width:100%;height:100%"></div><script src="title.js"></script>',
    1080,
    stripHeight,
    plan.frames,
    plan,
  )
  const key = cacheKey(
    plan,
    createHash('sha256').update(html).update(assets.code).update(assets.css).digest('hex'),
  )
  const folder = resolve(home, 'graphics')
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const saved = join(folder, key + '.mov')
  const dest = join(output, 'graphics.mov')
  try {
    await copyFile(saved, dest)
    const now = new Date()
    await utimes(saved, now, now)
    status('cached')
    return
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
  if (!motionReady()) throw Error('MOTION_UNAVAILABLE')
  const tmp = await mkdtemp(join(folder, '.render-'))
  try {
    status('animating')
    await rename(await capture(tmp, html, 1080, stripHeight, plan.frames, assets), saved)
    status('rendered')
    await copyFile(saved, dest)
  } catch (e) {
    throw Error('MOTION_FAILED', { cause: e })
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}

// Read dimensions from the same native project HyperFrames will render.
export async function projectInfo(dir: string) {
  const binary = executable()
  if (!binary) throw Error('MOTION_UNAVAILABLE')
  const { stdout } = await run(binary, ['info', dir, '--json'], {
    env: { ...process.env, HYPERFRAMES_TELEMETRY_DISABLED: '1' },
    timeout: 30000,
  })
  const { width, height, duration, _meta } = JSON.parse(stdout)
  return {
    width: Number(width),
    height: Number(height),
    durationUs: Math.round(Number(duration) * SECOND),
    version: String(_meta?.version ?? ''),
  }
}

// Trusted HTML from the local CLI only.
export async function renderCustomMotion(
  entryPath: string,
  options: { width?: number; height?: number; durationUs: number; props?: Record<string, unknown> },
  project?: string,
  scratch = tmpdir(),
) {
  if (!/\.html?$/i.test(entryPath)) throw Error('INVALID_MOTION_ENTRY')
  const body = await readFile(resolve(entryPath), 'utf8')
  const width = options.width ?? 1080,
    height = options.height ?? 1920
  if (
    ![width, height].every((n) => Number.isInteger(n) && n >= 64 && n % 2 === 0) ||
    width > 1080 ||
    height > 1920
  )
    throw Error('INVALID_MOTION_SIZE')
  if (
    !Number.isSafeInteger(options.durationUs) ||
    options.durationUs < minMotionAssetDuration ||
    options.durationUs > motionAssetLimit
  )
    throw Error('MOTION_ASSET_LENGTH')
  const frames = Math.round((options.durationUs * fps) / SECOND)
  const work = await mkdtemp(join(scratch, 'fc-custom-motion-'))
  const cleanup = () => rm(work, { recursive: true, force: true })
  try {
    const html =
      project || /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(body)
        ? body
        : composition(body, width, height, frames, options.props)
    const movPath = await capture(work, html, width, height, frames, undefined, project)
    return {
      movPath,
      width,
      height,
      frames,
      durationUs: Math.round((frames * SECOND) / fps),
      cleanup,
    }
  } catch (e) {
    await cleanup()
    throw e
  }
}
