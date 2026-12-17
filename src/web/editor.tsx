import { SourceAudioPanel } from './source-audio.tsx'
import { validSourceAudio } from '../audio.ts'
import { SegmentsPanel } from './segments.tsx'
import { CalloutsPanel } from './callouts.tsx'
import { LayerPreview, LayersPanel, MotionLayerPreview } from './layers.tsx'
import { AudioClipsPanel } from './audio-clips.tsx'
import {
  captionFonts,
  captionScaleRange,
  captionThemes,
  type CaptionFont,
  type CaptionTheme,
} from '../callouts.ts'
import {
  audioSegments,
  sourceOnTrack,
  clipDuration,
  clipCues,
  clipSegments,
  inClip,
  joinEffectAt,
  outputToSource,
  renderSpans,
  sourceToOutput,
} from '../segments.ts'
import { Inserts, InsertPreview } from './cutaways.tsx'
import { Emphasis } from './emphasis.tsx'
import { CalloutPreview, CaptionPreview } from './subtitles.tsx'
import { StyleLibrary } from './looks.tsx'
import { GraphicPreview, titleTime } from './graphics.tsx'
import { captionColor, graphicPlan } from '../graphics.ts'
import { CopyEditor } from './delivery.tsx'
import { MusicPanel } from './music.tsx'
import { useHookAudio } from './sound.ts'
import { SpokenOpening } from './lead.tsx'
import { ZoomControls } from './zoom.tsx'
import { usePreview } from './preview.ts'
import { pictureFrame, SecondView } from './picture.tsx'
import { Opening } from './opening.tsx'
import { PanelPicker } from './split-photo.tsx'
import { hookSpans, hookFrame, hookDefault } from '../hooks.ts'
import { ShotReview } from './assistant.tsx'
import { direct } from '../direction.ts'
import { DirectionPanel } from './direction.tsx'
import { useMemo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Captions,
  Search,
  FileUp,
  Play,
  Pause,
  SkipBack,
  ChevronDown,
  Plus,
  Pencil,
  Check,
  Smartphone,
  Scan,
  SlidersHorizontal,
  Crop,
  AlignLeft,
  Volume2,
  VolumeX,
  Trash2,
  Clapperboard,
  Layers,
  Repeat,
  ScanText,
  X,
} from 'lucide-react'
import { overlayRoles, overlayStatus } from '../campaign.ts'
import { layouts, platforms, safeAreaWarnings, safeZone, usesSplitPhoto } from '../layout.ts'
import { cueGaps, cueSource, highlights, nudgeWordStart, type TimingSource } from '../captions.ts'
import { clock, SECOND } from '../time.ts'
import {
  layoutAt,
  panAt,
  panYAt,
  shotAt,
  splitRatioAt,
  splitXAt,
  type CamRect,
  type Edit,
  type Project,
} from '../model.ts'
import { Timeline, type Translate } from './timeline.tsx'

interface Props {
  p: Project
  idx: number
  choose: (i: number) => void
  t: Translate
  update: (p: Project) => void
  dirty: boolean
  importPlan: (file: File) => void
  makeLead: (first: number, last: number) => Promise<void>
  importTrack: (f: File, offset: number) => Promise<void>
}
export function Editor({
  p,
  idx,
  choose,
  t,
  update,
  importTrack,
  makeLead,
  dirty,
  importPlan,
}: Props) {
  const clip = p.clips[idx]
  const segs = useMemo(() => clipSegments(clip), [clip])
  const totalDuration = segs.at(-1)?.outEnd ?? 0
  const [at, setAt] = useState(segs[0].start)
  const [playing, play] = useState(false)
  const [original, source] = useState(false)
  const [muted, mute] = useState(false)
  const [query, search] = useState('')
  const [editing, edit] = useState(-1)
  const [failed, fail] = useState(false)
  const [importing, setFile] = useState<File>()
  const [offset, shift] = useState('0')
  const [loopRange, setLoopRange] = useState<{ start: number; end: number }>()
  const [embedded, setEmbedded] = useState<{
    busy?: boolean
    suspect?: boolean
    region?: 'top' | 'bottom' | 'both' | null
    error?: boolean
  }>({})
  const [proxy, setProxy] = useState<{ ready: boolean; active: boolean; busy: boolean }>({
    ready: false,
    active: false,
    busy: false,
  })
  useEffect(() => {
    let live = true
    setProxy({ ready: false, active: false, busy: false })
    fetch('/api/projects/' + p.id + '/proxy')
      .then((r) => (r.ok ? r.json() : { ready: false }))
      .then((d) => {
        if (live && d.ready) setProxy({ ready: true, active: false, busy: false })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [p.id])
  async function toggleProxy() {
    if (proxy.busy) return
    if (proxy.ready) {
      setProxy((old) => ({ ...old, active: !old.active }))
      return
    }
    setProxy((old) => ({ ...old, busy: true }))
    try {
      const res = await fetch('/api/projects/' + p.id + '/proxy', { method: 'POST' })
      if (!res.ok) throw Error('PROXY_FAILED')
      setProxy({ ready: true, active: true, busy: false })
    } catch {
      setProxy((old) => ({ ...old, busy: false }))
    }
  }
  const preview = usePreview(p, idx, dirty, t)
  const composed = !!preview.url
  const playOnLoad = useRef<'source' | 'preview' | null>(null)
  const videoSrc =
    preview.url ?? '/api/projects/' + p.id + (proxy.active ? '/proxy/video' : '/video')
  const vid = useRef<HTMLVideoElement>(null)
  const holdVid = useRef<HTMLVideoElement>(null)
  const { edit: playback, marks } = useMemo(() => direct(clip, p.cues), [clip, p.cues])
  const enableAudio = useHookAudio(vid, playback, p.cues, muted || original || composed)
  const stopAt = useRef<number | undefined>(undefined)
  const stopOut = useRef<number | undefined>(undefined)
  const segIdx = useRef(0)
  const file = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const audio = useMemo(() => audioSegments(clip), [clip])
  const outputTime = sourceToOutput(clip, at)
  const inEdit = !original && !loopRange && !!clip.sourceAudio?.length
  const audioAt = inEdit && outputTime !== undefined ? sourceOnTrack(audio, outputTime)!.source : at
  const activeIndex = p.cues.findIndex((c) => c.start <= audioAt && c.end > audioAt)
  const current = activeIndex < 0 ? p.cues.findIndex((c) => c.start > audioAt) : activeIndex
  const shot = shotAt(clip, at)
  const pan = Math.round(panAt(clip, at))
  const [audioConflict, warnAudio] = useState(false)
  function change(part: Partial<Edit>) {
    const next = { ...clip, ...part }
    if (next.sourceAudio && !validSourceAudio(next.sourceAudio, p.duration, clipDuration(next))) {
      warnAudio(true)
      return
    }
    warnAudio(false)
    update({ ...p, clips: p.clips.map((c, i) => (i === idx ? next : c)) })
  }
  function seek(us: number) {
    stopAt.current = undefined
    stopOut.current = undefined
    us = Math.max(0, Math.min(us, p.duration))
    const hit = segs.findIndex((s) => us >= s.start && us < s.end)
    if (hit >= 0) segIdx.current = hit
    if (preview.loading) preview.clear()
    const mediaTime = composed ? sourceToOutput(clip, us) : us
    if (mediaTime === undefined) preview.clear()
    else if (vid.current) vid.current.currentTime = mediaTime / SECOND
    setAt(us)
  }
  function seekOutput(outUs: number) {
    const mapped = outputToSource(clip, outUs)
    if (mapped) {
      segIdx.current = mapped.segment.index
      seek(mapped.source)
    }
  }
  function startVideo() {
    const video = vid.current!
    const seg = segs[segIdx.current] ?? segs[0]
    video.playbackRate = composed || original || loopRange ? 1 : (seg?.speed ?? 1)
    video.play().catch((error) => {
      if (error.name !== 'AbortError' && error.name !== 'NotAllowedError') fail(true)
    })
  }
  function startPreview() {
    if (composed) {
      startVideo()
      return
    }
    vid.current?.pause()
    void preview.prepare()
  }
  function replayOpening() {
    replayOutput(0, Math.min(totalDuration, 5 * SECOND))
  }
  function replayOutput(fromOut: number, untilOut: number) {
    const video = vid.current!
    source(false)
    setLoopRange(undefined)
    seekOutput(fromOut)
    stopOut.current = Math.min(totalDuration, untilOut)
    if (window.matchMedia('(max-width: 840px)').matches)
      video.closest('.monitor')?.scrollIntoView({ block: 'center' })
    if (preview.enabled) return startPreview()
    if (!muted) enableAudio()
    if (segs.length === 1)
      stopAt.current = segs[0].start + Math.round(stopOut.current * (segs[0].speed ?? 1))
    startVideo()
  }
  function playJoin(index: number) {
    const joinOut = segs[index]?.outEnd
    if (joinOut === undefined) return
    replayOutput(Math.max(0, joinOut - 900000), Math.min(totalDuration, joinOut + 1100000))
  }
  function replay(start: number, stop: number) {
    const from = Math.max(start, clip.start)
    const segment = segs.find((s) => s.start <= from && from < s.end)
    if (segment) {
      const speed = segment.speed ?? 1
      replayOutput(
        segment.outStart + Math.round((from - segment.start) / speed),
        segment.outStart + Math.round((Math.min(stop, segment.end) - segment.start) / speed),
      )
      return
    }
    // A transcript gap in discarded footage can only be auditioned on the source.
    seek(from)
    stopAt.current = stop
    source(true)
    if (composed) {
      preview.clear()
      playOnLoad.current = 'source'
    } else startVideo()
  }
  function listenInContext(start: number, end: number) {
    vid.current?.pause()
    setLoopRange(undefined)
    seek(start)
    stopAt.current = end
    source(true)
    if (composed) {
      preview.clear()
      playOnLoad.current = 'source'
    } else startVideo()
  }
  function changeOpening(patch: Partial<Edit>) {
    const elapsed = sourceToOutput(clip, at) ?? -1
    source(false)
    if (
      patch.hookStyle !== undefined ||
      patch.hookMotion !== undefined ||
      elapsed < 0 ||
      elapsed >= totalDuration ||
      elapsed >= (patch.hookDuration ?? clip.hookDuration ?? hookDefault)
    ) {
      vid.current?.pause()
      seek(segs[0].start)
    }
    if ('graphics' in patch) {
      const plan = graphicPlan({ ...clip, ...patch })
      if (plan) {
        const focus = patch.graphics?.focus
        const phrase =
          focus !== undefined && focus >= plan.phrases[0].words.length
            ? plan.phrases.at(-1)!
            : plan.phrases[0]
        vid.current?.pause()
        seekOutput(titleTime(phrase.from + Math.floor((phrase.to - phrase.from) * 0.75)))
      }
    }
    change(patch)
  }
  function reset() {
    playOnLoad.current = null
    vid.current?.pause()
    seek(segs[0].start)
    search('')
    edit(-1)
  }
  useEffect(() => {
    reset()
    warnAudio(false)
  }, [idx])
  function toggle() {
    const video = vid.current!
    stopAt.current = undefined
    stopOut.current = undefined
    if (preview.loading) {
      playOnLoad.current = null
      preview.clear()
      return
    }
    if (!video.paused) {
      video.pause()
      return
    }
    if (video.ended || !inClip(clip, at)) seek(segs[0].start)
    if (!original && !loopRange && preview.enabled) return startPreview()
    if (!muted && !original) enableAudio()
    startVideo()
  }
  useLayoutEffect(() => {
    if (composed) playOnLoad.current = 'preview'
    play(false)
    fail(false)
  }, [videoSrc, composed])
  useEffect(() => {
    if (!playing) return
    let frame = 0
    function tick() {
      const video = vid.current
      const now = Math.round((video?.currentTime ?? 0) * SECOND)
      if (composed) {
        // The media is already cut. Only project the playhead back onto the source UI.
        if (stopOut.current !== undefined && now >= stopOut.current) {
          video?.pause()
          seekOutput(stopOut.current)
          return
        }
        setAt(outputToSource(clip, now)!.source)
        frame = requestAnimationFrame(tick)
        return
      }
      if (loopRange) {
        if (now >= loopRange.end) {
          if (video) video.currentTime = loopRange.start / SECOND
          setAt(loopRange.start)
          frame = requestAnimationFrame(tick)
          return
        }
        setAt(now)
        frame = requestAnimationFrame(tick)
        return
      }
      if (!original && segs.length > 1) {
        const s = segs[segIdx.current] ?? segs[0]
        const speed = s.speed ?? 1
        if (video && video.playbackRate !== speed) video.playbackRate = speed
        const outNow = s.outStart + Math.round(Math.max(0, now - s.start) / speed)
        if (stopOut.current !== undefined && outNow >= stopOut.current) {
          video?.pause()
          seekOutput(stopOut.current)
          return
        }
        if (now >= s.end) {
          const next = segs[segIdx.current + 1]
          if (next && (stopOut.current === undefined || next.outStart < stopOut.current)) {
            segIdx.current = next.index
            if (video) {
              video.playbackRate = next.speed ?? 1
              video.currentTime = next.start / SECOND
            }
            setAt(next.start)
            frame = requestAnimationFrame(tick)
            return
          }
          video?.pause()
          seek(s.end)
          return
        }
        setAt(now)
        frame = requestAnimationFrame(tick)
        return
      }
      if (video) {
        const desiredRate = original ? 1 : (segs[0]?.speed ?? 1)
        if (video.playbackRate !== desiredRate) video.playbackRate = desiredRate
      }
      const limit = original
        ? (stopAt.current ?? p.duration)
        : Math.min(clip.end, stopAt.current ?? clip.end)
      if (now >= limit) {
        video?.pause()
        seek(limit)
        return
      }
      setAt(now)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, clip, original, segs, loopRange, composed])
  useEffect(() => {
    if (editing < 0 && !query && current >= 0) {
      const el = list.current?.querySelector<HTMLElement>('[data-active=true]')
      if (el && list.current)
        list.current.scrollTop = el.offsetTop - list.current.clientHeight * 0.33
    }
  }, [current, query, p.cues.length])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.target === document.body &&
        !e.metaKey &&
        !e.altKey &&
        !e.ctrlKey &&
        !document.querySelector('[role=dialog]')
      ) {
        if (e.code === 'KeyI' || e.code === 'KeyO') setEdge(e.code === 'KeyI', at)
      }
      if (
        e.code === 'Space' &&
        e.target === document.body &&
        !document.querySelector('[role=dialog]')
      ) {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const setEdge = (start: boolean, value: number) => {
    if (!Number.isFinite(value)) return
    if (start) {
      const next = Math.max(0, Math.min(clip.end - 500000, Math.round(value)))
      change({ start: next, holdAt: undefined })
      seek(next)
    } else {
      const next = Math.min(p.duration, Math.max(clip.start + 500000, Math.round(value)))
      change({ end: next, holdAt: undefined })
      seek(next - 1)
    }
  }
  const cue = p.cues[activeIndex]
  const outAt = outputTime ?? 0
  const outCues = useMemo(() => clipCues(clip, p.cues), [clip, p.cues])
  const zoom = clip.zoom ?? 100
  const [preset, setPreset] = useState(() => localStorage.getItem('caption-look'))
  const layout = layoutAt(clip, at)
  const band = clip.captionBand && !usesSplitPhoto(clip)
  const shortLayout = (m: (typeof layouts)[number]) =>
    m === 'split'
      ? t('Dividida', 'Split')
      : m === 'fit'
        ? t('Ancho', 'Fit')
        : m === 'split-photo'
          ? t('Dividida + imagen', 'Split + image')
          : t('Vertical', 'Fill')
  const currentSplitX = splitXAt(clip, at)
  const currentSplitRatio = splitRatioAt(clip, at)
  const panY = Math.round(panYAt(clip, at))
  const spans = useMemo(() => renderSpans(playback), [playback])
  const holdOut = clip.holdAt === undefined ? undefined : sourceToOutput(clip, clip.holdAt)
  const freezeAt = holdOut === undefined ? undefined : outputToSource(clip, holdOut - 1000)?.source
  const holding = !original && holdOut !== undefined && outAt >= holdOut
  const picture = pictureFrame(p, playback, spans, holding ? freezeAt! : at)
  const view = original || composed ? 'fill' : picture.layout
  const videoStyle = original || composed ? undefined : picture.style
  const safe = clip.safePlatform ? safeZone(clip.safePlatform) : undefined
  const safeWarnings = safeAreaWarnings(clip)
  const title = t('Transcripción', 'Transcript')
  const range = t('Corte', 'Trim')
  const frame = t('Encuadre', 'Framing')
  const insert = playback.inserts?.find((i) => at >= i.at && at < i.at + i.duration)
  const inside = inClip(clip, at)
  const joinFx = !original && !composed && inside ? joinEffectAt(clip, outAt) : undefined
  const overlay = overlayStatus(clip)
  const opening = hookSpans(clip).find((s) => s.start <= outAt && s.end > outAt)
  const matches = p.cues
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.text.toLowerCase().includes(query.toLowerCase()))
  const gaps = useMemo(() => cueGaps(p.cues, clip.start, clip.end), [p.cues, clip.start, clip.end])
  const sourceLabels: Record<TimingSource, string> = {
    vtt: 'VTT',
    aligned: t('Alineado', 'Aligned'),
    estimated: t('Estimado', 'Estimated'),
    manual: 'Manual',
  }
  async function checkEmbeddedText() {
    setEmbedded({ busy: true })
    try {
      const res = await fetch('/api/projects/' + p.id + '/embedded-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start: clip.start, end: clip.end }),
      })
      if (!res.ok) throw Error('FAILED')
      setEmbedded(await res.json())
    } catch {
      setEmbedded({ error: true })
    }
  }
  return (
    <>
      <main className="studio">
        <aside className="transcript">
          <div className="paneTitle">
            <AlignLeft />
            <h2>{title}</h2>
            <small>{p.cues.length}</small>
            <button
              title={t('Importar subtítulos', 'Import subtitles')}
              onClick={() => file.current?.click()}
            >
              <FileUp />
            </button>
            <input
              type="file"
              hidden
              ref={file}
              accept=".vtt,.srt"
              onChange={(e) => {
                setFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </div>
          {importing && (
            <div className="importer">
              <div className="row">
                <b>{importing.name}</b>
                <button onClick={() => setFile(undefined)}>
                  <X />
                </button>
              </div>
              <label>
                {t('Desplazamiento en segundos', 'Offset in seconds')}
                <input type="number" value={offset} onChange={(e) => shift(e.target.value)} />
              </label>
              <button
                className="new"
                onClick={async () => {
                  await importTrack(importing, Math.round(+offset * SECOND))
                  setFile(undefined)
                  search('')
                  edit(-1)
                }}
              >
                {p.cues.length
                  ? t('Sustituir transcripción', 'Replace transcript')
                  : t('Importar', 'Import')}
              </button>
            </div>
          )}
          {!p.cues.length ? (
            <button className="new" onClick={() => file.current?.click()}>
              <FileUp />
              {t('Importar SRT o VTT', 'Import SRT or VTT')}
            </button>
          ) : (
            <>
              <label className="search">
                <Search />
                <input
                  value={query}
                  placeholder={t('Buscar en el texto', 'Search transcript')}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              {!!gaps.length && (
                <div
                  className="gap-list"
                  role="region"
                  aria-label={t('Huecos sin subtítulo', 'Uncaptioned gaps')}
                >
                  <small>
                    {t(
                      'Huecos sin subtítulo (comprobar audio; no asume diálogo faltante):',
                      'Uncaptioned gaps (check audio; does not assume missing speech):',
                    )}
                  </small>
                  <div>
                    {gaps.map((g) => (
                      <button
                        key={g.start}
                        className="gap-chip"
                        onClick={() => {
                          setLoopRange(undefined)
                          replay(g.start, g.end)
                        }}
                      >
                        {clock(g.start, true)}–{clock(g.end, true)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="phrases" ref={list}>
                {!matches.length && <p>{t('Sin resultados', 'No results')}</p>}
                {matches.map(({ c, i }) => {
                  const audioSpan = audio.find((s) => c.end > s.start && c.start < s.end)
                  const prov = cueSource(c)
                  const isLooping = loopRange?.start === c.start && loopRange?.end === c.end
                  const words = editing === i ? c.text.trim().split(/\s+/) : []
                  const wordTimes = editing === i ? highlights(c, 1) : []
                  return (
                    <div
                      className={'cue ' + (audioSpan ? 'included' : '')}
                      key={i}
                      data-active={i === current}
                    >
                      <div className="cue-meta">
                        <button className="stamp" onClick={() => seek(c.start)}>
                          {clock(c.start)}
                        </button>
                        <small className={'provenance ' + prov}>{sourceLabels[prov]}</small>
                      </div>
                      {editing === i ? (
                        <div className="cue-editor">
                          <textarea
                            autoFocus
                            rows={3}
                            value={c.text}
                            onChange={(e) =>
                              update({
                                ...p,
                                cues: p.cues.map((q, n) =>
                                  n === i
                                    ? {
                                        ...q,
                                        text: e.target.value,
                                        wordStarts: undefined,
                                        timingSource: 'estimated',
                                      }
                                    : q,
                                ),
                              })
                            }
                          />
                          <div className="row cue-tools">
                            <button
                              className={'loop-btn' + (isLooping ? ' chosen' : '')}
                              aria-pressed={isLooping}
                              onClick={() => {
                                if (isLooping) {
                                  setLoopRange(undefined)
                                  vid.current?.pause()
                                } else {
                                  setLoopRange({ start: c.start, end: c.end })
                                  seek(c.start)
                                  if (composed) {
                                    preview.clear()
                                    playOnLoad.current = 'source'
                                  } else startVideo()
                                }
                              }}
                            >
                              <Repeat />
                              {isLooping ? t('Detener bucle', 'Stop loop') : t('Bucle', 'Loop')}
                            </button>
                          </div>
                          {words.length > 1 && (
                            <div className="word-nudge">
                              {words.map((w, wi) => (
                                <div key={wi} className="word-chip">
                                  <span>{w}</span>
                                  <small>
                                    +{((wordTimes[wi].start - c.start) / SECOND).toFixed(2)}s
                                  </small>
                                  {wi > 0 && (
                                    <>
                                      <button
                                        aria-label={t('Adelantar', 'Earlier') + ' ' + w}
                                        onClick={() => {
                                          const next = nudgeWordStart(c, wi, -50000)
                                          if (next)
                                            update({
                                              ...p,
                                              cues: p.cues.map((q, n) => (n === i ? next : q)),
                                            })
                                        }}
                                      >
                                        −
                                      </button>
                                      <button
                                        aria-label={t('Retrasar', 'Later') + ' ' + w}
                                        onClick={() => {
                                          const next = nudgeWordStart(c, wi, 50000)
                                          if (next)
                                            update({
                                              ...p,
                                              cues: p.cues.map((q, n) => (n === i ? next : q)),
                                            })
                                        }}
                                      >
                                        +
                                      </button>
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <button
                          className="phrase"
                          onClick={() => {
                            setLoopRange(undefined)
                            vid.current?.pause()
                            if (!original && audioSpan && clip.sourceAudio?.length) {
                              seekOutput(
                                audioSpan.outStart +
                                  Math.round(
                                    Math.max(0, c.start - audioSpan.start) / (audioSpan.speed ?? 1),
                                  ),
                              )
                            } else
                              seek(
                                c.start < clip.start && c.end > clip.start ? clip.start : c.start,
                              )
                          }}
                        >
                          {c.text}
                        </button>
                      )}
                      <button
                        className="edit"
                        title={editing === i ? t('Listo', 'Done') : t('Corregir', 'Edit')}
                        onClick={() => {
                          if (editing === i) setLoopRange(undefined)
                          edit(editing === i ? -1 : i)
                        }}
                      >
                        {editing === i ? <Check /> : <Pencil />}
                      </button>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </aside>
        <section className="monitor">
          <div className="clipbar">
            <Clapperboard />
            <div className="picker">
              <select aria-label="Clip" value={idx} onChange={(e) => choose(+e.target.value)}>
                {p.clips.map((c, i) => (
                  <option key={i} value={i}>
                    {String(i + 1).padStart(2, '0')} · {c.title}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </div>
            {!original && (
              <button
                className="preview-mode"
                disabled={!!clip.sourceAudio?.length}
                aria-pressed={preview.enabled}
                title={t(
                  'Vista final con el render de exportación o edición rápida',
                  'Final preview with the export renderer or quick editing',
                )}
                onClick={() => {
                  vid.current?.pause()
                  playOnLoad.current = null
                  preview.clear()
                  preview.choose(!preview.enabled)
                }}
              >
                {preview.enabled ? 'Final' : t('Rápida', 'Quick')}
              </button>
            )}
            <button
              className={'proxy-toggle' + (proxy.active ? ' chosen' : '')}
              aria-pressed={proxy.active}
              disabled={proxy.busy || preview.loading || composed}
              title={t(
                'Proxy 480p solo para editar rápido en portátil (la exportación usa el original)',
                '480p edit proxy for smooth laptop playback (export always uses the original)',
              )}
              onClick={() => void toggleProxy()}
            >
              {proxy.busy ? t('Proxy…', 'Proxy…') : proxy.active ? 'Proxy 480p' : 'Proxy'}
            </button>
            <button
              title={t('Nuevo clip desde aquí', 'New clip from playhead')}
              onClick={() => {
                const start = Math.min(at, p.duration - 500000)
                update({
                  ...p,
                  clips: [
                    ...p.clips,
                    {
                      ...clip,
                      start,
                      end: Math.min(start + 30e6, p.duration),
                      post: undefined,
                      title: 'Clip ' + (p.clips.length + 1),
                      hook: '',
                      direction: undefined,
                      keywords: undefined,
                      inserts: undefined,
                      layers: undefined,
                      audioClips: undefined,
                      sourceAudio: undefined,
                      segments: undefined,
                      overlay: undefined,
                      overlayDeclaration: undefined,
                      brandOverlay: undefined,
                      shots: [],
                      zoomBeats: [],
                      holdAt: undefined,
                    },
                  ],
                })
                choose(p.clips.length)
              }}
            >
              <Plus />
            </button>
          </div>
          <div className="stage">
            <div
              className={
                'preview ' + (original ? 'original' : composed ? 'composed' : band ? 'band' : '')
              }
              style={original ? { aspectRatio: p.width + '/' + p.height } : undefined}
            >
              <div
                className={'picture ' + view + '-view'}
                style={
                  joinFx && (joinFx.scale !== 1 || joinFx.shiftPct !== 0)
                    ? { transform: `translateX(${joinFx.shiftPct}%) scale(${joinFx.scale})` }
                    : undefined
                }
                onClick={toggle}
              >
                <video
                  ref={vid}
                  className="source-video"
                  src={videoSrc}
                  playsInline
                  muted={muted}
                  onError={() => {
                    if (composed) preview.clear()
                    fail(true)
                  }}
                  onLoadedMetadata={(event) => {
                    event.currentTarget.currentTime = (composed ? outAt : at) / SECOND
                    if (playOnLoad.current === (composed ? 'preview' : 'source')) {
                      playOnLoad.current = null
                      startVideo()
                    }
                  }}
                  onPlay={() => play(true)}
                  onPause={() => play(false)}
                  onEnded={() => {
                    if (composed) setAt(segs.at(-1)!.end)
                  }}
                  style={videoStyle}
                />
                {!composed && freezeAt !== undefined && (
                  <video
                    ref={holdVid}
                    className="hold"
                    muted
                    playsInline
                    preload="auto"
                    src={videoSrc + '#t=' + freezeAt / SECOND}
                    style={{
                      ...videoStyle,
                      visibility: holding ? 'visible' : 'hidden',
                    }}
                  />
                )}
                {view !== 'fill' && (
                  <SecondView
                    video={holding ? holdVid : vid}
                    layout={view}
                    splitX={picture.splitX}
                    splitRatio={picture.splitRatio}
                    panY={picture.panY}
                    camRect={clip.camRect}
                    topTransform={picture.style.transform}
                    band={band}
                    panelImage={clip.panelImage}
                  />
                )}
                {!original && !composed && inside && insert && (
                  <InsertPreview
                    key={insert.at}
                    item={insert}
                    at={at}
                    playing={playing}
                    captionBand={clip.captionBand}
                  />
                )}
                {joinFx && joinFx.flash > 0.01 && (
                  <div
                    className="join-flash"
                    aria-hidden="true"
                    style={{ opacity: joinFx.flash }}
                  />
                )}
              </div>
              {failed && (
                <p>
                  {t(
                    'El navegador no pudo reproducir el video. Prueba con MP4 H.264.',
                    'Playback failed. Try an H.264 MP4.',
                  )}
                </p>
              )}
              {!original && !composed && inside && (
                <>
                  {clip.overlay && (
                    <img
                      alt=""
                      src={'/api/overlays/' + clip.overlay}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        pointerEvents: 'none',
                        zIndex: 4,
                      }}
                    />
                  )}
                  {clip.brandOverlay && (
                    <img
                      alt=""
                      src={'/api/overlays/' + clip.brandOverlay}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        pointerEvents: 'none',
                        zIndex: 5,
                      }}
                    />
                  )}
                  {safe && !playing && (
                    <div className="safe-guide" aria-hidden="true">
                      <span className="safe-top" style={{ height: safe.top + '%' }} />
                      <span
                        className="safe-right"
                        style={{
                          width: safe.right + '%',
                          top: safe.top + '%',
                          bottom: safe.bottom + '%',
                        }}
                      />
                      <span className="safe-bottom" style={{ height: safe.bottom + '%' }} />
                    </div>
                  )}
                  {!clip.graphics && opening && (
                    <b className={'hook ' + opening.look} style={hookFrame(clip, opening, outAt)}>
                      <span>{opening.text}</span>
                    </b>
                  )}
                  {clip.progressBar && (
                    <div className="retention-bar" aria-hidden="true">
                      <span
                        style={{
                          width:
                            Math.min(100, Math.max(0, (outAt / Math.max(1, totalDuration)) * 100)) +
                            '%',
                          background: captionColor(clip),
                        }}
                      />
                    </div>
                  )}
                  <MotionLayerPreview clip={clip} outAt={outAt} playing={playing} pass="under" />
                  <LayerPreview clip={clip} outAt={outAt} pass="under" />
                  <CalloutPreview clip={clip} outAt={outAt} />
                  <CaptionPreview clip={playback} cues={outCues} outAt={outAt} />
                  <LayerPreview clip={clip} outAt={outAt} pass="over" />
                  <MotionLayerPreview clip={clip} outAt={outAt} playing={playing} pass="over" />
                  {clip.graphics && <GraphicPreview clip={clip} elapsed={outAt} />}
                </>
              )}
            </div>
            {(preview.loading || preview.error) && (
              <div className="preview-status" role="status">
                {preview.loading
                  ? t('Preparando vista final…', 'Preparing final preview…')
                  : preview.error}
                <button
                  title={t('Cancelar', 'Cancel')}
                  onClick={() => {
                    playOnLoad.current = null
                    preview.clear()
                  }}
                >
                  <X />
                </button>
              </div>
            )}
            <button
              className="mode"
              title={t('Alternar original y recorte', 'Switch source and crop')}
              onClick={() => {
                vid.current?.pause()
                playOnLoad.current = null
                preview.clear()
                source(!original)
              }}
            >
              {original ? <Scan /> : <Smartphone />}
              {original ? t('Original', 'Source') : '9:16'}
            </button>
          </div>
          <div className="transport">
            <button title={t('Volver al inicio', 'Go to start')} onClick={reset}>
              <SkipBack />
            </button>
            <button
              className="play"
              title={
                preview.loading
                  ? t('Cancelar', 'Cancel')
                  : playing
                    ? t('Pausa', 'Pause')
                    : t('Reproducir', 'Play')
              }
              onClick={toggle}
            >
              {preview.loading ? <X /> : playing ? <Pause /> : <Play />}
            </button>
            <time>
              {clock(inside ? outAt : 0, true)} <em>/ {clock(totalDuration, true)}</em>
            </time>
            <button title={t('Audio', 'Sound')} onClick={() => mute(!muted)}>
              {muted ? <VolumeX /> : <Volume2 />}
            </button>
          </div>
        </section>
        <aside className="inspector">
          <div className="paneTitle">
            <SlidersHorizontal />
            <h2>{t('Ajustes del clip', 'Clip settings')}</h2>
            <small>v{p.version}</small>
          </div>
          <DirectionPanel
            key={'direction-' + idx}
            {...{ clip, at: outAt, marks, t, change, dirty, importPlan }}
            play={replayOutput}
            briefUrl={'/api/projects/' + p.id + '/brief?index=' + idx}
          />
          <section>
            <label>
              {t('Nombre', 'Name')}
              <input
                value={clip.title}
                maxLength={120}
                onChange={(e) => change({ title: e.target.value })}
              />
            </label>
            <div className="row">
              <b>{range}</b>
              <small>{(totalDuration / SECOND).toFixed(2)} s</small>
            </div>
            {!clip.segments?.length && (
              <div className="bounds">
                {[true, false].map((start) => {
                  const edge = start ? clip.start : clip.end
                  return (
                    <div key={String(start)}>
                      <button
                        onClick={() => setEdge(start, at)}
                        title={t('Fijar en el cabezal', 'Set to playhead')}
                      >
                        {start ? t('Inicio', 'In') : t('Fin', 'Out')}{' '}
                        <span>{start ? '[I]' : '[O]'}</span>
                      </button>
                      <input
                        aria-label={
                          start
                            ? t('Inicio en segundos', 'Start seconds')
                            : t('Fin en segundos', 'End seconds')
                        }
                        type="number"
                        step=".04"
                        key={edge}
                        defaultValue={+(edge / SECOND).toFixed(3)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                        }}
                        onBlur={(e) => {
                          if (
                            Number.isFinite(e.target.valueAsNumber) &&
                            e.target.valueAsNumber !== edge / SECOND
                          )
                            setEdge(start, e.target.valueAsNumber * SECOND)
                          e.target.value = String(edge / SECOND)
                        }}
                      />
                    </div>
                  )
                })}
              </div>
            )}
            <SegmentsPanel
              projectId={p.id}
              version={p.version}
              index={idx}
              dirty={dirty}
              clip={clip}
              duration={p.duration}
              at={at}
              t={t}
              change={change}
              seek={(us) => {
                vid.current?.pause()
                seek(us)
              }}
              playJoin={playJoin}
            />
            {audioConflict && (
              <small role="alert">
                {t(
                  'Recorte cancelado. Acorta o resincroniza el audio de origen que quedaría fuera del montaje.',
                  'Trim cancelled. Shorten or relink source dialogue that would extend past the edit.',
                )}
              </small>
            )}
          </section>
          <SourceAudioPanel
            key={idx}
            {...{ p, clip, t, at, outAt }}
            original={listenInContext}
            replay={replayOutput}
            change={(patch) => {
              vid.current?.pause()
              source(false)
              setLoopRange(undefined)
              change(patch)
            }}
          />
          <section>
            <div className="row">
              <Crop />
              <h3>{frame}</h3>
              <small>{pan}%</small>
            </div>
            <div
              className="choices layout-choices"
              role="group"
              aria-label={t('Modo de encuadre', 'Framing layout')}
            >
              {layouts.map((mode) => (
                <button
                  key={mode}
                  aria-pressed={layout === mode}
                  className={layout === mode ? 'chosen' : ''}
                  onClick={() =>
                    change(
                      shot
                        ? {
                            shots: clip.shots!.map((s) =>
                              s === shot
                                ? {
                                    ...s,
                                    layout: mode,
                                    ...(mode === 'split' && s.splitX === undefined
                                      ? { splitX: currentSplitX }
                                      : {}),
                                  }
                                : s,
                            ),
                            ...(mode === 'split-photo' && clip.position < 50
                              ? { position: 59 }
                              : {}),
                          }
                        : {
                            layout: mode === 'fill' ? undefined : mode,
                            ...(mode === 'split' && clip.splitX === undefined
                              ? { splitX: 75 }
                              : {}),
                            ...(mode === 'split-photo' && clip.position < 50
                              ? { position: 59 }
                              : {}),
                          },
                    )
                  }
                >
                  {mode === 'fill'
                    ? t('Vertical', 'Vertical')
                    : mode === 'fit'
                      ? t('Ancho + blur', 'Fit + blur')
                      : mode === 'split'
                        ? t('Dividida', 'Split')
                        : t('Dividida + imagen', 'Split + image')}
                </button>
              ))}
            </div>
            {layout === 'split-photo' && (
              <PanelPicker panelImage={clip.panelImage} t={t} change={change} />
            )}
            <ShotReview
              key={[p.id, p.version, idx, clip.start, clip.end].join('-')}
              p={p}
              clip={clip}
              t={t}
              change={change}
              seek={(us) => {
                vid.current?.pause()
                seek(us)
              }}
            />
            <input
              type="range"
              aria-label={frame}
              value={pan}
              onChange={(e) => {
                const x = +e.target.value
                change(
                  shot ? { shots: clip.shots!.map((s) => (s === shot ? { ...s, x } : s)) } : { x },
                )
              }}
            />
            {layout !== 'fit' && (
              <label>
                {t('Encuadre vertical (Y)', 'Vertical pan (Y)')} · {panY}%
                <input
                  type="range"
                  aria-label={t('Encuadre vertical (Y)', 'Vertical pan (Y)')}
                  value={panY}
                  onChange={(e) => {
                    const y = +e.target.value
                    change(
                      shot
                        ? { shots: clip.shots!.map((s) => (s === shot ? { ...s, y } : s)) }
                        : { y: y === 50 ? undefined : y },
                    )
                  }}
                />
              </label>
            )}
            {layout === 'split' && (
              <>
                <label>
                  {t('Plano inferior', 'Bottom pane')} · {currentSplitX}%
                  <input
                    type="range"
                    aria-label={t('Plano inferior', 'Bottom pane')}
                    value={currentSplitX}
                    onChange={(e) => {
                      const splitX = +e.target.value
                      change(
                        shot
                          ? { shots: clip.shots!.map((s) => (s === shot ? { ...s, splitX } : s)) }
                          : { splitX },
                      )
                    }}
                  />
                </label>
                <label>
                  {t('Proporción superior', 'Top height ratio')} · {currentSplitRatio}%
                  <input
                    type="range"
                    min={20}
                    max={70}
                    aria-label={t('Proporción superior', 'Top height ratio')}
                    value={currentSplitRatio}
                    onChange={(e) => {
                      const splitRatio = +e.target.value
                      change(
                        shot
                          ? {
                              shots: clip.shots!.map((s) =>
                                s === shot ? { ...s, splitRatio } : s,
                              ),
                            }
                          : { splitRatio: splitRatio === 50 ? undefined : splitRatio },
                      )
                    }}
                  />
                </label>
                <div className="caption-theme-row">
                  <small>{t('Recorte facecam (Gaming)', 'Facecam crop (Gaming)')}</small>
                  <div
                    className="choices theme-choices"
                    role="group"
                    aria-label={t('Recorte facecam (Gaming)', 'Facecam crop (Gaming)')}
                  >
                    {(
                      [
                        { id: 'off', label: t('Libre', 'Full'), rect: undefined, ratio: 50 },
                        {
                          id: 'tl',
                          label: t('Arr. izq', 'Top-L'),
                          rect: { x: 0.01, y: 0.02, w: 0.28, h: 0.36 } as CamRect,
                          ratio: 32,
                        },
                        {
                          id: 'tr',
                          label: t('Arr. der', 'Top-R'),
                          rect: { x: 0.71, y: 0.02, w: 0.28, h: 0.36 } as CamRect,
                          ratio: 32,
                        },
                        {
                          id: 'bl',
                          label: t('Abj. izq', 'Bot-L'),
                          rect: { x: 0.01, y: 0.62, w: 0.28, h: 0.36 } as CamRect,
                          ratio: 32,
                        },
                        {
                          id: 'br',
                          label: t('Abj. der', 'Bot-R'),
                          rect: { x: 0.71, y: 0.62, w: 0.28, h: 0.36 } as CamRect,
                          ratio: 32,
                        },
                      ] as const
                    ).map((preset) => {
                      const active = preset.rect
                        ? clip.camRect?.x === preset.rect.x && clip.camRect?.y === preset.rect.y
                        : !clip.camRect
                      return (
                        <button
                          key={preset.id}
                          className={active ? 'chosen' : ''}
                          aria-pressed={active}
                          onClick={() =>
                            change({
                              camRect: preset.rect,
                              splitRatio: preset.rect
                                ? (clip.splitRatio ?? preset.ratio)
                                : undefined,
                              ...(preset.rect && clip.splitX === undefined ? { splitX: 50 } : {}),
                            })
                          }
                        >
                          {preset.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </>
            )}
            <div className="safe-block">
              <small>{t('Márgenes de plataforma', 'Platform safe area')}</small>
              <div
                className="choices safe-choices"
                role="group"
                aria-label={t('Márgenes de plataforma', 'Platform safe area')}
              >
                {([undefined, ...platforms] as const).map((plat) => (
                  <button
                    key={plat ?? 'off'}
                    aria-pressed={clip.safePlatform === plat}
                    className={clip.safePlatform === plat ? 'chosen' : ''}
                    onClick={() => change({ safePlatform: plat })}
                  >
                    {plat === undefined
                      ? t('Sin guía', 'Off')
                      : plat === 'tiktok'
                        ? 'TikTok'
                        : plat === 'reels'
                          ? 'Reels'
                          : 'Shorts'}
                  </button>
                ))}
              </div>
              {!!safeWarnings.length && (
                <strong className="safe-warn" role="status">
                  {safeWarnings
                    .map((w) =>
                      w === 'SAFE_BOTTOM_CAPTIONS'
                        ? t('Subtítulos en zona de botones', 'Captions inside bottom UI zone')
                        : w === 'SAFE_TOP_TITLE'
                          ? t('Título en zona superior', 'Title inside top UI zone')
                          : w === 'SAFE_CALLOUT_RIGHT'
                            ? t(
                                'Tarjeta muy ancha para zona derecha',
                                'Callout too wide for right UI zone',
                              )
                            : t(
                                'Tarjeta solapa el título inicial',
                                'Callout overlaps opening title',
                              ),
                    )
                    .join(' · ')}
                </strong>
              )}
            </div>
            <label>
              Zoom · {zoom}%
              <input
                type="range"
                min="100"
                max="130"
                value={zoom}
                onChange={(e) => change({ zoom: +e.target.value })}
              />
            </label>
            <ZoomControls
              clip={clip}
              cues={p.cues}
              at={at}
              change={change}
              seek={(time) => {
                vid.current?.pause()
                source(false)
                seek(time)
              }}
              t={t}
            />
            <div className="row shot">
              <button
                disabled={!inside || clip.start === at || clip.shots?.some((s) => s.at === at)}
                onClick={() =>
                  change({
                    shots: [...(clip.shots ?? []), { at, x: pan }].sort((a, b) => a.at - b.at),
                  })
                }
              >
                <Plus />
                {t('Nuevo plano', 'New shot')}
              </button>
              {shot && (
                <button
                  title={t('Quitar plano actual', 'Remove current shot')}
                  onClick={() => change({ shots: clip.shots?.filter((s) => s !== shot) })}
                >
                  <Trash2 />
                </button>
              )}
              <small>
                {(clip.shots?.filter((s) => !s.smooth).length ?? 0) + 1} {t('planos', 'shots')}
              </small>
            </div>
            {!!clip.shots?.filter((s) => !s.smooth).length && (
              <div className="shot-pills">
                <button className={!shot ? 'chosen' : ''} onClick={() => seek(segs[0].start)}>
                  {clock(0, true)} · {shortLayout(clip.layout ?? 'fill')}
                </button>
                {clip.shots
                  .filter((s) => !s.smooth)
                  .map((s) => {
                    const m = s.layout ?? layoutAt(clip, s.at)
                    const out = sourceToOutput(clip, s.at)
                    return (
                      <button
                        key={s.at}
                        className={shot === s ? 'chosen' : ''}
                        onClick={() => seek(s.at)}
                      >
                        {clock(out ?? s.at - clip.start, true)} · {shortLayout(m)}
                      </button>
                    )
                  })}
              </div>
            )}
          </section>
          <StyleLibrary
            cues={p.cues}
            clips={p.clips}
            idx={idx}
            t={t}
            apply={(clips) => {
              vid.current?.pause()
              source(false)
              const plan = graphicPlan(clips[idx])
              seekOutput(plan ? titleTime(Math.floor(plan.phrases[0].to * 0.75)) : 0)
              update({ ...p, clips })
            }}
          />
          <section>
            <div className="row">
              <Captions />
              <h3>{t('Subtítulos', 'Captions')}</h3>
            </div>
            <div className="choices" role="group" aria-label={t('Composición', 'Layout')}>
              <button
                aria-pressed={!clip.captionBand}
                className={!clip.captionBand ? 'chosen' : ''}
                onClick={() => change({ captionBand: false })}
              >
                {t('Pantalla completa', 'Full frame')}
              </button>
              <button
                aria-pressed={!!clip.captionBand}
                className={clip.captionBand ? 'chosen' : ''}
                onClick={() => change({ captionBand: true, position: 16 })}
              >
                {t('Franja inferior', 'Caption band')}
              </button>
            </div>
            <div className="choices looks">
              {(['gold', 'white', 'karaoke', 'off'] as const).map((s) => (
                <button
                  key={s}
                  className={clip.style === s ? 'chosen' : ''}
                  onClick={() => change({ style: s })}
                >
                  {s === 'karaoke' ? <i className="gold" /> : s !== 'off' && <i className={s} />}{' '}
                  {s === 'karaoke'
                    ? 'Karaoke'
                    : s === 'gold'
                      ? t('Oro', 'Gold')
                      : s === 'white'
                        ? t('Blanco', 'White')
                        : t('Sin', 'Off')}
                </button>
              ))}
            </div>
            {clip.style !== 'off' && (
              <>
                <div className="caption-theme-row">
                  <small>{t('Estilo visual', 'Caption theme')}</small>
                  <div
                    className="choices theme-choices"
                    role="group"
                    aria-label={t('Estilo visual', 'Caption theme')}
                  >
                    {captionThemes.map((th: CaptionTheme) => (
                      <button
                        key={th}
                        className={(clip.captionTheme ?? 'classic') === th ? 'chosen' : ''}
                        aria-pressed={(clip.captionTheme ?? 'classic') === th}
                        onClick={() => change({ captionTheme: th === 'classic' ? undefined : th })}
                      >
                        {th === 'classic'
                          ? t('Clásico', 'Classic')
                          : th === 'pill'
                            ? t('Píldora', 'Pill')
                            : th === 'highlight'
                              ? t('Resaltado', 'Highlight')
                              : th === 'punch'
                                ? t('Impacto', 'Punch')
                                : 'Editorial'}
                      </button>
                    ))}
                  </div>
                </div>
                <label>
                  {t('Tamaño del subtítulo', 'Caption size')} · {clip.captionScale ?? 100}%
                  <input
                    type="range"
                    min={captionScaleRange[0]}
                    max={captionScaleRange[1]}
                    value={clip.captionScale ?? 100}
                    onChange={(e) => {
                      const scale = e.currentTarget.valueAsNumber
                      change({ captionScale: scale === 100 ? undefined : scale })
                    }}
                  />
                </label>
                <div className="caption-theme-row">
                  <small>{t('Tipografía', 'Font')}</small>
                  <div
                    className="choices theme-choices"
                    role="group"
                    aria-label={t('Tipografía', 'Font')}
                  >
                    {captionFonts.map((f: CaptionFont) => (
                      <button
                        key={f}
                        className={(clip.captionFont ?? 'auto') === f ? 'chosen' : ''}
                        aria-pressed={(clip.captionFont ?? 'auto') === f}
                        onClick={() => change({ captionFont: f === 'auto' ? undefined : f })}
                      >
                        {f === 'auto'
                          ? 'Auto'
                          : f === 'modern'
                            ? t('Moderna', 'Modern')
                            : f === 'bold'
                              ? t('Condensada', 'Condensed')
                              : f === 'serif'
                                ? 'Serif'
                                : 'Mono'}
                      </button>
                    ))}
                  </div>
                </div>
                {clip.style === 'karaoke' && (
                  <div className="caption-theme-row">
                    <small>{t('Color de palabras clave', 'Keyword color')}</small>
                    <div
                      className="swatches kw-swatches"
                      role="group"
                      aria-label={t('Color de palabras clave', 'Keyword color')}
                    >
                      <button
                        className={'kw-auto' + (!clip.keywordColor ? ' chosen' : '')}
                        aria-pressed={!clip.keywordColor}
                        onClick={() => change({ keywordColor: undefined })}
                      >
                        Auto
                      </button>
                      {['#ff4d4d', '#4ade80', '#38bdf8', '#c084fc'].map((color) => (
                        <button
                          key={color}
                          style={{ backgroundColor: color }}
                          aria-label={color}
                          aria-pressed={clip.keywordColor === color}
                          onClick={() => change({ keywordColor: color })}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label={t('Color clave personalizado', 'Custom keyword color')}
                        value={clip.keywordColor ?? '#ff4d4d'}
                        onChange={(e) => change({ keywordColor: e.target.value })}
                      />
                    </div>
                  </div>
                )}
              </>
            )}
            <label className="progress-toggle">
              <input
                type="checkbox"
                checked={!!clip.progressBar}
                onChange={(e) => change({ progressBar: e.target.checked || undefined })}
              />
              {t('Barra superior de retención', 'Top retention progress bar')}
            </label>
            {clip.style === 'karaoke' && (
              <>
                <div className="window">
                  <div className="row">
                    <span>{t('Palabras visibles', 'Visible words')}</span>
                    <div
                      className="choices"
                      role="group"
                      aria-label={t('Palabras visibles', 'Visible words')}
                    >
                      {([1, 2, 4] as const).map((n) => (
                        <button
                          key={n}
                          aria-pressed={(clip.wordWindow ?? 4) === n}
                          className={(clip.wordWindow ?? 4) === n ? 'chosen' : ''}
                          onClick={() => change({ wordWindow: n })}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="example" aria-hidden="true">
                    {(clip.wordWindow ?? 4) > 1 && <span>{t('una', 'an')} </span>}
                    <span className="gold">{t('idea', 'idea')}</span>
                    {(clip.wordWindow ?? 4) === 4 && (
                      <span> {t('muy clara', 'worth sharing')}</span>
                    )}
                  </div>
                  <small className="hint">
                    {clip.wordWindow === 1
                      ? t('Solo la palabra actual.', 'Current word only.')
                      : clip.wordWindow === 2
                        ? t('La anterior y la actual.', 'Previous and current word.')
                        : t('Grupos de hasta cuatro palabras.', 'Groups of up to four words.')}
                  </small>
                </div>
                <Emphasis
                  {...{ clip, t, change }}
                  cues={p.cues}
                  seek={(time) => {
                    vid.current?.pause()
                    source(false)
                    seek(time)
                  }}
                />
                <small className="hint">
                  {cue
                    ? t('Origen del tiempo: ', 'Timing source: ') + sourceLabels[cueSource(cue)]
                    : t(
                        'Selecciona una frase para revisar sus tiempos.',
                        'Select a phrase to check timing.',
                      )}
                </small>
              </>
            )}
            <div className="embedded-check">
              <button
                className="scan-text"
                disabled={embedded.busy}
                onClick={() => void checkEmbeddedText()}
              >
                <ScanText />
                {embedded.busy
                  ? t('Buscando texto incrustado…', 'Checking burned-in text…')
                  : t('Detectar texto incrustado', 'Check burned-in text')}
              </button>
              {embedded.suspect && (
                <strong className="safe-warn" role="status">
                  {t(
                    'Posible texto incrustado en el video (' +
                      embedded.region +
                      '). Revisa el encuadre.',
                    'Possible burned-in text detected (' +
                      embedded.region +
                      '). Inspect the footage.',
                  )}
                </strong>
              )}
              {embedded.suspect === false && (
                <small className="hint">
                  {t(
                    'Sin indicios claros de texto incrustado.',
                    'No strong burned-in text signal.',
                  )}
                </small>
              )}
            </div>
            <label>
              {t('Altura', 'Height')} · {clip.position}%
              <input
                type="range"
                min="10"
                max="60"
                value={clip.position}
                onChange={(e) => change({ position: +e.target.value })}
              />
            </label>
            <div className="choices preset">
              <button
                onClick={() => {
                  const data = JSON.stringify({
                    style: clip.style,
                    position: clip.position,
                    captionMotion: clip.captionMotion,
                    captionScale: clip.captionScale,
                    wordWindow: clip.wordWindow,
                    captionBand: clip.captionBand,
                  })
                  localStorage.setItem('caption-look', data)
                  setPreset(data)
                }}
              >
                {t('Guardar estilo', 'Save style')}
              </button>
              <button
                disabled={!preset}
                onClick={() => {
                  if (!preset) return
                  const { style, position, wordWindow, captionBand, captionMotion, captionScale } =
                    JSON.parse(preset)
                  change({ style, position, wordWindow, captionBand, captionMotion, captionScale })
                }}
              >
                {t('Usar mi estilo', 'Use my style')}
              </button>
            </div>
          </section>
          <Opening
            clip={clip}
            t={t}
            change={changeOpening}
            replay={replayOpening}
            elapsed={outAt}
            seek={(frame) => {
              vid.current?.pause()
              source(false)
              seekOutput(titleTime(frame))
            }}
          >
            <SpokenOpening
              key={[idx, clip.start, clip.end].join('-')}
              t={t}
              clip={clip}
              cues={p.cues}
              seek={(time) => {
                vid.current?.pause()
                seek(time)
              }}
              make={async (first, last) => {
                vid.current?.pause()
                await makeLead(first, last)
              }}
            />
          </Opening>
          {clip.overlay && (
            <section className="overlay-layer">
              <div className="row">
                <Layers />
                <h3>{t('Capa fija', 'Fixed overlay')}</h3>
                <small>{clip.overlay.slice(0, 8)}</small>
              </div>
              {overlay.status === 'stale' && (
                <strong role="status">
                  {t(
                    'La capa cambió. Confirma de nuevo qué contiene.',
                    'Overlay changed. Confirm its contents again.',
                  )}
                </strong>
              )}
              <div
                className="choices"
                role="group"
                aria-label={t('Contenido de la capa fija', 'Fixed overlay contents')}
              >
                {([undefined, ...overlayRoles] as const).map((role) => {
                  const active =
                    role === undefined ? overlay.status !== 'verified' : overlay.role === role
                  return (
                    <button
                      key={role ?? 'none'}
                      aria-pressed={active}
                      className={active ? 'chosen' : ''}
                      onClick={() =>
                        change({
                          overlayDeclaration: role ? { overlay: clip.overlay!, role } : undefined,
                        })
                      }
                    >
                      {role === undefined
                        ? t('Sin verificar', 'Unverified')
                        : role === 'title'
                          ? t('Cartel', 'Title card')
                          : role === 'logo'
                            ? t('Marca', 'Logo')
                            : t('Ambos', 'Both')}
                    </button>
                  )
                })}
              </div>
              <small className="hint">
                {t(
                  'Solo una capa declarada con cartel satisface el requisito visual de título.',
                  'Only an overlay declared with a title card satisfies the visual title check.',
                )}
              </small>
            </section>
          )}
          <Inserts
            key={idx}
            {...{ clip, at, t, change }}
            seek={(time) => {
              vid.current?.pause()
              source(false)
              seek(time)
            }}
          />
          <CalloutsPanel
            clip={clip}
            at={at}
            inside={inside}
            t={t}
            change={change}
            seek={(us) => {
              vid.current?.pause()
              source(false)
              seek(us)
            }}
          />
          <LayersPanel
            clip={clip}
            outAt={outAt}
            totalDuration={totalDuration}
            t={t}
            change={change}
            seekOutput={(outUs) => {
              vid.current?.pause()
              source(false)
              seekOutput(outUs)
            }}
          />
          <CopyEditor {...{ p, idx, clip, t }} change={change} />
          <MusicPanel
            clip={clip}
            p={p}
            t={t}
            change={change}
            video={vid}
            at={at}
            muted={muted || original || composed}
            replay={replayOpening}
          />
          <AudioClipsPanel
            clip={clip}
            outAt={outAt}
            totalDuration={totalDuration}
            t={t}
            change={change}
            seekOutput={(outUs) => {
              vid.current?.pause()
              source(false)
              seekOutput(outUs)
            }}
          />
        </aside>
      </main>
      <Timeline project={p} clip={playback} marks={marks} at={at} seek={seek} t={t} />
    </>
  )
}
