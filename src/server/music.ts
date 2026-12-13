import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile, open } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { musicGain, speechWindows, type Mood, type Mix, type Track, type Window } from '../music.ts'
import { SECOND } from '../time.ts'

const run = promisify(execFile)
export const trackID = z.string().regex(/^[a-f0-9]{64}$/)
const rate = 48000
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex')
export function trackFile(home: string, id: string) {
  return join(home, 'music', trackID.parse(id) + '.wav')
}

export async function importMusic(
  home: string,
  file: string,
  name: string,
  mood: Mood,
): Promise<Track> {
  const limit = rate * 4 * 300
  const { stdout: pcm } = await run(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-format_whitelist',
      'wav,mp3,mov,flac,ogg,aac,matroska,webm',
      '-i',
      file,
      '-map',
      '0:a:0',
      '-vn',
      '-t',
      '301',
      '-ac',
      '2',
      '-ar',
      String(rate),
      '-f',
      's16le',
      'pipe:1',
    ],
    { encoding: 'buffer', maxBuffer: limit + rate * 8, timeout: 90000 },
  ).catch(() => {
    throw Error('INVALID_MUSIC')
  })
  if (pcm.length < rate * 2 || pcm.length > limit) throw Error('MUSIC_LENGTH')
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(2, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  const id = createHash('sha256').update(header).update(pcm).digest('hex')
  const track = {
    id,
    name: name.trim().slice(0, 100) || 'Track',
    mood,
    duration: Math.round((pcm.length / 4 / rate) * SECOND),
  }
  await mkdir(join(home, 'music'), { recursive: true, mode: 0o700 })
  const path = trackFile(home, id)
  await writeFile(path, [header, pcm], { flag: 'wx' }).catch((e) => {
    if (e.code !== 'EEXIST') throw e
  })
  await writeFile(path + '.json', JSON.stringify(track), { flag: 'wx' }).catch((e) => {
    if (e.code !== 'EEXIST') throw e
  })
  return JSON.parse(await readFile(path + '.json', 'utf8'))
}

export async function listMusic(home: string): Promise<Track[]> {
  const files = await readdir(join(home, 'music')).catch((e) => {
    if (e.code === 'ENOENT') return [] as string[]
    throw e
  })
  const rows = await Promise.all(
    files
      .filter((f) => /^[0-9a-f]{64}\.wav\.json$/.test(f))
      .map(async (f) => JSON.parse(await readFile(join(home, 'music', f), 'utf8')) as Track),
  )
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

// No transcript: estimate active source audio in 50 ms bins, including non-speech sounds.
export async function activity(source: string, start: number, end: number) {
  const { stdout } = await run(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-format_whitelist',
      'mov,webm,matroska',
      '-ss',
      String(start / SECOND),
      '-i',
      source,
      '-t',
      String((end - start) / SECOND),
      '-map',
      '0:a:0',
      '-ar',
      '2000',
      '-ac',
      '1',
      '-f',
      's16le',
      'pipe:1',
    ],
    { encoding: 'buffer', maxBuffer: 1500000, timeout: 60000 },
  )
  const active: Window[] = []
  for (let i = 0; i < stdout.length; i += 200) {
    let sum = 0
    for (let j = i; j < Math.min(stdout.length, i + 200); j += 2) sum += stdout.readInt16LE(j) ** 2
    if (sum / 100 > 240 ** 2) active.push({ start: i * 250, end: (i + 200) * 250 })
  }
  return speechWindows(active, 0, end - start)
}

export async function writeBed(
  home: string,
  dir: string,
  m: Mix,
  duration: number,
  windows: Window[],
) {
  const file = await readFile(trackFile(home, m.track))
  if (hash(file) !== m.track) throw Error('CHANGED_TRACK')
  const frame = (us: number) => Math.round((us * rate) / SECOND)
  const start = frame(m.start),
    stop = frame(m.end)
  if (stop * 4 + 44 > file.length || stop <= start) throw Error('INVALID_MUSIC_RANGE')
  const bed = await open(join(dir, 'bed.pcm'), 'w')
  try {
    const buf = Buffer.alloc(rate * 4)
    const count = frame(duration)
    for (let i = 0; i < count; i += rate) {
      const n = Math.min(count - i, rate)
      for (let j = 0; j < n; j++) {
        const src = 44 + 4 * (start + ((i + j) % (stop - start)))
        const gain = musicGain(m, windows, ((i + j) * SECOND) / rate, duration)
        for (const c of [0, 2])
          buf.writeInt16LE(Math.round(file.readInt16LE(src + c) * gain), 4 * j + c)
      }
      await bed.writeFile(buf.subarray(0, n * 4))
    }
  } finally {
    await bed.close()
  }
}
