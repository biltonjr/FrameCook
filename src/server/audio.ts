import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, open, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  audioAssetId,
  audioClipGainAt,
  maxAudioClipDuration,
  minAudioClipDuration,
  type AudioAsset,
  type PlacedAudioClip,
} from '../audio.ts'
import { sampleRate } from '../sound.ts'
import { SECOND } from '../time.ts'

const run = promisify(execFile)
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex')

export function audioFile(home: string, id: string) {
  return join(home, 'audio', audioAssetId.parse(id) + '.wav')
}

export async function importAudio(home: string, file: string, name: string): Promise<AudioAsset> {
  const maxBytes = sampleRate * 4 * Math.round(maxAudioClipDuration / SECOND)
  const minBytes = Math.round((minAudioClipDuration / SECOND) * sampleRate * 4)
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
      String(Math.round(maxAudioClipDuration / SECOND) + 1),
      '-ac',
      '2',
      '-ar',
      String(sampleRate),
      '-f',
      's16le',
      'pipe:1',
    ],
    { encoding: 'buffer', maxBuffer: maxBytes + sampleRate * 8, timeout: 60000 },
  ).catch(() => {
    throw Error('INVALID_AUDIO')
  })
  if (pcm.length < minBytes || pcm.length > maxBytes) throw Error('AUDIO_LENGTH')
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(2, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  const id = createHash('sha256').update(header).update(pcm).digest('hex')
  const asset: AudioAsset = {
    id,
    name: name.trim().slice(0, 100) || 'Sound',
    duration: Math.round((pcm.length / 4 / sampleRate) * SECOND),
  }
  await mkdir(join(home, 'audio'), { recursive: true, mode: 0o700 })
  const path = audioFile(home, id)
  await writeFile(path, [header, pcm], { flag: 'wx' }).catch((e) => {
    if (e.code !== 'EEXIST') throw e
  })
  await writeFile(path + '.json', JSON.stringify(asset), { flag: 'wx' }).catch((e) => {
    if (e.code !== 'EEXIST') throw e
  })
  return JSON.parse(await readFile(path + '.json', 'utf8'))
}

export async function listAudio(home: string): Promise<AudioAsset[]> {
  const files = await readdir(join(home, 'audio')).catch((e) => {
    if (e.code === 'ENOENT') return [] as string[]
    throw e
  })
  const rows = await Promise.all(
    files
      .filter((f) => /^[0-9a-f]{64}\.wav\.json$/.test(f))
      .map(async (f) => JSON.parse(await readFile(join(home, 'audio', f), 'utf8')) as AudioAsset),
  )
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

// Mix verified 48 kHz stereo WAV assets into a deterministic output-timeline f32le stereo track.
export async function writeAudioTrack(
  home: string,
  dir: string,
  clips: PlacedAudioClip[],
  duration: number,
): Promise<boolean> {
  if (!clips.length) return false
  const totalFrames = Math.max(1, Math.round((duration * sampleRate) / SECOND))
  const loaded = new Map<string, Buffer>()
  for (const item of clips) {
    if (loaded.has(item.asset)) continue
    const buf = await readFile(audioFile(home, item.asset)).catch(() => {
      throw Error('MISSING_AUDIO')
    })
    if (hash(buf) !== item.asset) throw Error('CHANGED_AUDIO')
    loaded.set(item.asset, buf)
  }

  const out = await open(join(dir, 'custom-audio.pcm'), 'w')
  try {
    const chunkFrames = sampleRate // 1-second stereo f32le chunks (~384 KB)
    const scratch = new Float32Array(chunkFrames * 2)
    for (let base = 0; base < totalFrames; base += chunkFrames) {
      const count = Math.min(chunkFrames, totalFrames - base)
      scratch.fill(0, 0, count * 2)
      for (const item of clips) {
        const wav = loaded.get(item.asset)!
        const assetFrames = Math.floor((wav.length - 44) / 4)
        const srcOffsetFrames = Math.round((item.offset * sampleRate) / SECOND)
        if (srcOffsetFrames >= assetFrames) throw Error('INVALID_AUDIO_RANGE')
        const startFrame = Math.round((item.outStart * sampleRate) / SECOND)
        const reqFrames = Math.round(((item.outEnd - item.outStart) * sampleRate) / SECOND)
        const availFrames = Math.min(reqFrames, assetFrames - srcOffsetFrames)
        const endFrame = Math.min(totalFrames, startFrame + availFrames)
        const from = Math.max(base, startFrame)
        const to = Math.min(base + count, endFrame)
        if (to <= from) continue
        const playDurUs = Math.round((availFrames / sampleRate) * SECOND)
        for (let f = from; f < to; f++) {
          const rel = f - startFrame
          const elapsedUs = (rel * SECOND) / sampleRate
          const gain = audioClipGainAt(item, elapsedUs, playDurUs)
          const srcByte = 44 + (srcOffsetFrames + rel) * 4
          const l = (wav.readInt16LE(srcByte) / 32768) * gain
          const r = (wav.readInt16LE(srcByte + 2) / 32768) * gain
          const dst = (f - base) * 2
          scratch[dst] += l
          scratch[dst + 1] += r
        }
      }
      const bytes = Buffer.from(scratch.buffer, scratch.byteOffset, count * 8)
      await out.writeFile(bytes)
    }
  } finally {
    await out.close()
  }
  return true
}
