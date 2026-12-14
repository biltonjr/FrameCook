import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Analysis } from '../analysis.ts'
import type { Edit, Project } from '../model.ts'
import { analyzeAudioFrames, attributeSpeakers } from '../speakers.ts'
import { SECOND } from '../time.ts'
import { probe } from './media.ts'
import { inspect, visionReady } from './vision.ts'

const run = promisify(execFile)
const restrict = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm']
const rate = 16000

export async function analyzeSpeakers(
  source: string,
  p: Project,
  clip: Edit,
  options?: { withVision?: boolean; vision?: Analysis },
) {
  if (clip.end > p.duration || clip.end - clip.start < 500000 || clip.end - clip.start > 120e6)
    throw Error('ANALYSIS_RANGE')
  const info = await probe(source)
  let vision = options?.vision
  if (!vision && options?.withVision && visionReady()) {
    vision = await inspect(source, p, clip).catch(() => undefined)
  }
  if (!info.audio) {
    return attributeSpeakers([], clip, vision)
  }
  const channels = Math.min(2, Math.max(1, info.channels || 1))
  const { stdout } = await run(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      ...restrict,
      '-ss',
      String(clip.start / SECOND),
      '-t',
      String((clip.end - clip.start) / SECOND),
      '-i',
      source,
      '-vn',
      '-af',
      'highpass=f=75,lowpass=f=3800',
      '-ac',
      String(channels),
      '-ar',
      String(rate),
      '-f',
      'f32le',
      'pipe:1',
    ],
    { encoding: 'buffer', maxBuffer: 24_000_000, timeout: 30000 },
  )
  const samples = new Float32Array(
    stdout.buffer,
    stdout.byteOffset,
    Math.floor(stdout.byteLength / 4),
  )
  const frames = analyzeAudioFrames(samples, channels, rate, clip.start)
  return attributeSpeakers(frames, clip, vision)
}
