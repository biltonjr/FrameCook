import { SegmentsPanel } from './segments.tsx'
import { CalloutPreview, CalloutsPanel } from './callouts.tsx'
import { captionThemes, type CaptionTheme } from '../callouts.ts'
import { clipCues, clipSegments, inClip, outputToSource, sourceToOutput } from '../segments.ts'
import { Inserts, InsertPreview } from './cutaways.tsx'
import { Emphasis } from './emphasis.tsx'
import { wordEffect, wordScale } from '../emphasis.ts'
import { StyleLibrary } from './looks.tsx'
import { GraphicPreview, titleTime } from './graphics.tsx'
import { captionColor, graphicPlan } from '../graphics.ts'
import { CopyEditor } from './delivery.tsx'
import { MusicPanel } from './music.tsx'
import { useHookAudio } from './sound.ts'
import { SpokenOpening } from './lead.tsx'
import { ZoomControls } from './zoom.tsx'
import { zoomAt } from '../zoom.ts'
import { Opening } from './opening.tsx'
import { hookSpans, hookFrame, hookDefault } from '../hooks.ts'
import { ShotReview } from './assistant.tsx'
import { direct } from '../direction.ts'
import { DirectionPanel } from './direction.tsx'
import { useMemo, useEffect, useRef, useState } from 'react'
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
import { layouts, platforms, safeAreaWarnings, safeZone } from '../layout.ts'
import { cueGaps, cueSource, highlights, nudgeWordStart, type TimingSource } from '../captions.ts'
import { clock, SECOND } from '../time.ts'
import { layoutAt, panAt, shotAt, splitXAt, type Edit, type Project } from '../model.ts'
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
  const videoSrc = '/api/projects/' + p.id + (proxy.active ? '/proxy/video' : '/video')
  const vid = useRef<HTMLVideoElement>(null)
  const auxVid = useRef<HTMLVideoElement>(null)
  const { edit: playback, marks } = useMemo(() => direct(clip, p.cues), [clip, p.cues])
  const enableAudio = useHookAudio(vid, playback, p.cues, muted || original)
  const stopAt = useRef<number | undefined>(undefined)
  const stopOut = useRef<number | undefined>(undefined)
  const segIdx = useRef(0)
  const file = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const activeIndex = p.cues.findIndex((c) => c.start <= at && c.end > at)
  const current = activeIndex < 0 ? p.cues.findIndex((c) => c.start > at) : activeIndex
  const shot = shotAt(clip, at)
  const pan = Math.round(panAt(clip, at))
  function change(part: Partial<Edit>) {
    update({ ...p, clips: p.clips.map((c, i) => (i === idx ? { ...c, ...part } : c)) })
  }
  function seek(us: number) {
    stopAt.current = undefined
    stopOut.current = undefined
    us = Math.max(0, Math.min(us, p.duration))
    const hit = segs.findIndex((s) => us >= s.start && us < s.end)
    if (hit >= 0) segIdx.current = hit
    if (vid.current) vid.current.currentTime = us / SECOND
    if (auxVid.current) auxVid.current.currentTime = us / SECOND
    setAt(us)
  }
  function seekOutput(outUs: number) {
    const mapped = outputToSource(clip, outUs)
    if (mapped) {
      segIdx.current = mapped.segment.index
      seek(mapped.source)
    }
  }
  function replayOpening() {
    if (segs.length > 1) {
      replayOutput(0, Math.min(totalDuration, 5 * SECOND))
    } else {
      replay(clip.start, clip.start + 5 * SECOND)
    }
  }
  function replayOutput(fromOut: number, untilOut: number) {
    const video = vid.current!
    const mapped = outputToSource(clip, fromOut)
    if (!mapped) return
    source(false)
    if (!muted) enableAudio()
    seek(mapped.source)
    segIdx.current = mapped.segment.index
    stopOut.current = Math.min(totalDuration, untilOut)
    if (window.matchMedia('(max-width: 840px)').matches)
      video.closest('.monitor')?.scrollIntoView({ block: 'center' })
    video.play().catch((error) => {
      if (error.name !== 'AbortError') fail(true)
    })
  }
  function playJoin(index: number) {
    const joinOut = segs[index]?.outEnd
    if (joinOut === undefined) return
    replayOutput(Math.max(0, joinOut - 900000), Math.min(totalDuration, joinOut + 1100000))
  }
  function replay(start: number, stop: number) {
    const video = vid.current!
    source(false)
    if (!muted) enableAudio()
    seek(Math.max(start, clip.start))
    stopAt.current = stop
    if (window.matchMedia('(max-width: 840px)').matches)
      video.closest('.monitor')?.scrollIntoView({ block: 'center' })
    video.play().catch((error) => {
      if (error.name !== 'AbortError') fail(true)
    })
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
    vid.current?.pause()
    seek(segs[0].start)
    search('')
    edit(-1)
  }
  useEffect(reset, [idx])
  function toggle() {
    const video = vid.current!
    stopAt.current = undefined
    stopOut.current = undefined
    if (!video.paused) {
      video.pause()
      return
    }
    if (!muted && !original) enableAudio()
    if (!inClip(clip, at)) seek(segs[0].start)
    video.play().catch(() => fail(true))
  }
  useEffect(() => {
    if (!playing) return
    let frame = 0
    function tick() {
      const video = vid.current
      const now = Math.round((video?.currentTime ?? 0) * SECOND)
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
        const outNow = s.outStart + Math.max(0, now - s.start)
        if (stopOut.current !== undefined && outNow >= stopOut.current) {
          video?.pause()
          seekOutput(stopOut.current)
          return
        }
        if (now >= s.end) {
          const next = segs[segIdx.current + 1]
          if (next && (stopOut.current === undefined || next.outStart < stopOut.current)) {
            segIdx.current = next.index
            if (video) video.currentTime = next.start / SECOND
            if (auxVid.current) auxVid.current.currentTime = next.start / SECOND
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
      const limit = Math.min(clip.end, stopAt.current ?? clip.end)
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
  }, [playing, clip.end, original, segs, loopRange])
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
  const outAt = sourceToOutput(clip, at) ?? 0
  const outCues = useMemo(() => clipCues(clip, p.cues), [clip, p.cues])
  const local = outCues.find((c) => c.start <= outAt && c.end > outAt)
  const highlighted =
    clip.style === 'karaoke' &&
    local &&
    highlights(local, clip.wordWindow).find((s) => s.start <= outAt && s.end > outAt)
  const effect = highlighted && wordEffect(playback, highlighted)
  const zoom = clip.zoom ?? 100
  const [preset, setPreset] = useState(() => localStorage.getItem('caption-look'))
  const layout = layoutAt(clip, at)
  const currentSplitX = splitXAt(clip, at)
  const hasFit =
    !original && (layout === 'fit' || (clip.shots?.some((s) => s.layout === 'fit') ?? false))
  const hasSplit =
    !original && (layout === 'split' || (clip.shots?.some((s) => s.layout === 'split') ?? false))
  const safe = clip.safePlatform ? safeZone(clip.safePlatform) : undefined
  const safeWarnings = safeAreaWarnings(clip)
  useEffect(() => {
    const a = auxVid.current,
      v = vid.current
    if (!a || !v || original || (!hasFit && !hasSplit)) return
    if (Math.abs(a.currentTime - v.currentTime) > 0.05) a.currentTime = v.currentTime
    if (playing && a.paused) void a.play().catch(() => {})
    if (!playing && !a.paused) a.pause()
  }, [playing, at, original, layout, hasFit, hasSplit])
  const videoStyle = {
    objectPosition: (original || layout === 'fit' ? 50 : pan) + '% center',
    objectFit: (!original && layout === 'fit' ? 'contain' : 'cover') as 'contain' | 'cover',
    transform: original || layout !== 'fill' ? 'none' : 'scale(' + zoomAt(playback, at) / 100 + ')',
  }
  const title = t('Transcripción', 'Transcript')
  const range = t('Corte', 'Trim')
  const frame = t('Encuadre', 'Framing')
  const insert = playback.inserts?.find((i) => at >= i.at && at < i.at + i.duration)
  const inside = inClip(clip, at)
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
                  const prov = cueSource(c)
                  const isLooping = loopRange?.start === c.start && loopRange?.end === c.end
                  const words = editing === i ? c.text.trim().split(/\s+/) : []
                  const wordTimes = editing === i ? highlights(c, 1) : []
                  return (
                    <div
                      className={
                        'cue ' +
                        (segs.some((s) => c.end > s.start && c.start < s.end) ? 'included' : '')
                      }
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
                                  void vid.current?.play().catch(() => fail(true))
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
                            seek(
                              Math.max(
                                c.start,
                                c.start < clip.start && c.end > clip.start ? clip.start : c.start,
                              ),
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
            <button
              className={'proxy-toggle' + (proxy.active ? ' chosen' : '')}
              aria-pressed={proxy.active}
              disabled={proxy.busy}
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
              className={'preview ' + (original ? 'original' : clip.captionBand ? 'band' : '')}
              style={original ? { aspectRatio: p.width + '/' + p.height } : undefined}
            >
              <div
                className={
                  'picture' +
                  (!original && layout === 'fit'
                    ? ' fit-view'
                    : !original && layout === 'split'
                      ? ' split-view'
                      : '')
                }
              >
                <video
                  ref={vid}
                  src={videoSrc}
                  playsInline
                  muted={muted}
                  onClick={toggle}
                  onError={() => fail(true)}
                  onLoadedMetadata={() => seek(inClip(clip, at) ? at : segs[0].start)}
                  onPlay={() => play(true)}
                  onPause={() => play(false)}
                  style={videoStyle}
                />
                {hasFit && (
                  <video
                    ref={layout === 'fit' || !hasSplit ? auxVid : undefined}
                    className="bg-blur"
                    src={videoSrc}
                    playsInline
                    muted
                    aria-hidden="true"
                    style={layout === 'fit' ? undefined : { visibility: 'hidden' }}
                  />
                )}
                {hasSplit && (
                  <video
                    ref={layout === 'split' ? auxVid : undefined}
                    className="split-bottom"
                    src={videoSrc}
                    playsInline
                    muted
                    aria-hidden="true"
                    style={{
                      objectPosition: currentSplitX + '% center',
                      ...(layout === 'split' ? {} : { display: 'none' }),
                    }}
                  />
                )}
                {clip.holdAt !== undefined && (
                  <video
                    className="hold"
                    muted
                    playsInline
                    preload="auto"
                    src={videoSrc + '#t=' + (clip.holdAt - 1000) / SECOND}
                    style={{
                      ...videoStyle,
                      visibility:
                        !original && at >= clip.holdAt && at <= clip.end ? 'visible' : 'hidden',
                    }}
                  />
                )}
                {!original && inside && insert && (
                  <InsertPreview key={insert.at} item={insert} at={at} playing={playing} />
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
              {!original && inside && (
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
                  {safe && (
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
                  {clip.graphics ? (
                    <GraphicPreview clip={clip} elapsed={outAt} />
                  ) : (
                    opening && (
                      <b className={'hook ' + opening.look} style={hookFrame(clip, opening, outAt)}>
                        <span>{opening.text}</span>
                      </b>
                    )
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
                  <CalloutPreview clip={clip} outAt={outAt} />
                  {clip.style !== 'off' && (highlighted || local?.text) && (
                    <b
                      className={
                        'caption ' + clip.style + ' theme-' + (clip.captionTheme ?? 'classic')
                      }
                      style={{
                        bottom: clip.position + '%',
                        color: clip.style === 'gold' ? captionColor(clip) : undefined,
                      }}
                    >
                      {highlighted
                        ? highlighted.words.map((word, i) => (
                            <span
                              key={i}
                              style={{
                                color: i === highlighted.active ? captionColor(clip) : undefined,
                              }}
                              className={highlighted.active === i ? 'gold' : 'white'}
                            >
                              {i ? ' ' : ''}
                              {highlighted.active === i && effect ? (
                                <span
                                  style={
                                    effect.animate
                                      ? {
                                          display: 'inline-block',
                                          transformOrigin: 'center bottom',
                                          transform:
                                            'scale(' +
                                            wordScale(effect, outAt - highlighted.start) +
                                            ')',
                                        }
                                      : undefined
                                  }
                                >
                                  {effect.text}
                                </span>
                              ) : (
                                word
                              )}
                            </span>
                          ))
                        : local?.text}
                    </b>
                  )}
                </>
              )}
            </div>
            <button
              className="mode"
              title={t('Alternar original y recorte', 'Switch source and crop')}
              onClick={() => source(!original)}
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
              title={playing ? t('Pausa', 'Pause') : t('Reproducir', 'Play')}
              onClick={toggle}
            >
              {playing ? <Pause /> : <Play />}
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
            {...{ clip, at, marks, t, change, dirty, importPlan }}
            play={replay}
            briefUrl={p.cues.length ? '/api/projects/' + p.id + '/brief?index=' + idx : undefined}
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
          </section>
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
                          }
                        : {
                            layout: mode === 'fill' ? undefined : mode,
                            ...(mode === 'split' && clip.splitX === undefined
                              ? { splitX: 75 }
                              : {}),
                          },
                    )
                  }
                >
                  {mode === 'fill'
                    ? t('Vertical', 'Vertical')
                    : mode === 'fit'
                      ? t('Ancho + blur', 'Fit + blur')
                      : t('Dividida', 'Split')}
                </button>
              ))}
            </div>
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
            {layout === 'split' && (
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
                  {clock(0, true)} ·{' '}
                  {(clip.layout ?? 'fill') === 'split'
                    ? t('Dividida', 'Split')
                    : (clip.layout ?? 'fill') === 'fit'
                      ? t('Ancho', 'Fit')
                      : t('Vertical', 'Fill')}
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
                        {clock(out ?? s.at - clip.start, true)} ·{' '}
                        {m === 'split'
                          ? t('Dividida', 'Split')
                          : m === 'fit'
                            ? t('Ancho', 'Fit')
                            : t('Vertical', 'Fill')}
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
                          : th === 'punch'
                            ? t('Impacto', 'Punch')
                            : 'Editorial'}
                    </button>
                  ))}
                </div>
              </div>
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
                max="45"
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
                  const { style, position, wordWindow, captionBand, captionMotion } =
                    JSON.parse(preset)
                  change({ style, position, wordWindow, captionBand, captionMotion })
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
          <CopyEditor {...{ p, idx, clip, t }} change={change} />
          <MusicPanel
            clip={clip}
            p={p}
            t={t}
            change={change}
            video={vid}
            at={at}
            muted={muted || original}
            replay={replayOpening}
          />
        </aside>
      </main>
      <Timeline project={p} clip={playback} marks={marks} at={at} seek={seek} t={t} />
    </>
  )
}
