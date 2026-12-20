import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { lstat, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { parseCaptions } from './captions.ts'

const run = promisify(execFile)
const local = resolve('.framecook-tools/youtube/bin/yt-dlp')

// Opt-in CLI only. Never pass user-supplied URLs, output templates or regular expressions.
export async function youtubeCaptions(
  video: string,
  language: string,
  automatic: boolean,
  home = process.env.FRAMECOOK_HOME || '.framecook',
  tool = existsSync(local) ? local : 'yt-dlp',
) {
  if (
    !/^[\w-]{11}$/.test(video) ||
    !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,3}$/.test(language) ||
    language === 'all'
  )
    throw Error('INVALID_TRACK')
  const parent = resolve(home, 'captions')
  await mkdir(parent, { recursive: true, mode: 0o700 })
  const dir = await mkdtemp(join(parent, video + '-'))
  try {
    await run(
      tool,
      [
        '--ignore-config',
        '--no-plugin-dirs',
        '--no-playlist',
        '--skip-download',
        '--no-cache-dir',
        '--extractor-args',
        'youtube:skip=translated_subs',
        automatic ? '--write-auto-subs' : '--write-subs',
        '--sub-langs',
        language,
        '--sub-format',
        'vtt/srt',
        '-o',
        'track.%(ext)s',
        '--',
        'https://www.youtube.com/watch?v=' + video,
      ],
      { cwd: dir, timeout: 90000 },
    ).catch((error) => {
      throw Error(error.code === 'ENOENT' ? 'YT_DLP_MISSING' : 'TRACK_FETCH_FAILED')
    })
    const name = (await readdir(dir)).find(
      (n) => n === 'track.' + language + '.vtt' || n === 'track.' + language + '.srt',
    )
    if (!name) throw Error('TRACK_UNAVAILABLE')
    const file = join(dir, name)
    const info = await lstat(file)
    if (!info.isFile() || info.size > 16 * 1024 * 1024) throw Error('INVALID_TRACK')
    const cues = parseCaptions(await readFile(file, 'utf8'), Number.MAX_SAFE_INTEGER)
    return {
      video,
      language,
      automatic,
      file,
      cues: cues.length,
      wordTimed: cues.filter((c) => c.wordStarts).length,
      first: cues[0].start,
      last: cues.at(-1)!.end,
    }
  } catch (error) {
    await rm(dir, { recursive: true, force: true })
    throw error
  }
}
