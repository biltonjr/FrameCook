import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { SECOND } from '../time.ts'
import { probe } from './media.ts'

const run = promisify(execFile)

// Independent seeks avoid holding a long prefix in memory. Concatenate picture
// and sound separately so frame rounding can never accumulate in the audio.
export async function assemble(
  source: string,
  file: string,
  parts: { start: number; end: number }[],
) {
  const input = await probe(source)
  if (!input.audio) throw Error('NO_AUDIO')
  const args = ['-nostdin', '-v', 'error', '-filter_complex_threads', '2']
  const filters: string[] = []
  let cursor = 0,
    frame = 0
  for (const [i, { start, end }] of parts.entries()) {
    const seconds = (end - start) / SECOND
    cursor += end - start
    const next = (i === parts.length - 1 ? Math.ceil : Math.round)((cursor * 30) / SECOND)
    args.push(
      '-threads',
      '2',
      '-protocol_whitelist',
      'file',
      '-format_whitelist',
      'mov,matroska,webm',
      '-ss',
      String(start / SECOND),
      '-t',
      String(seconds),
      '-i',
      source,
    )
    filters.push(
      `[${i}:v:0]setpts=PTS-STARTPTS,fps=30,tpad=stop_mode=clone:stop_duration=0.2,trim=end_frame=${next - frame},setpts=PTS-STARTPTS[v${i}]`,
      `[${i}:a:0]aresample=48000:first_pts=0,apad,atrim=duration=${seconds},asetpts=N/SR/TB,afade=t=in:d=0.004,afade=t=out:st=${seconds - 0.004}:d=0.004[a${i}]`,
    )
    frame = next
  }
  const concat = (prefix: string) =>
    parts.map((_, i) => '[' + prefix + i + ']').join('') + 'concat=n=' + parts.length
  filters.push(
    concat('v') + ':v=1:a=0,setpts=N/(30*TB),pad=ceil(iw/2)*2:ceil(ih/2)*2[v]',
    concat('a') + ':v=0:a=1[a]',
  )
  args.push(
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-map_metadata',
    '-1',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'veryfast',
    '-crf',
    '16',
    '-threads',
    '3',
    '-r',
    '30',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    '-f',
    'mp4',
    file,
  )
  await run('ffmpeg', args, { timeout: 600000 })
  const out = await probe(file)
  if (!out.audio || out.duration < cursor || out.duration > cursor + 80000)
    throw Error('INVALID_OUTPUT')
  return out
}
