import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { link, mkdir, mkdtemp, rename, rm, stat, writeFile, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { spokenCaptions } from '../caption-presets.ts'
import { fps } from '../graphics.ts'
import type { Project } from '../model.ts'
import { montageCues, montagePlan, montageSchema } from '../montage.ts'
import { SECOND } from '../time.ts'
import { probe, restrict } from './media.ts'
import { validate, type Store } from './store.ts'
import { retimeClip, variantClock } from '../montage-variant.ts'

const run = promisify(execFile)
const ffmpeg = (args: string[], cwd: string) =>
  run(
    'ffmpeg',
    ['-nostdin', '-v', 'error', '-filter_threads', '2', '-filter_complex_threads', '2', ...args],
    { cwd, timeout: 240000 },
  )

// Evaluate on the output frame clock so the last displayed frame reaches its target.
function focus(start: number, end: number, frames: number) {
  if (start === end || frames < 2) return String(start / 100)
  return `(${start}+${end - start}*(1-cos(PI*n/${frames - 1}))/2)/100`
}

export async function compose(root: string, store: Store, data: unknown) {
  const recipe = montageSchema.parse(data)
  const plan = montagePlan(recipe)
  const revisions = new Map<string, Project>()
  function read(project: string, version: number) {
    const key = project + ':' + version
    if (!revisions.has(key)) revisions.set(key, store.read(project, version))
    return revisions.get(key)!
  }
  const file = (id: string) => join(root, id + '.video')
  const parent = recipe.from && read(recipe.from.project, recipe.from.version)
  const previous = parent?.montage && montagePlan(parent.montage)
  const mode = recipe.from?.retime
  if (parent && (!previous || (!mode && previous.duration !== plan.duration)))
    throw Error('VARIANT_DURATION')
  let clips = parent?.clips
  if (parent && previous && mode) {
    const clock = variantClock(previous, plan, mode)
    clips = parent.clips.map((c) => retimeClip(c, clock))
    try {
      validate({ ...parent, clips, duration: plan.duration, cues: [] })
    } catch (error) {
      throw Error('VARIANT_TIMING', { cause: error })
    }
  }
  for (const t of [...recipe.picture, ...recipe.voice]) {
    if (t.end > read(t.project, t.version).duration) throw Error('INVALID_RANGE')
  }
  const soundKey = JSON.stringify(plan.audio)
  const audio = new Map<string, boolean>()
  for (const span of plan.audio) {
    if (!span.source) continue
    const id = span.source.project
    if (!audio.has(id)) audio.set(id, !!(await probe(file(id))).audio)
    if (!audio.get(id)) {
      if (recipe.voice.some((t) => !t.disabled && t.at === span.at && t.project === id))
        throw Error('NO_AUDIO')
      span.source = undefined
    }
  }
  const sameSound = previous && JSON.stringify(previous.audio) === soundKey
  const cues = sameSound ? parent!.cues : montageCues(plan.audio, (id, v) => read(id, v).cues)
  const id = randomUUID()
  const cache = join(root, 'cache', 'montage')
  await mkdir(cache, { recursive: true, mode: 0o700 })
  const work = await mkdtemp(join(cache, '.work-'))
  let hits = 0
  try {
    const list: string[] = []
    for (const shot of plan.picture) {
      const input = file(shot.project)
      const info = await stat(input)
      const { start, end, frames, x = 50, endX = x, y = 50, endY = y, speed = 1 } = shot
      const key =
        createHash('sha256')
          .update(
            JSON.stringify([
              2,
              shot.project,
              info.size,
              info.mtimeMs,
              info.ino,
              start,
              end,
              frames,
              x,
              endX,
              y,
              endY,
              speed,
            ]),
          )
          .digest('hex') + '.mp4'
      const saved = join(cache, key)
      const now = new Date()
      try {
        await utimes(saved, now, now)
        hits++
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        const tmp = join(work, key)
        await ffmpeg(
          [
            '-threads',
            '2',
            ...restrict,
            '-ss',
            String(start / SECOND),
            '-t',
            String((end - start) / SECOND),
            '-i',
            input,
            '-map',
            '0:v:0',
            '-an',
            '-map_metadata',
            '-1',
            '-vf',
            `settb=AVTB,setpts=(PTS-STARTPTS)/${speed},fps=${fps},scale=1080:1920:force_original_aspect_ratio=increase:force_divisible_by=2,crop=1080:1920:(iw-ow)*${focus(x, endX, frames)}:(ih-oh)*${focus(y, endY, frames)},setsar=1,tpad=stop_mode=clone:stop_duration=0.2`,
            '-frames:v',
            String(frames),
            '-c:v',
            'libx264',
            '-threads',
            '3',
            '-preset',
            'veryfast',
            '-pix_fmt',
            'yuv420p',
            '-crf',
            '15',
            '-bf',
            '0',
            '-video_track_timescale',
            '90000',
            tmp,
          ],
          work,
        )
        await rename(tmp, saved)
      }
      // Pin each input while FFmpeg reads it, including repeated shots.
      const name = list.length + '.mp4'
      await link(saved, join(work, name))
      list.push('file ' + name)
    }
    const cuts = join(work, 'cuts.txt')
    await writeFile(cuts, list.join('\n') + '\n')
    const args = ['-protocol_whitelist', 'file', '-f', 'concat', '-safe', '1', '-i', cuts]
    const filters: string[] = []
    let index = 0
    const labels = plan.audio.map(({ source, duration }, i) => {
      const seconds = duration / SECOND
      let input = 'anullsrc=r=48000:cl=stereo'
      if (source && source.end > source.start) {
        args.push(
          '-threads',
          '1',
          ...restrict,
          '-ss',
          String(source.start / SECOND),
          '-t',
          String((source.end - source.start) / SECOND),
          '-i',
          file(source.project),
        )
        input = `[${++index}:a:0]aresample=48000:first_pts=0,aformat=channel_layouts=stereo${source.speed === 1 ? '' : ',atempo=' + source.speed},apad`
      }
      const label = '[a' + i + ']'
      const fade = Math.min(0.004, seconds / 2)
      filters.push(
        `${input},atrim=duration=${seconds},asetpts=N/SR/TB,afade=t=in:d=${fade},afade=t=out:st=${seconds - fade}:d=${fade}${label}`,
      )
      return label
    })
    filters.push(labels.join('') + 'concat=n=' + labels.length + ':v=0:a=1[out]')
    await ffmpeg(
      [
        ...args,
        '-filter_complex',
        filters.join(';'),
        '-map',
        '0:v:0',
        '-map',
        '[out]',
        '-map_metadata',
        '-1',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        '-f',
        'mp4',
        file(id),
      ],
      work,
    )

    const output = await probe(file(id))
    if (
      !output.audio ||
      Math.abs(output.duration - plan.duration) > 50000 ||
      output.width !== 1080 ||
      output.height !== 1920
    )
      throw Error('INVALID_OUTPUT')
    const project = store.create({
      id,
      version: 1,
      name: recipe.name,
      width: 1080,
      height: 1920,
      duration: plan.duration,
      container: 'mp4',
      montage: recipe,
      cues,
      ...(parent ? { campaign: parent.campaign } : {}),
      clips: clips ?? [
        {
          title: recipe.name,
          start: 0,
          end: plan.duration,
          x: 50,
          ...spokenCaptions,
          position: 22,
          hook: '',
        },
      ],
    })
    return { project, cache: { hits, total: plan.picture.length } }
  } catch (error) {
    await rm(file(id), { force: true })
    throw error
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
