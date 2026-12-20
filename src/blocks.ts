import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseCaptions, srt, type Cue } from './captions.ts'
import { SECOND } from './time.ts'
import type { Project } from './model.ts'

type Source = Pick<Project, 'id' | 'duration'>
const overlap = 5 * SECOND
const length = 1790 * SECOND
const run = promisify(execFile)

export function blocks(duration: number) {
  const list = []
  for (let start = 0; start < duration; start += length - overlap) {
    const end = Math.min(start + length, duration)
    list.push({ name: 'block-' + String(list.length + 1).padStart(3, '0'), start, end })
    if (end === duration) break
  }
  return list
}

type Range = { start: number; end: number }
async function extract(input: string, output: string, range?: Range) {
  await run('ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-n',
    ...(range ? ['-ss', String(range.start / SECOND)] : []),
    '-protocol_whitelist',
    'file',
    '-format_whitelist',
    'mov,matroska,webm',
    '-i',
    input,
    ...(range ? ['-t', String((range.end - range.start) / SECOND)] : []),
    '-map',
    '0:a:0',
    '-map_metadata',
    '-1',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '64k',
    output,
  ])
}

export async function listen(input: string, range?: Range) {
  const parent = resolve(process.env.FRAMECOOK_HOME || '.framecook', 'cache', 'listening')
  await mkdir(parent, { recursive: true, mode: 0o700 })
  const dir = await mkdtemp(join(parent, 'take-'))
  const file = join(dir, 'speech.mp3')
  try {
    await extract(input, file, range)
    return { file, timebase: range ? 'source microseconds' : 'clip microseconds', ...range }
  } catch (error) {
    await rm(dir, { force: true, recursive: true })
    throw error
  }
}

export async function audio(p: Source, home = process.env.FRAMECOOK_HOME || '.framecook') {
  const root = resolve(home)
  const parent = join(root, 'audio')
  await mkdir(parent, { recursive: true, mode: 0o700 })
  const dir = await mkdtemp(join(parent, p.id + '-'))
  const plan = blocks(p.duration)
  try {
    for (const b of plan) {
      await extract(join(root, p.id + '.video'), join(dir, b.name + '.mp3'), b)
    }
    await writeFile(
      join(dir, 'manifest.json'),
      JSON.stringify(
        { id: p.id, duration: p.duration, timebase: 'microseconds', blocks: plan },
        null,
        2,
      ),
    )
    return { dir, blocks: plan }
  } catch (error) {
    await rm(dir, { recursive: true, force: true })
    throw error
  }
}

function words(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

// Assign a shared phrase to one block. Report each seam for human review
// because a transcriber can split or paraphrase a sentence differently.
export function merge(duration: number, texts: string[]) {
  const plan = blocks(duration)
  if (texts.length !== plan.length) throw Error('INCOMPLETE_TRANSCRIPTS')
  const result: Cue[] = []
  for (const [i, b] of plan.entries()) {
    const next = parseCaptions(texts[i], b.end - b.start).map((c) => ({
      ...c,
      start: c.start + b.start,
      end: c.end + b.start,
    }))
    if (i === 0) {
      result.push(...next)
      continue
    }
    const seam = b.start + overlap / 2
    const common = next.find(
      (c) =>
        c.start < b.start + overlap &&
        result.some((r) => r.end > c.start && r.start < c.end && words(r.text) === words(c.text)),
    )
    const cut = common?.start ?? seam
    while (result.length && result.at(-1)!.start >= cut) result.pop()
    const last = result.at(-1)
    if (last && last.end > cut) last.end = cut
    for (const c of next) {
      if (c.end <= cut) continue
      const prev = result.at(-1)
      if (prev && c.start <= cut && prev.end >= c.start && words(c.text) === words(prev.text)) {
        prev.end = c.end
      } else {
        result.push({ ...c, start: Math.max(c.start, cut) })
      }
    }
  }
  return result
}

export async function stitch(p: Source, dir: string) {
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
  if (manifest.id !== p.id || manifest.duration !== p.duration) throw Error('WRONG_SOURCE')
  const plan = blocks(p.duration)
  const texts = []
  for (const b of plan) texts.push(await readFile(join(dir, b.name + '.srt'), 'utf8'))
  const cues = merge(p.duration, texts)
  const file = resolve(dir, 'joined.srt')
  await writeFile(file, srt(cues), { flag: 'wx' })
  return { file, cues: cues.length, reviewAtSeconds: plan.slice(1).map((b) => b.start / SECOND) }
}
