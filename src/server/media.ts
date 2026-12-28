import { direct } from '../direction.ts'
import { clipAudioClips } from '../audio.ts'
import { writeAudioTrack } from './audio.ts'
import {
  calloutMarginV,
  calloutMetrics,
  calloutSubSize,
  captionFontSpec,
  captionSize,
  clipCallouts,
} from '../callouts.ts'
import { insertFilter, verifiedInsert } from './cutaways.ts'
import { motionLayerFilter, stageMotion, verifiedMotionAsset } from './motion-assets.ts'
import { wordEffect } from '../emphasis.ts'
import { captionColor, fps, graphicPlan, readableOn, stripInset } from '../graphics.ts'
import { captionLayer, clipLayers, layerAssEvents, layerAssStyleLine } from '../layers.ts'
import { layer } from './graphics.ts'
import { fitHeight, usesSplitPhoto } from '../layout.ts'
import { panelHeight } from '../panels.ts'
import { loadPanel, panelFile } from './panels.ts'
import { activity, writeBed } from './music.ts'
import { speechWindows } from '../music.ts'
import {
  clipCues,
  clipDuration,
  clipInserts,
  audioSegments,
  joinHalfUs,
  renderSpans,
  segmentClip,
  segmentJoins,
  sourceToOutput,
} from '../segments.ts'
import { mixAccents, packAccents, sampleRate, voiceFilter } from '../sound.ts'
import { shakeExpressions, zoomExpression } from '../zoom.ts'
import { hookMotion, hookSpans, hookTop } from '../hooks.ts'
import { createHash, randomUUID } from 'node:crypto'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, readdirSync } from 'node:fs'
import { open, mkdir, writeFile, rename, rm, stat, utimes } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { highlights, srt, type Cue } from '../captions.ts'
import { clock, SECOND } from '../time.ts'
import { loadOverlay } from './overlay.ts'
import { panSegments, panYSegments, type Edit } from '../model.ts'

const run = promisify(execFile)
export const restrict = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm']
export async function probe(path: string) {
  const { stdout } = await run(
    'ffprobe',
    [
      '-v',
      'error',
      ...restrict,
      '-show_entries',
      'format=duration:stream=codec_type,width,height,codec_name,channels,sample_aspect_ratio,duration:stream_side_data=rotation',
      '-of',
      'json',
      path,
    ],
    { timeout: 30000 },
  )
  const { streams, format } = JSON.parse(stdout)
  const video = streams.find((v: { codec_type: string }) => v.codec_type === 'video')
  const duration = Math.round(Number(format.duration) * SECOND)
  if (!video?.width || !video.height || !Number.isSafeInteger(duration) || duration < 500000)
    throw Error('INVALID_MEDIA')
  const rotate = !!(Number(video.side_data_list?.[0]?.rotation) % 180)
  const audio = streams.find((s: { codec_type: string }) => s.codec_type === 'audio')
  const videoDur = Number(video.duration)
  const audioDur = Number(audio?.duration)
  return {
    width: rotate ? video.height : video.width,
    height: rotate ? video.width : video.height,
    duration,
    codec: video.codec_name,
    sar: video.sample_aspect_ratio,
    audio: audio?.codec_name,
    channels: Number(audio?.channels) || 1,
    syncDeltaMs:
      Number.isFinite(videoDur) && Number.isFinite(audioDur)
        ? Math.round(Math.abs(videoDur - audioDur) * 1000)
        : undefined,
  }
}

function assTime(us: number) {
  const t = clock(Math.round(us / 10000) * 10000, true).slice(0, -1)
  return t.length === 8 ? '0:' + t : t
}
function plain(s: string) {
  return s.replaceAll('\\', '＼').replaceAll('{', '｛').replaceAll('}', '｝').replace(/\s+/g, ' ')
}
function hookTags(clip: Edit, span: { start: number; end: number }) {
  const { ms, shift, scale, alpha } = hookMotion(clip, span)
  const y = hookTop(clip)
  if (shift) return `{\\move(540,${y + shift},540,${y},0,${ms})}`
  if (alpha) return `{\\alpha&H${alpha.toString(16)}&\\t(0,${ms},\\alpha&H00&)}`
  if (scale !== 100) return `{\\fscx${scale}\\fscy${scale}\\t(0,${ms},\\fscx100\\fscy100)}`
  return ''
}

function bgr(hex: string) {
  return (hex.slice(5) + hex.slice(3, 5) + hex.slice(1, 3)).toUpperCase()
}

export function subtitles(clip: Edit, cues: Cue[]) {
  const rgb = captionColor(clip)
  const accentBgr = bgr(rgb)
  const boxColor = clip.highlightColor ?? rgb
  const boxBgr = bgr(boxColor)
  const boxInkBgr = bgr(readableOn(boxColor))
  const kwRgb = clip.keywordColor
  const kwBgr = kwRgb ? bgr(kwRgb) : undefined
  const kwInkBgr = kwRgb ? bgr(readableOn(kwRgb)) : undefined
  const ink = clip.style === 'gold' ? '&H00' + accentBgr : '&H00FFFFFF'
  const theme = clip.captionTheme ?? 'classic'
  const capFont = captionFontSpec(clip.captionFont, theme).ass
  const capBorder =
    theme === 'pill'
      ? '&H2015171C,&H2015171C,-1,0,0,0,100,100,0,0,3,14,0'
      : theme === 'editorial'
        ? '&H35111419,&H35111419,-1,0,0,0,100,100,0,0,3,10,0'
        : theme === 'punch'
          ? '&H00131010,&H80000000,-1,0,0,0,100,100,0,0,1,8,4'
          : theme === 'highlight'
            ? '&H00131010,&H60000000,-1,0,0,0,100,100,0,0,1,6,2'
            : '&H00131010,&H60000000,-1,0,0,0,100,100,0,0,1,5,2'
  const placedCallouts = clipCallouts(clip)
  const placedLayers = clipLayers(clip).filter((l) => l.kind !== 'motion')
  const baseLayer = placedLayers.length ? captionLayer : 0
  const capSize = captionSize(clip)
  const capMarginV = Math.round(19.2 * clip.position)
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'ScaledBorderAndShadow: yes',
    '[V4+ Styles]',
    'Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding',
    'Style: Caption,' +
      capFont +
      ',' +
      capSize +
      ',' +
      ink +
      ',&H00FFFFFF,' +
      capBorder +
      ',2,72,72,' +
      capMarginV +
      ',1',
    ...(theme === 'highlight'
      ? [
          'Style: CaptionBox,' +
            capFont +
            ',' +
            capSize +
            ',&H00' +
            boxInkBgr +
            ',&H00' +
            boxInkBgr +
            ',&H00' +
            boxBgr +
            ',&H00' +
            boxBgr +
            ',-1,0,0,0,100,100,0,0,3,10,0,2,72,72,' +
            capMarginV +
            ',1',
        ]
      : []),
    'Style: Hook,DejaVu Sans,73,&H00FFFFFF,&H00FFFFFF,&H00131010,&H60000000,-1,0,0,0,100,100,0,0,1,5,2,8,65,65,' +
      hookTop(clip) +
      ',1',
    'Style: Card,DejaVu Sans,70,&H00191411,&H00191411,&H0064D6FF,&H0064D6FF,-1,0,0,0,100,100,0,0,3,12,0,8,88,88,' +
      hookTop(clip) +
      ',1',
    ...(placedCallouts.length
      ? [
          `Style: CalloutStat,DejaVu Sans,${calloutMetrics.stat.size},&H0015171C,&H0015171C,&H00` +
            accentBgr +
            ',&H00' +
            accentBgr +
            ',-1,0,0,0,100,100,0,0,3,18,0,8,72,72,360,1',
          `Style: CalloutQuote,DejaVu Serif,${calloutMetrics.quote.size},&H00FFFFFF,&H00FFFFFF,&H1814161B,&H1814161B,-1,0,0,0,100,100,0,0,3,16,0,8,80,80,360,1`,
          `Style: CalloutAlert,DejaVu Sans,${calloutMetrics.alert.size},&H00FFFFFF,&H00FFFFFF,&H003B3CE0,&H003B3CE0,-1,0,0,0,100,100,0,0,3,16,0,8,72,72,360,1`,
          `Style: CalloutLower,${capFont},${calloutMetrics.lower.size},&H00FFFFFF,&H00FFFFFF,&H16111419,&H16111419,-1,0,0,0,100,100,0,0,3,14,0,7,64,180,1229,1`,
        ]
      : []),
    ...(placedLayers.length ? [layerAssStyleLine()] : []),
    '[Events]',
    'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text',
  ]
  const fmt = (s: string) => plain(theme === 'punch' ? s.toUpperCase() : s)
  const line = (
    start: number,
    end: number,
    text: string,
    styleName = 'Caption',
    layerNum = baseLayer,
  ) => {
    if (assTime(start) === assTime(end)) return
    lines.push(
      [
        'Dialogue: ' + layerNum,
        assTime(start),
        assTime(end),
        styleName,
        '',
        0,
        0,
        0,
        '',
        text,
      ].join(','),
    )
  }
  if (clip.style !== 'off')
    for (const c of cues) {
      if (clip.style === 'karaoke') {
        for (const span of highlights(c, clip.wordWindow)) {
          const { animate, text, peak, rise, settle, marked } = wordEffect(clip, span)
          const wordBgr = marked && kwBgr ? kwBgr : accentBgr
          const wordBoxTags =
            marked && kwBgr && kwInkBgr
              ? '\\1c&H' + kwInkBgr + '&\\3c&H' + kwBgr + '&\\4c&H' + kwBgr + '&'
              : ''
          const scale = animate
            ? '\\fscx96\\fscy96\\t(0,' +
              rise +
              ',\\fscx' +
              peak +
              '\\fscy' +
              peak +
              ')\\t(' +
              rise +
              ',' +
              settle +
              ',\\fscx100\\fscy100)'
            : ''
          if (theme === 'highlight') {
            const before = span.words.slice(0, span.active).map(fmt).join(' ')
            const after = span.words
              .slice(span.active + 1)
              .map(fmt)
              .join(' ')
            const activeTags = wordBoxTags + scale
            line(
              span.start,
              span.end,
              (before ? before + ' ' : '') +
                '{\\alpha&HFF&' +
                scale +
                '}' +
                fmt(text) +
                '{\\r}' +
                (after ? ' ' + after : ''),
              'Caption',
              baseLayer,
            )
            line(
              span.start,
              span.end,
              (before ? '{\\alpha&HFF&}' + before + ' {\\r}' : '') +
                (activeTags ? '{' + activeTags + '}' : '') +
                fmt(text) +
                (after ? '{\\alpha&HFF&} ' + after : ''),
              'CaptionBox',
              baseLayer + 1,
            )
          } else {
            line(
              span.start,
              span.end,
              span.words
                .map((w, i) =>
                  i === span.active
                    ? '{\\1c&H' + wordBgr + '&' + scale + '}' + fmt(text) + '{\\r}'
                    : fmt(w),
                )
                .join(' '),
            )
          }
        }
      } else line(c.start, c.end, fmt(c.text))
    }
  // HyperFrames supplies its own title. Keep the ASS sidecar free of duplicate text.
  for (const span of clip.graphics ? [] : hookSpans(clip)) {
    const style = span.look === 'card' ? 'Card' : 'Hook'
    const accent = span.look === 'accent' ? '{\\1c&H64D6FF&}' : ''
    lines.push(
      [
        'Dialogue: ' + (baseLayer ? baseLayer + 2 : 1),
        assTime(span.start),
        assTime(span.end),
        style,
        '',
        0,
        0,
        0,
        '',
        accent + hookTags(clip, span) + plain(span.text),
      ].join(','),
    )
  }
  for (const item of placedCallouts) {
    if (assTime(item.outStart) === assTime(item.outEnd)) continue
    const styleName =
      item.style === 'quote'
        ? 'CalloutQuote'
        : item.style === 'alert'
          ? 'CalloutAlert'
          : item.style === 'lower'
            ? 'CalloutLower'
            : 'CalloutStat'
    const marginV = calloutMarginV(item.position)
    const body =
      item.style === 'lower'
        ? '{\\1c&H' +
          accentBgr +
          '&}▎{\\r}' +
          plain(item.text) +
          (item.subtext ? '\\N{\\fs34\\1c&H' + accentBgr + '&}' + plain(item.subtext) : '')
        : item.subtext
          ? plain(item.text) + '\\N{\\fs' + calloutSubSize + '}' + plain(item.subtext)
          : plain(item.text)
    const motionTag =
      item.style === 'lower'
        ? `{\\fad(140,140)\\move(24,${marginV},64,${marginV},0,180)}`
        : '{\\fscx86\\fscy86\\t(0,160,\\fscx100\\fscy100)}'
    lines.push(
      [
        'Dialogue: ' + (baseLayer ? baseLayer + 3 : 2),
        assTime(item.outStart),
        assTime(item.outEnd),
        styleName,
        '',
        0,
        0,
        marginV,
        '',
        motionTag + body,
      ].join(','),
    )
  }
  for (const item of placedLayers) {
    lines.push(...layerAssEvents(item, clip))
  }
  return lines.join('\n') + '\n'
}
function encode(
  args: string[],
  cwd: string,
  duration: number,
  progress: (n: number) => void,
  signal?: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn('ffmpeg', args, { cwd, signal, stdio: ['ignore', 'pipe', 'pipe'] })
    let tail = ''
    child.stderr.on('data', (b) => {
      tail = (tail + b).slice(-1200)
    })
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (line.startsWith('out_time_us=')) {
        const n = Number(line.slice(12))
        if (Number.isFinite(n))
          progress(Math.max(0, Math.min(99, Math.floor((n * 100) / duration))))
      }
    })
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(Error('ffmpeg ' + code + ' ' + tail)),
    )
  })
}

export async function render(
  source: string,
  dir: string,
  clip: Edit,
  track: Cue[],
  progress: (n: number) => void,
  home = process.env.FRAMECOOK_HOME || '.framecook',
  onMotion: (phase: 'animating' | 'cached' | 'rendered') => void = () => {},
  onMetrics: (metrics: NonNullable<import('../model.ts').Job['metrics']>) => void = () => {},
  preview?: { signal: AbortSignal },
) {
  const resolved = direct(clip, track)
  if (resolved.marks.some((m) => !m.step.disabled && m.issue)) throw Error('STALE_DIRECTION')
  clip = resolved.edit
  await mkdir(dir, { recursive: true })
  const started = Date.now()
  try {
    const plan = graphicPlan(clip)
    if (plan) await layer(home, dir, plan, onMotion)
    return await renderProject(
      source,
      dir,
      clip,
      track,
      progress,
      home,
      started,
      onMetrics,
      preview,
    )
  } finally {
    for (const i of (clip.inserts ?? []).keys())
      await rm(join(dir, 'insert' + i + '.mp4'), { force: true })
    if (clip.graphics) await rm(join(dir, 'graphics.mov'), { force: true })
    if (clip.brandOverlay) await rm(join(dir, 'brand.png'), { force: true })
    if (clip.music?.enabled) await rm(join(dir, 'bed.pcm'), { force: true })
    if (clip.audioClips?.length) await rm(join(dir, 'custom-audio.pcm'), { force: true })
    for (const i of clipLayers(clip)
      .filter((l) => l.kind === 'motion')
      .keys())
      await rm(join(dir, 'mlayer' + i + '.mov'), { force: true })
  }
}
function filterPath(path: string) {
  return "'" + path.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll(':', '\\:') + "'"
}
function panExpr(clip: Edit) {
  let pan = ''
  for (const s of panSegments(clip)) {
    const at = (s.at - clip.start) / SECOND
    const target =
      s.x === s.to
        ? String(s.x / 100)
        : '(' +
          s.x / 100 +
          '+(' +
          (s.to - s.x) / 100 +
          ')*(t-' +
          at +
          ')/' +
          (s.until - s.at) / SECOND +
          ')'
    pan = pan ? 'if(gte(t\\,' + at + ')\\,' + target + '\\,' + pan + ')' : target
  }
  return pan
}
function panYExpr(clip: Edit) {
  let pan = ''
  for (const s of panYSegments(clip)) {
    const at = (s.at - clip.start) / SECOND
    const target =
      s.y === s.to
        ? String(s.y / 100)
        : '(' +
          s.y / 100 +
          '+(' +
          (s.to - s.y) / 100 +
          ')*(t-' +
          at +
          ')/' +
          (s.until - s.at) / SECOND +
          ')'
    pan = pan ? 'if(gte(t\\,' + at + ')\\,' + target + '\\,' + pan + ')' : target
  }
  return pan
}
function cropChain(
  clip: Edit,
  picture: number,
  srcW: number,
  srcH: number,
  tag: number,
  hold = '',
  panel = '',
) {
  const layout = clip.layout ?? 'fill'
  const pan = panExpr(clip)
  const panY = panYExpr(clip)
  const emphasis = zoomExpression(clip)
  const shake = shakeExpressions(clip)
  const cropArgs = (w: number, h: number) =>
    shake
      ? `,crop=${w}:${h}:x='clip((iw-ow)/2-(${shake.dx}),0,iw-ow)':y='clip((ih-oh)/2-(${shake.dy}),0,ih-oh)'`
      : `,crop=${w}:${h}`
  if (layout === 'split-photo') {
    if (!panel) throw Error('MISSING_PANEL_IMAGE')
    const paneH = panelHeight
    const zoom = clip.zoom ?? 100
    const magnify =
      emphasis || zoom === 100 ? '' : `,crop=w=trunc(iw*100/${zoom})*2:h=trunc(ih*100/${zoom})*2`
    const resize = emphasis
      ? `,scale=w='4*round(1080*(${zoom}+${emphasis})/400)':h='4*round(${paneH}*(${zoom}+${emphasis})/400)':eval=frame${cropArgs(1080, paneH)}`
      : `,scale=1080:${paneH}`
    return (
      `crop=w=trunc(min(iw\\,ih*1080/${paneH})/2)*2:h=trunc(min(ih\\,iw*${paneH}/1080)/2)*2:x=(iw-ow)*${pan}:y=(ih-oh)*${panY}` +
      magnify +
      resize +
      `,setsar=1,pad=1080:${picture}:0:0[top${tag}];` +
      `movie=${filterPath(panel)},setsar=1[panel${tag}];` +
      `[top${tag}][panel${tag}]overlay=0:${paneH}:shortest=0${hold}`
    )
  }
  if (layout === 'fit') {
    const fgH = fitHeight(srcW, srcH, picture)
    const y = Math.floor((picture - fgH) / 2)
    const fgScale = emphasis
      ? `scale=w='4*round(1080*(100+${emphasis})/400)':h='4*round(${fgH}*(100+${emphasis})/400)':eval=frame:flags=lanczos${cropArgs(1080, fgH)}`
      : `scale=1080:${fgH}:flags=lanczos`
    return (
      `split[bgS${tag}][fgS${tag}];` +
      `[bgS${tag}]scale=90:160:force_original_aspect_ratio=increase,crop=90:160,boxblur=6:2,eq=brightness=-0.18:saturation=0.84,scale=1080:${picture},setsar=1[bg${tag}];` +
      `[fgS${tag}]${fgScale},setsar=1[fg${tag}];` +
      `[bg${tag}][fg${tag}]overlay=0:${y}:shortest=1${hold},setsar=1`
    )
  }
  if (layout === 'split') {
    const ratio = (clip.splitRatio ?? 50) / 100
    const topH = Math.max(2, Math.floor((picture * ratio) / 2) * 2)
    const botH = picture - topH
    const splitX = (clip.splitX ?? 75) / 100
    // Emphasize the speaker without moving the gameplay or the panel boundary.
    const topScale = emphasis
      ? `scale=w='2*round(1080*(100+${emphasis})/200)':h='2*round(${topH}*(100+${emphasis})/200)':eval=frame${cropArgs(1080, topH)}`
      : `scale=1080:${topH}`
    const r = clip.camRect
    const camCrop = r
      ? `crop=w=max(2\\,trunc(iw*${r.w}/2)*2):h=max(2\\,trunc(ih*${r.h}/2)*2):x=trunc(iw*${r.x}):y=trunc(ih*${r.y}),`
      : ''
    const topPanX = r ? '0.5' : pan
    const topPanY = r ? '0.5' : panY
    return (
      `split[topS${tag}][botS${tag}];` +
      `[topS${tag}]${camCrop}crop=w=trunc(min(iw\\,ih*1080/${topH})/2)*2:h=trunc(min(ih\\,iw*${topH}/1080)/2)*2:x=(iw-ow)*${topPanX}:y=(ih-oh)*${topPanY},${topScale},setsar=1[top${tag}];` +
      `[botS${tag}]crop=w=trunc(min(iw\\,ih*1080/${botH})/2)*2:h=trunc(min(ih\\,iw*${botH}/1080)/2)*2:x=(iw-ow)*${splitX}:y=(ih-oh)*${panY},scale=1080:${botH},setsar=1[bot${tag}];` +
      `[top${tag}][bot${tag}]vstack=inputs=2${hold},setsar=1`
    )
  }
  const zoom = clip.zoom ?? 100
  const magnify =
    emphasis || zoom === 100
      ? ''
      : ',crop=w=trunc(iw*50/' + zoom + ')*2:h=trunc(ih*50/' + zoom + ')*2'
  // Overscan the cropped picture only. Hold, captions and campaign marks stay in output coordinates.
  const resize = emphasis
    ? `,scale=w='4*round(1080*(${zoom}+${emphasis})/400)':h='4*round(${picture}*(${zoom}+${emphasis})/400)':eval=frame${cropArgs(1080, picture)}`
    : ',scale=1080:' + picture
  return (
    'crop=w=trunc(min(iw\\,ih*1080/' +
    picture +
    ')/2)*2:h=trunc(min(ih\\,iw*' +
    picture +
    '/1080)/2)*2:x=(iw-ow)*' +
    pan +
    ':y=(ih-oh)*' +
    panY +
    magnify +
    (emphasis ? resize + hold : hold + resize) +
    ',setsar=1'
  )
}
function joinFilter(clip: Edit, picture: number) {
  const joins = segmentJoins(clip).filter((j) => j.transition !== 'none')
  if (!joins.length) return ''
  const hw = joinHalfUs / SECOND
  const boosts: string[] = []
  const shifts: string[] = []
  const flashes: { at: number }[] = []
  for (const j of joins) {
    const at = j.at / SECOND
    if (j.transition === 'flash') {
      flashes.push({ at })
    } else if (j.transition === 'zoom') {
      const p = `max(0\\,1-abs(t-${at})/${hw})`
      boosts.push(`0.18*pow(${p}\\,2)`)
    } else if (j.transition === 'whip') {
      const p = `max(0\\,1-abs(t-${at})/${hw})`
      boosts.push(`0.24*${p}`)
      shifts.push(
        `if(lt(t\\,${at})\\,108*pow(max(0\\,1-(${at}-t)/${hw})\\,2)*gte(t\\,${at - hw})\\,-108*pow(max(0\\,1-(t-${at})/${hw})\\,2)*lte(t\\,${at + hw}))`,
      )
    }
  }
  let chain = ''
  if (boosts.length) {
    const boostExpr = boosts.length === 1 ? boosts[0] : `min(0.28\\,${boosts.join('+')})`
    const shiftExpr = shifts.length ? shifts.join('+') : '0'
    chain +=
      `,scale=w='4*round(1080*(1+${boostExpr})/4)':h='4*round(${picture}*(1+${boostExpr})/4)':eval=frame` +
      `,crop=1080:${picture}:x='clip((iw-ow)/2+(${shiftExpr})\\,0\\,iw-ow)':y='(ih-oh)/2'`
  }
  flashes.forEach(({ at }, idx) => {
    const start = Math.max(0, at - hw)
    const end = at + hw
    const dur = Math.max(0.06, end - start)
    const inDur = Math.max(0.02, at - start - 0.017)
    const outStart = Math.min(dur - 0.02, at - start + 0.017)
    const outDur = Math.max(0.02, dur - outStart)
    chain +=
      `[jbase${idx}];color=c=white@0.88:s=1080x${picture}:r=30:d=${dur.toFixed(4)},` +
      `format=yuva420p,fade=t=in:st=0:d=${inDur.toFixed(4)}:alpha=1,` +
      `fade=t=out:st=${outStart.toFixed(4)}:d=${outDur.toFixed(4)}:alpha=1,` +
      `setpts=PTS+${start.toFixed(4)}/TB[jfl${idx}];` +
      `[jbase${idx}][jfl${idx}]overlay=x=0:y=0:eof_action=pass:shortest=0:enable='between(t\\,${start.toFixed(4)}\\,${end.toFixed(4)})'`
  })
  return chain
}

function audioSlice(input: number, speed: number, seconds: number, label: string) {
  const fade = Math.min(0.004, seconds / 4)
  const tempo = speed !== 1 ? `,atempo=${speed}` : ''
  return `[${input}:a:0]aresample=48000:first_pts=0${tempo},apad,atrim=duration=${seconds},asetpts=N/SR/TB,afade=t=in:d=${fade},afade=t=out:st=${seconds - fade}:d=${fade}[${label}]`
}

async function renderProject(
  source: string,
  dir: string,
  clip: Edit,
  track: Cue[],
  progress: (n: number) => void,
  home: string,
  started: number,
  onMetrics: (metrics: NonNullable<import('../model.ts').Job['metrics']>) => void,
  preview?: { signal: AbortSignal },
) {
  preview?.signal.throwIfAborted()
  const splitPhoto = usesSplitPhoto(clip)
  if (splitPhoto && !clip.panelImage) throw Error('MISSING_PANEL_IMAGE')
  const panelId = splitPhoto ? clip.panelImage! : undefined
  if (panelId) await loadPanel(home, panelId)
  const panelPath = panelId ? resolve(panelFile(home, panelId)) : undefined
  if (clip.overlay) await writeFile(join(dir, 'overlay.png'), await loadOverlay(home, clip.overlay))
  if (clip.brandOverlay)
    await writeFile(join(dir, 'brand.png'), await loadOverlay(home, clip.brandOverlay))
  const segs = audioSegments(clip)
  const replaceAudio = !!clip.sourceAudio?.length
  const spans = renderSpans(clip)
  const multi = spans.length > 1 || spans.some((s) => s.speed !== 1)
  const outItems = clipInserts(clip)
  for (const [i, item] of outItems.entries())
    await writeFile(join(dir, 'insert' + i + '.mp4'), await verifiedInsert(home, item))
  const motionItems: { layer: import('../layers.ts').PlacedLayer; file: string; tag: string }[] = []
  const stagedMotion = new Map<string, { file: string; duration: number }>()
  for (const [i, item] of clipLayers(clip)
    .filter((l) => l.kind === 'motion')
    .entries()) {
    if (!item.asset) throw Error('MISSING_MOTION_ASSET')
    let staged = stagedMotion.get(item.asset)
    if (!staged) {
      const file = 'mlayer' + i + '.mov'
      const { movPath, meta } = await verifiedMotionAsset(home, item)
      await rm(join(dir, file), { force: true })
      await stageMotion(movPath, join(dir, file))
      staged = { file, duration: meta.duration }
      stagedMotion.set(item.asset, staged)
    }
    if ((item.offset ?? 0) >= staged.duration) throw Error('INVALID_MOTION_RANGE')
    motionItems.push({ layer: item, file: staged.file, tag: String(i) })
  }
  const motionUnder = motionLayerFilter(motionItems.filter((m) => m.layer.resolvedOrder < 50))
  const motionOver = motionLayerFilter(motionItems.filter((m) => m.layer.resolvedOrder >= 50))
  const cues = clipCues(clip, track)
  await writeFile(join(dir, 'clip.ass'), subtitles(clip, cues))
  await writeFile(join(dir, 'clip.srt'), srt(cues))
  const duration = clipDuration(clip)
  const device = '/dev/dri/renderD128'
  const holdOut = clip.holdAt !== undefined ? sourceToOutput(clip, clip.holdAt) : undefined
  const hold =
    holdOut === undefined
      ? ''
      : ',trim=end=' + holdOut / SECOND + ',tpad=stop_mode=clone:stop_duration=0.6'
  const picture = clip.captionBand && !splitPhoto ? 1296 : 1920
  const plan = graphicPlan(clip)
  const motion = plan
    ? '[base];movie=graphics.mov:dec_threads=1[words];[base][words]overlay=x=0:y=' +
      (hookTop(clip) - stripInset) +
      ":eof_action=pass:repeatlast=0:enable='lt(t," +
      plan.frames / fps +
      ")'"
    : ''
  const barHex = captionColor(clip).slice(1)
  const barDur = Math.max(0.1, duration / SECOND)
  const progressBar = clip.progressBar
    ? `[pbarbg];color=c=0x${barHex}:s=1080x10:d=${barDur + 0.5}:r=30[pbar];[pbarbg][pbar]overlay=x='round(-1080+1080*min(1\\,t/${barDur}))':y=0:eof_action=pass:shortest=0`
    : ''
  const fontsDir = resolve(home, 'fonts')
  const hasFonts =
    existsSync(fontsDir) && readdirSync(fontsDir).some((f) => /\.(ttf|otf)$/i.test(f))
  const assFilter = hasFonts
    ? `,ass=clip.ass:fontsdir='${fontsDir.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll(':', '\\:')}'`
    : ',ass=clip.ass'
  const finish =
    insertFilter(outItems, 0, picture) +
    (clip.captionBand && !splitPhoto ? ',pad=1080:1920:0:0:color=0x111419' : '') +
    motionUnder +
    assFilter +
    motion +
    motionOver +
    (clip.overlay ? '[picture];movie=overlay.png[mark];[picture][mark]overlay=repeatlast=1' : '') +
    (clip.brandOverlay
      ? '[branded];movie=brand.png[bmark];[branded][bmark]overlay=repeatlast=1'
      : '') +
    progressBar +
    // Keep all layout, text and overlay operations in export coordinates.
    (preview ? ',scale=540:960:flags=fast_bilinear,setsar=1' : '')
  const input = await probe(source)
  if (replaceAudio && !input.audio) throw Error('NO_AUDIO')
  const accents = packAccents(mixAccents(clip, track))
  if (accents.length) {
    // Seek over silence so sparse effects stay inexpensive even on long cuts.
    const file = await open(join(dir, 'accent.pcm'), 'w')
    try {
      for (const { offset, samples } of accents) {
        const pcm = Buffer.alloc(samples.length * 4)
        samples.forEach((sample, i) => pcm.writeFloatLE(sample, i * 4))
        let written = 0
        while (written < pcm.length) {
          const result = await file.write(pcm, written, pcm.length - written, offset * 4 + written)
          if (!result.bytesWritten) throw Error('INCOMPLETE_EFFECT')
          written += result.bytesWritten
        }
      }
    } finally {
      await file.close()
    }
  }
  const music = clip.music?.enabled ? clip.music : undefined
  const customAudio = clipAudioClips(clip)
  const extras: string[] = []
  const layers: string[] = []
  const filters: string[] = []
  const channels = input.audio ? input.channels : music || customAudio.length ? 2 : 1
  const pictureInputs = multi ? spans.length : 1
  const baseInputs = pictureInputs + (replaceAudio ? segs.length : 0)
  function addLayer(path: string, format: string, count: number) {
    const index = baseInputs + layers.length
    extras.push('-f', format, '-ar', String(sampleRate), '-ac', String(count), '-i', path)
    // Pin auxiliary inputs before amix negotiates the output channel layout.
    filters.push(`[${index}:a:0]aformat=channel_layouts=${channels}c[layer${index}]`)
    layers.push(`[layer${index}]`)
  }
  if (music) {
    let windows = cues.length ? speechWindows(cues, 0, duration) : []
    if (!cues.length && input.audio && music.duck) {
      windows = []
      for (const s of segs) {
        const speed = s.speed ?? 1
        const found = await activity(source, s.start, s.end)
        for (const w of found)
          windows.push({
            start: s.outStart + Math.round(w.start / speed),
            end: s.outStart + Math.round(w.end / speed),
          })
      }
    }
    await writeBed(home, dir, music, duration, windows)
    addLayer('bed.pcm', 's16le', 2)
  }
  if (customAudio.length) {
    await writeAudioTrack(home, dir, customAudio, duration)
    addLayer('custom-audio.pcm', 'f32le', 2)
  }
  if (accents.length) addLayer('accent.pcm', 'f32le', 1)
  const sourceInputs: string[] = []
  const multiAudio: string[] = []
  let cachedSegments = 0
  if (multi) {
    const srcInfo = await stat(source)
    const stamp = `${srcInfo.ino}-${srcInfo.size}-${srcInfo.mtimeMs}`
    const cacheDir = join(home, 'cache', 'segments')
    await mkdir(cacheDir, { recursive: true, mode: 0o700 })
    let cursor = 0,
      prevFrame = 0
    for (const [i, s] of spans.entries()) {
      const speed = s.speed
      const srcSec = (s.end - s.start) / SECOND
      const outUs = s.outEnd - s.outStart
      const outSec = outUs / SECOND
      cursor += outUs
      const nextFrame = (i === spans.length - 1 ? Math.ceil : Math.round)((cursor * 30) / SECOND)
      const frames = Math.max(1, nextFrame - prevFrame)
      prevFrame = nextFrame
      const chain = cropChain(
        segmentClip(clip, s),
        picture,
        input.width,
        input.height,
        0,
        '',
        panelPath,
      )
      const key = createHash('sha256')
        .update(
          JSON.stringify([
            stamp,
            s.start,
            s.end,
            speed,
            frames,
            chain,
            !!input.audio,
            input.channels,
          ]),
        )
        .digest('hex')
      const cached = join(cacheDir, key + '.mkv')
      if (existsSync(cached)) {
        const now = new Date()
        await utimes(cached, now, now)
        cachedSegments++
      } else {
        // A concurrent export may be preparing the same cache key.
        const tmp = join(cacheDir, '.' + randomUUID() + '.mkv')
        try {
          const pts = speed !== 1 ? `setpts=(PTS-STARTPTS)/${speed}` : 'setpts=PTS-STARTPTS'
          const af = audioSlice(0, speed, outSec, 'a0')
          const vf = `[0:v:0]${chain},${pts},fps=30,tpad=stop_mode=clone:stop_duration=0.2,trim=end_frame=${frames},setpts=PTS-STARTPTS[v0]`
          await run(
            'ffmpeg',
            [
              '-v',
              'error',
              '-y',
              '-nostdin',
              '-threads',
              '2',
              '-filter_threads',
              '2',
              ...restrict,
              '-ss',
              String(s.start / SECOND),
              '-t',
              String(srcSec + 0.1),
              '-i',
              source,
              '-filter_complex',
              input.audio ? vf + ';' + af : vf,
              '-map',
              '[v0]',
              ...(input.audio ? ['-map', '[a0]'] : []),
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-crf',
              '16',
              '-pix_fmt',
              'yuv420p',
              '-r',
              '30',
              ...(input.audio ? ['-c:a', 'pcm_s16le', '-ar', '48000'] : []),
              '-map_metadata',
              '-1',
              tmp,
            ],
            { timeout: 300000, signal: preview?.signal },
          )
          await rename(tmp, cached)
        } finally {
          await rm(tmp, { force: true })
        }
      }
      sourceInputs.push(...restrict, '-i', cached)
    }
    if (input.audio && !replaceAudio) {
      multiAudio.push(
        `${spans.map((_, i) => `[${i}:a:0]`).join('')}concat=n=${spans.length}:v=0:a=1[srca]`,
      )
    }
  } else {
    sourceInputs.push(...restrict, '-ss', String(spans[0].start / SECOND), '-i', source)
  }
  if (replaceAudio) {
    // Seek only the retained sound ranges. Separate inputs keep picture caching
    // independent and prevent mixing the displaced dialogue back into the track.
    const labels = segs.map((s, i) => {
      sourceInputs.push(
        ...restrict,
        '-threads',
        '1',
        '-ss',
        String(s.start / SECOND),
        '-t',
        String((s.end - s.start) / SECOND),
        '-i',
        source,
      )
      const label = 'line' + i
      multiAudio.push(
        audioSlice(pictureInputs + i, s.speed ?? 1, (s.outEnd - s.outStart) / SECOND, label),
      )
      return '[' + label + ']'
    })
    multiAudio.push(labels.join('') + 'concat=n=' + labels.length + ':v=0:a=1[srca]')
  }
  const speechFilter = input.audio ? voiceFilter(clip.voice) : ''
  const audioFilters = [...multiAudio, ...filters]
  let speechLabel = multi || replaceAudio ? '[srca]' : '[0:a:0]'
  if (speechFilter) {
    audioFilters.push(`${speechLabel}${speechFilter}[voice]`)
    speechLabel = '[voice]'
  }
  if (input.audio) layers.unshift(speechLabel)
  const audioMap: string[] = []
  if (extras.length) {
    // Keep the filter graph finite even when the source is longer than the cut
    // or a short accent is the only audio. Output -t alone leaves apad unbounded.
    const seconds = duration / SECOND
    audioFilters.push(
      layers.join('') +
        `amix=inputs=${layers.length}:duration=longest:normalize=0,alimiter=limit=0.95:level=0:latency=1,` +
        `atrim=duration=${seconds},apad=whole_dur=${seconds}[mixed]`,
    )
    audioMap.push('-map', '[mixed]')
  } else if (speechFilter) {
    audioMap.push('-map', '[voice]')
  } else if (multi || replaceAudio) {
    if (input.audio) audioMap.push('-map', '[srca]')
  } else {
    audioMap.push('-map', '0:a:0?')
  }
  const file = join(dir, 'partial.mp4')
  for (const hw of !preview && existsSync(device) && process.env.FRAMECOOK_CPU !== '1'
    ? [true, false]
    : [false]) {
    try {
      const graphArgs: string[] = []
      const joinFx = joinFilter(clip, picture)
      if (multi) {
        const vFilters: string[] = [
          `${spans.map((_, i) => `[${i}:v:0]`).join('')}concat=n=${spans.length}:v=1:a=0,setpts=N/(30*TB)${joinFx}${hold}${finish}${hw ? ',format=nv12,hwupload' : ''}[vout]`,
        ]
        graphArgs.push(
          '-filter_complex',
          [...vFilters, ...audioFilters].join(';'),
          '-map',
          '[vout]',
          ...audioMap,
          '-r',
          '30',
        )
      } else {
        const base =
          cropChain(
            segmentClip(clip, spans[0]),
            picture,
            input.width,
            input.height,
            0,
            hold,
            panelPath,
          ) +
          joinFx +
          finish
        graphArgs.push(
          '-map',
          '0:v:0',
          ...(audioFilters.length ? ['-filter_complex', audioFilters.join(';')] : []),
          ...audioMap,
          '-vf',
          base + (hw ? ',format=nv12,hwupload' : ''),
        )
      }
      await encode(
        [
          '-v',
          'error',
          '-y',
          '-nostdin',
          '-threads',
          '2',
          '-filter_threads',
          '2',
          ...(hw ? ['-vaapi_device', device] : []),
          ...sourceInputs,
          ...extras,
          '-t',
          String(duration / SECOND),
          ...graphArgs,
          '-map_metadata',
          '-1',
          ...(hw
            ? ['-c:v', 'h264_vaapi', '-qp', '21']
            : [
                '-c:v',
                'libx264',
                '-threads',
                '4',
                '-preset',
                preview ? 'ultrafast' : 'veryfast',
                '-crf',
                preview ? '19' : '20',
                ...(preview ? ['-g', '30'] : []),
                '-pix_fmt',
                'yuv420p',
              ]),
          '-c:a',
          'aac',
          '-b:a',
          '160k',
          '-movflags',
          '+faststart',
          '-progress',
          'pipe:1',
          'partial.mp4',
        ],
        dir,
        duration,
        progress,
        preview?.signal,
      )
      const out = await probe(file)
      if (
        out.width !== (preview ? 540 : 1080) ||
        out.height !== (preview ? 960 : 1920) ||
        out.sar !== '1:1' ||
        out.codec !== 'h264' ||
        ((input.audio || extras.length) && out.audio !== 'aac') ||
        (extras.length && out.channels !== channels) ||
        Math.abs(out.duration - duration) > 200000
      )
        throw Error('INVALID_OUTPUT')
      const finalFile = join(dir, 'clip.mp4')
      await rename(file, finalFile)
      const finalStat = await stat(finalFile)
      onMetrics({
        elapsedMs: Date.now() - started,
        diskBytes: finalStat.size,
        ...(out.syncDeltaMs !== undefined ? { syncDeltaMs: out.syncDeltaMs } : {}),
        ...(multi ? { cachedSegments, totalSegments: spans.length } : {}),
        peakRssKiB: process.resourceUsage().maxRSS,
      })
      return hw ? 'h264_vaapi' : 'libx264'
    } catch (e) {
      await rm(file, { force: true })
      if (!hw) throw e
    }
  }
  throw Error('NO_ENCODER')
}

// Fetch just the visible span. One peak per ~25ms, regardless of source sample rate.
export async function waveform(source: string, start: number, end: number) {
  const { stdout } = await run(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      ...restrict,
      '-ss',
      String(start / SECOND),
      '-i',
      source,
      '-t',
      String((end - start) / SECOND),
      '-vn',
      '-ac',
      '1',
      '-ar',
      '2000',
      '-f',
      's16le',
      'pipe:1',
    ],
    { encoding: 'buffer', maxBuffer: 2_000_000, timeout: 20000 },
  )
  const peaks: number[] = []
  for (let i = 0; i < stdout.length; i += 100) {
    let peak = 0
    for (let k = i; k < Math.min(stdout.length, i + 100); k += 2)
      peak = Math.max(peak, Math.abs(stdout.readInt16LE(k)))
    peaks.push(peak)
  }
  const max = Math.max(1, ...peaks)
  return peaks.map((n) => Math.round((100 * n) / max))
}

// Heuristic edge-density check across top/bottom caption zones vs middle band.
// Flags likely burned-in captions for human inspection without modifying footage.
export async function detectEmbeddedText(
  source: string,
  start: number,
  end: number,
  singleFrame = false,
) {
  const duration = Math.max(0.5, (end - start) / SECOND)
  const rate = Math.min(2, 4 / duration)
  const measure = async (band: string) => {
    const { stderr } = await run(
      'ffmpeg',
      [
        '-v',
        'info',
        '-nostdin',
        '-hide_banner',
        '-nostats',
        ...restrict,
        '-ss',
        String(start / SECOND),
        '-t',
        String(duration),
        '-i',
        source,
        '-vf',
        (singleFrame ? '' : `fps=${rate},`) +
          `scale=360:-2,${band},sobel,signalstats,metadata=print:key=lavfi.signalstats.YAVG`,
        ...(singleFrame ? ['-frames:v', '1', '-an'] : []),
        '-f',
        'null',
        '-',
      ],
      { timeout: 30000, maxBuffer: 2_000_000 },
    )
    const vals = Array.from(stderr.matchAll(/YAVG=([\d.]+)/g), (m) => Number(m[1])).filter(
      Number.isFinite,
    )
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
  }
  const [topEdge, midEdge, bottomEdge] = await Promise.all([
    measure('crop=iw:trunc(ih*0.22/2)*2:0:0'),
    measure('crop=iw:trunc(ih*0.34/2)*2:0:trunc(ih*0.30)'),
    measure('crop=iw:trunc(ih*0.26/2)*2:0:trunc(ih*0.68)'),
  ])
  const topHit = topEdge >= 3 && topEdge > midEdge * 1.45 + 2
  const bottomHit = bottomEdge >= 3 && bottomEdge > midEdge * 1.45 + 2
  const region: 'top' | 'bottom' | 'both' | null =
    topHit && bottomHit ? 'both' : bottomHit ? 'bottom' : topHit ? 'top' : null
  return {
    suspect: !!region,
    region,
    topEdge: Number(topEdge.toFixed(1)),
    midEdge: Number(midEdge.toFixed(1)),
    bottomEdge: Number(bottomEdge.toFixed(1)),
  }
}

// Lightweight local scan of scene cuts, frame-to-frame visual motion and audio energy peaks.
export async function scanMediaSignals(
  source: string,
  duration: number,
  range = { start: 0, end: duration },
): Promise<import('../moments.ts').MediaSignals> {
  const cuts: number[] = []
  const visual: { start: number; end: number; score: number }[] = []
  const audio: { start: number; end: number; peak: number }[] = []
  const hasAudio = (await probe(source)).audio
  let audioUs = 0
  // Bound each decoder process and its stdout, not the duration of the recording.
  for (let from = range.start; from < range.end; from += 120 * SECOND) {
    const until = Math.min(range.end, from + 120 * SECOND)
    // Include one preceding sample so the first transition in each block is retained.
    const seek = Math.max(range.start, from - 500000)
    const { stderr } = await run(
      'ffmpeg',
      [
        '-v',
        'info',
        '-nostdin',
        '-hide_banner',
        '-nostats',
        '-threads',
        '2',
        ...restrict,
        '-ss',
        String(seek / SECOND),
        '-t',
        String((until - seek) / SECOND),
        '-i',
        source,
        '-an',
        '-vf',
        'fps=2,scale=160:-2,scdet=threshold=10,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG',
        '-f',
        'null',
        '-',
      ],
      { timeout: 120000, maxBuffer: 8_000_000 },
    )
    for (const m of stderr.matchAll(/lavfi\.scd\.time:\s*([\d.]+)/g)) {
      const at = seek + Math.round(Number(m[1]) * SECOND)
      if (at > 0 && at >= from && at < until) cuts.push(at)
    }
    let at = seek
    for (const line of stderr.split('\n')) {
      const stamp = line.match(/pts_time:\s*([\d.]+)/)
      if (stamp) at = seek + Math.round(Number(stamp[1]) * SECOND)
      const score = Number(line.match(/YAVG=([\d.]+)/)?.[1])
      if (score >= 8 && at >= from && at < until)
        visual.push({ start: at, end: Math.min(until, at + 500000), score })
    }
    if (!hasAudio) continue
    const peaks = await waveform(source, from, until)
    audioUs += Math.min(until - from, peaks.length * 25000)
    for (let i = 0; i < peaks.length; i += 40) {
      const peak = Math.max(...peaks.slice(i, i + 40))
      const start = from + i * 25000
      if (peak >= 60 && start < until)
        audio.push({ start, end: Math.min(until, start + SECOND), peak })
    }
  }
  return { cuts, visual, audio, coverage: { videoUs: range.end - range.start, audioUs } }
}

// Detect source-clock audio silence spans over a bounded interval using FFmpeg silencedetect.
export async function detectSilences(
  source: string,
  start: number,
  end: number,
  options?: { noiseDb?: number; minSeconds?: number },
): Promise<import('../segments.ts').Segment[]> {
  const duration = Math.max(0.5, (end - start) / SECOND)
  const noiseDb = options?.noiseDb ?? -34
  const minSec = Math.max(0.2, options?.minSeconds ?? 0.45)
  const { stderr } = await run(
    'ffmpeg',
    [
      '-v',
      'info',
      '-nostdin',
      '-hide_banner',
      '-nostats',
      '-threads',
      '2',
      ...restrict,
      '-ss',
      String(start / SECOND),
      '-t',
      String(duration),
      '-i',
      source,
      '-vn',
      '-af',
      `silencedetect=noise=${noiseDb}dB:d=${minSec}`,
      '-f',
      'null',
      '-',
    ],
    { timeout: 60000, maxBuffer: 4_000_000 },
  )
  const spans: import('../segments.ts').Segment[] = []
  let open: number | null = null
  for (const line of stderr.split('\n')) {
    const mStart = line.match(/silence_start:\s*([\d.]+)/)
    if (mStart) {
      open = start + Math.round(Number(mStart[1]) * SECOND)
      continue
    }
    const mEnd = line.match(/silence_end:\s*([\d.]+)/)
    if (mEnd && open !== null) {
      const close = Math.min(end, start + Math.round(Number(mEnd[1]) * SECOND))
      if (close > open) spans.push({ start: open, end: close })
      open = null
    }
  }
  if (open !== null && end > open) spans.push({ start: open, end })
  return spans
}
