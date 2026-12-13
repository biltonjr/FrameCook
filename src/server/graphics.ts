import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { fps, type GraphicPlan } from '../graphics.ts'

const run = promisify(execFile)
const root = resolve(import.meta.dirname, '../../motion')
const runner = join(root, 'render.mjs')
const build = join(root, 'dist/build.txt')

function browser() {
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
    browser()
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
  const chrome = browser()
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
