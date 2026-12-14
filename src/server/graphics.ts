import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { fps, type GraphicPlan } from '../graphics.ts'
import { minMotionAssetDuration, motionAssetLimit } from '../motion-assets.ts'
import { SECOND } from '../time.ts'

const run = promisify(execFile)
const root = resolve(import.meta.dirname, '../../motion')
const runner = join(root, 'render.mjs')
const customRunner = join(root, 'render-custom.mjs')
const build = join(root, 'dist/build.txt')

export function findBrowser() {
  const configured = process.env.FRAMECOOK_CHROME || process.env.CHROME_PATH
  if (configured) return existsSync(configured) ? resolve(configured) : undefined
  const base = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), '.cache/ms-playwright')
  const versions = existsSync(base)
    ? readdirSync(base)
        .filter((v) => /^chromium_headless_shell-\d+$/.test(v))
        .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    : []
  return [
    ...versions.map((v) => join(base, v, 'chrome-headless-shell-linux64/chrome-headless-shell')),
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ].find((p) => existsSync(p))
}

export function motionReady() {
  return !!(
    existsSync(build) &&
    existsSync(join(root, 'dist/index.html')) &&
    existsSync(join(root, 'node_modules/@remotion/renderer')) &&
    findBrowser()
  )
}

export function cacheKey(plan: GraphicPlan, revision: string) {
  return createHash('sha256')
    .update(JSON.stringify([revision, plan]))
    .digest('hex')
}

export async function layer(
  home: string,
  output: string,
  plan: GraphicPlan,
  status: (phase: 'animating' | 'cached' | 'rendered') => void,
) {
  const chrome = findBrowser()
  if (!chrome || !motionReady()) throw Error('MOTION_UNAVAILABLE')
  const key = cacheKey(plan, readFileSync(build, 'utf8'))
  const folder = resolve(home, 'graphics')
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const saved = join(folder, key + '.mov')
  if (!existsSync(saved)) {
    const tmp = await mkdtemp(join(folder, '.render-'))
    try {
      status('animating')
      await writeFile(join(tmp, 'plan.json'), JSON.stringify(plan))
      await run(process.execPath, [runner, tmp, chrome], {
        cwd: root,
        timeout: 180000,
        maxBuffer: 2000000,
      })
      await run(
        'ffmpeg',
        [
          '-nostdin',
          '-v',
          'error',
          '-framerate',
          String(fps),
          '-start_number',
          '0',
          '-i',
          'frame-%d.png',
          '-threads',
          '1',
          '-c:v',
          'qtrle',
          '-pix_fmt',
          'argb',
          'strip.mov',
        ],
        { cwd: tmp, timeout: 30000 },
      )
      const { stdout } = await run(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=nb_frames',
          '-of',
          'csv=p=0',
          'strip.mov',
        ],
        { cwd: tmp, timeout: 10000 },
      )
      if (Number(stdout) !== plan.frames) throw Error('INCOMPLETE_LAYER')
      await rename(join(tmp, 'strip.mov'), saved)
      status('rendered')
    } catch (e) {
      throw Error('MOTION_FAILED', { cause: e })
    } finally {
      await rm(tmp, { recursive: true, force: true })
    }
  } else status('cached')
  await copyFile(saved, join(output, 'graphics.mov'))
}

// Render a standalone local React/Remotion component into a transparent 30 fps qtrle .mov.
// Invoked locally from CLI/tooling — never from untrusted HTTP input.
export async function renderCustomMotion(
  entryPath: string,
  options: {
    width?: number
    height?: number
    durationUs: number
    props?: Record<string, unknown>
  },
) {
  const chrome = findBrowser()
  if (!chrome || !existsSync(join(root, 'node_modules/@remotion/renderer')))
    throw Error('MOTION_UNAVAILABLE')
  const absEntry = resolve(entryPath)
  if (!existsSync(absEntry) || !/\.(jsx|tsx|js|ts|mjs)$/i.test(absEntry))
    throw Error('INVALID_MOTION_ENTRY')
  const width = Math.floor(Math.max(64, Math.min(1080, options.width ?? 1080)) / 2) * 2
  const height = Math.floor(Math.max(64, Math.min(1920, options.height ?? 1920)) / 2) * 2
  if (options.durationUs < minMotionAssetDuration || options.durationUs > motionAssetLimit)
    throw Error('MOTION_ASSET_LENGTH')
  const frames = Math.max(6, Math.min(360, Math.round((options.durationUs * fps) / SECOND)))
  const work = await mkdtemp(join(tmpdir(), 'fc-custom-motion-'))
  try {
    let propsPath = ''
    if (options.props) {
      propsPath = join(work, 'props.json')
      await writeFile(propsPath, JSON.stringify(options.props), 'utf8')
    }
    const args = [
      customRunner,
      absEntry,
      work,
      chrome,
      String(width),
      String(height),
      String(frames),
      ...(propsPath ? [propsPath] : []),
    ]
    await run(process.execPath, args, {
      cwd: root,
      timeout: 240000,
      maxBuffer: 8 * 1024 * 1024,
    })
    const movPath = join(work, 'custom.mov')
    await run(
      'ffmpeg',
      [
        '-nostdin',
        '-v',
        'error',
        '-y',
        '-framerate',
        String(fps),
        '-start_number',
        '0',
        '-i',
        'frame-%d.png',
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
        'stream=nb_frames',
        '-of',
        'csv=p=0',
        movPath,
      ],
      { timeout: 10000 },
    )
    if (Number(stdout) !== frames) throw Error('INCOMPLETE_LAYER')
    return {
      movPath,
      width,
      height,
      frames,
      durationUs: Math.round((frames * SECOND) / fps),
      cleanup: () => rm(work, { recursive: true, force: true }),
    }
  } catch (e) {
    await rm(work, { recursive: true, force: true })
    throw Error('MOTION_FAILED', { cause: e })
  }
}
