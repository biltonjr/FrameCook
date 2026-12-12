import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import type { Job } from './model.ts'

const run = promisify(execFile)
export function levels(log: string) {
  const db = (pattern: RegExp) => {
    const value = Number(log.match(pattern)?.[1])
    return Number.isFinite(value) ? value : null
  }
  return {
    integratedLUFS: db(/Integrated loudness:\s+I:\s*([\d.-]+) LUFS/),
    truePeakDBFS: db(/True peak:\s+Peak:\s*([\d.-]+) dBFS/),
    blackFramesAtSeconds: Array.from(log.matchAll(/black_start:([\d.]+)/g), (r) => Number(r[1])),
    quietAtSeconds: Array.from(log.matchAll(/silence_start:\s*([\d.]+)/g), (r) => Number(r[1])),
  }
}

// Only inspect a completed, server-owned artifact. Never open a path from
// a transcript or expose private preview sheets through the web server.
export async function audit(job: Job, home = process.env.FRAMECOOK_HOME || '.framecook') {
  if (job.status !== 'done' || !/^[-a-f0-9]{36}$/.test(job.id)) throw Error('JOB_NOT_READY')
  const cwd = resolve(home, 'exports', job.id)
  const { stdout } = await run(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,codec_name,width,height,duration,nb_frames',
      '-of',
      'json',
      'clip.mp4',
    ],
    { cwd },
  )
  type Stream = {
    codec_type: string
    codec_name: string
    width: number
    height: number
    duration: string
    nb_frames: string
  }
  const streams: Stream[] = JSON.parse(stdout).streams
  const video = streams.find((v) => v.codec_type === 'video'),
    audio = streams.find((v) => v.codec_type === 'audio')
  if (!video || !Number.isSafeInteger(+video.nb_frames) || +video.nb_frames < 1)
    throw Error('INVALID_VIDEO')
  const frames = +video.nb_frames
  const sample = [
    ...new Set(Array.from({ length: 8 }, (_, i) => Math.round(((frames - 1) * i) / 7))),
  ]
  const filter = sample.map((n) => 'eq(n\\,' + n + ')').join('+')
  const { stderr } = await run(
    'ffmpeg',
    [
      '-nostdin',
      '-hide_banner',
      '-nostats',
      '-v',
      'info',
      '-xerror',
      '-threads',
      '2',
      '-filter_threads',
      '2',
      '-i',
      'clip.mp4',
      '-map',
      '0:v:0',
      '-vf',
      'blackdetect=d=0.03:pix_th=0.08,select=' + filter + ',scale=180:320,tile=4x2',
      '-threads',
      '1',
      '-y',
      'review.jpg',
      ...(audio
        ? [
            '-map',
            '0:a:0',
            '-af',
            'silencedetect=n=-40dB:d=0.5,ebur128=peak=true:framelog=verbose',
            '-f',
            'null',
            '-',
          ]
        : []),
    ],
    { cwd, timeout: 240000, maxBuffer: 2000000 },
  )
  const metrics = levels(stderr)
  const flags: string[] = []
  if (video.width !== 1080 || video.height !== 1920 || video.codec_name !== 'h264')
    flags.push('VIDEO_PROFILE')
  if (!audio) flags.push('NO_AUDIO')
  else {
    if (Math.abs(+audio.duration - Number(video.duration)) > 0.1) flags.push('CHECK_AV_LENGTH')
    if (metrics.truePeakDBFS === null || metrics.integratedLUFS === null) flags.push('CHECK_AUDIO')
    else if (metrics.truePeakDBFS >= 0) flags.push('CHECK_PEAK')
  }
  if (metrics.blackFramesAtSeconds.length) flags.push('CHECK_BLACK')
  return {
    job: job.id,
    version: job.version,
    index: job.index,
    video,
    audio,
    ...metrics,
    flags,
    sampledFrames: sample,
    sheet: resolve(cwd, 'review.jpg'),
  }
}
