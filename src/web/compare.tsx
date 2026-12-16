import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, SlidersHorizontal, Volume2 } from 'lucide-react'
import { diffVariants, matchedPlaybackVolumes, type VariantVariable } from '../compare.ts'
import type { Edit, Project } from '../model.ts'
import { clipDuration, outputToSource, sourceToOutput } from '../segments.ts'
import { clock, SECOND } from '../time.ts'
import type { Translate } from './timeline.tsx'
import { HookLab } from './hook-lab.tsx'
import { useDraftPair, SourceTimes } from './compare-drafts.tsx'
import './compare.css'

export interface RenderedVariant {
  draft?: boolean
  job: string
  version: number
  index: number
  label: string
  clip: Edit
  integratedLUFS?: number
}

export type CompareProps = {
  p: Project
  index: number
  t: Translate
  api: (path: string, method?: string, body?: unknown) => Promise<any>
  exportsKey: string
  onCreated?: (project: Project, nextIndex: number) => void
}
export function ComparePanel(props: CompareProps) {
  const { p, index, t, api, exportsKey } = props
  const hookLabBox = <HookLab {...props} />
  const [exports, setItems] = useState<RenderedVariant[]>([])
  const items = useMemo<RenderedVariant[]>(
    () => [
      ...p.clips.map((clip, i) => ({
        draft: true,
        job: 'draft-' + p.version + '-' + i,
        version: p.version,
        index: i,
        label: clip.title,
        clip,
      })),
      ...exports,
    ],
    [p.clips, p.version, exports],
  )
  const [bySource, align] = useState(false)
  const prefKey = 'framecook:preferred:' + p.id
  const [preferred, prefer] = useState(() => localStorage.getItem(prefKey))
  const [playError, setPlayError] = useState(false)
  const [aId, setA] = useState('')
  const [bId, setB] = useState('')
  const [listen, setListen] = useState<'a' | 'b' | 'mute'>('a')
  const [playing, setPlaying] = useState(false)
  const [sourceAt, setSourceAt] = useState(0)
  const [matchLoudness, setMatchLoudness] = useState(false)
  const [matchingBusy, setMatchingBusy] = useState(false)
  const [lufsMap, setLufsMap] = useState<Record<string, number>>({})
  const vidA = useRef<HTMLVideoElement>(null)
  const vidB = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    let live = true
    api('projects/' + p.id + '/variants')
      .then((list: RenderedVariant[]) => {
        if (!live) return
        setItems(list)
        setLufsMap((old) => {
          const next = { ...old }
          for (const item of list)
            if (typeof item.integratedLUFS === 'number') next[item.job] = item.integratedLUFS
          return next
        })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [api, p.id, exportsKey])

  const a = items.find((x) => x.job === aId) ?? items[index] ?? items[0]
  const b =
    items.find((x) => x.job === bId) ??
    (p.clips.length > 1 ? items[p.clips.length - 1 === index ? 0 : p.clips.length - 1] : exports[0])
  const pair = useDraftPair(p, a, b, t)
  const diff = useMemo(() => (a && b ? diffVariants(a.clip, b.clip) : undefined), [a, b])
  const sourceMode = bySource && !!diff?.sharedSource
  const shared = useMemo(
    () =>
      sourceMode
        ? diff!.sharedSource
        : a && b
          ? { start: 0, end: Math.min(clipDuration(a.clip), clipDuration(b.clip)) }
          : null,
    [sourceMode, diff, a, b],
  )
  const lufsA = a ? lufsMap[a.job] : undefined
  const lufsB = b ? lufsMap[b.job] : undefined
  const volumes = useMemo(() => matchedPlaybackVolumes(lufsA, lufsB), [lufsA, lufsB])

  useEffect(() => {
    if (vidA.current) vidA.current.volume = matchLoudness && volumes.matched ? volumes.a : 1
    if (vidB.current) vidB.current.volume = matchLoudness && volumes.matched ? volumes.b : 1
  }, [matchLoudness, volumes, a?.job, b?.job])

  useEffect(() => {
    pauseBoth()
    setPlayError(false)
    if (shared) seekBoth(shared.start)
  }, [a?.job, b?.job, sourceMode, pair.ready])

  async function toggleMatchLoudness() {
    if (matchLoudness) {
      setMatchLoudness(false)
      return
    }
    if (!a || !b) return
    setMatchingBusy(true)
    try {
      const updates: Record<string, number> = {}
      for (const item of [a, b]) {
        if (typeof lufsMap[item.job] === 'number') continue
        const report = await api('jobs/' + item.job + '/audit', 'POST')
        if (typeof report?.integratedLUFS === 'number') updates[item.job] = report.integratedLUFS
      }
      if (Object.keys(updates).length) setLufsMap((old) => ({ ...old, ...updates }))
      setMatchLoudness(true)
    } catch {
      setMatchLoudness(false)
    } finally {
      setMatchingBusy(false)
    }
  }

  function seekBoth(srcUs: number) {
    if (!a || !b) return
    const outA = sourceMode ? sourceToOutput(a.clip, srcUs) : srcUs
    const outB = sourceMode ? sourceToOutput(b.clip, srcUs) : srcUs
    if (vidA.current && outA !== undefined) vidA.current.currentTime = outA / SECOND
    if (vidB.current && outB !== undefined) vidB.current.currentTime = outB / SECOND
    setSourceAt(srcUs)
  }

  function pauseBoth() {
    vidA.current?.pause()
    vidB.current?.pause()
    setPlaying(false)
  }

  function togglePlay(restart = false) {
    if (!a || !b || !shared || !pair.ready) return
    if (playing && !restart) {
      pauseBoth()
      return
    }
    setPlayError(false)
    const startFrom = restart || sourceAt >= shared.end - 50000 ? shared.start : sourceAt
    seekBoth(startFrom)
    setPlaying(true)
    void Promise.all([vidA.current?.play(), vidB.current?.play()]).catch((e) => {
      if (e.name === 'AbortError') return
      pauseBoth()
      setPlayError(true)
    })
  }

  useEffect(() => {
    if (!playing || !a || !b || !shared) return
    let frame = 0
    function tick() {
      const va = vidA.current,
        vb = vidB.current
      if (!va || !vb) return
      const time = Math.round(va.currentTime * SECOND)
      const position = sourceMode ? outputToSource(a!.clip, time)?.source : time
      if (position === undefined || position >= shared!.end || va.ended || vb.ended) {
        pauseBoth()
        setSourceAt(shared!.end)
        return
      }
      setSourceAt(position)
      const expectedB = sourceMode ? sourceToOutput(b!.clip, position) : time
      if (expectedB !== undefined && Math.abs(vb.currentTime - expectedB / SECOND) > 0.08) {
        vb.currentTime = expectedB / SECOND
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, a, b, shared, sourceMode])

  const varNames: Record<VariantVariable, string> = {
    hook: t('Gancho', 'Hook'),
    framing: t('Encuadre', 'Framing'),
    music: t('Música', 'Music'),
    captions: t('Subtítulos', 'Captions'),
    audio: t('Sonido / voz', 'Sound / voice'),
    timing: t('Ritmo / tramos', 'Timing / segments'),
    overlays: t('Capas fijas', 'Overlays'),
    layers: t('Capas animadas', 'Animated layers'),
    callouts: t('Tarjetas', 'Callouts'),
    progressBar: t('Barra de progreso', 'Progress bar'),
  }

  if (items.length < 2) {
    return (
      <div className="compare-empty">
        <p>
          {t(
            'Crea una variante para comparar ambos borradores sin exportarlos.',
            'Create a variant to compare both drafts without exporting them.',
          )}
        </p>
        {hookLabBox}
      </div>
    )
  }

  return (
    <div className="compare-panel">
      {hookLabBox}
      <div className="compare-pickers">
        {(['a', 'b'] as const).map((side) => {
          const val = side === 'a' ? (a?.job ?? '') : (b?.job ?? '')
          return (
            <label key={side}>
              {side === 'a' ? t('Versión A', 'Version A') : t('Versión B', 'Version B')}
              <select
                value={val}
                disabled={pair.busy}
                onChange={(e) => {
                  pauseBoth()
                  if (side === 'a') setA(e.target.value)
                  else setB(e.target.value)
                }}
              >
                {items.map((item) => (
                  <option key={item.job} value={item.job}>
                    {item.draft ? t('Borrador', 'Draft') : 'MP4'} ·{' '}
                    {item.job === preferred ? '★ ' : ''}v{item.version} · #{item.index + 1}{' '}
                    {item.label} ({(clipDuration(item.clip) / SECOND).toFixed(1)} s)
                  </option>
                ))}
              </select>
            </label>
          )
        })}
      </div>

      {diff && (
        <div className="compare-summary">
          {diff.identical ? (
            <small>
              {t(
                'Ambas versiones tienen los mismos ajustes.',
                'Both versions share the same settings.',
              )}
            </small>
          ) : diff.singleVariable ? (
            <span className="compare-ok">
              {t('Prueba limpia (1 variable): ', 'Clean test (1 variable): ')}
              {varNames[diff.changedVariables[0]]}
            </span>
          ) : (
            <strong className="compare-warn">
              {t('Alternativa creativa · ', 'Creative alternative · ')}
              {diff.changedVariables.map((v) => varNames[v]).join(' · ')}
            </strong>
          )}
          {diff.samePassage && (
            <small>
              {t(
                'Variantes de edición del mismo pasaje: elige una sola versión para publicar.',
                'Edit variants of the same passage: pick only one version to publish.',
              )}
            </small>
          )}
        </div>
      )}

      {!pair.ready && (
        <div className="compare-controls">
          <button
            className="primary prepare-pair"
            disabled={pair.busy || a?.job === b?.job}
            onClick={() => void pair.prepare()}
          >
            {pair.busy
              ? t('Preparando…', 'Preparing…')
              : t('Preparar comparación', 'Prepare comparison')}
          </button>
          {pair.error && <small role="alert">{pair.error}</small>}
        </div>
      )}
      {a && b && pair.ready && (
        <>
          <div className="compare-controls">
            <button aria-pressed={!sourceMode} onClick={() => align(false)}>
              {t('Desde el inicio', 'From start')}
            </button>
            <button
              aria-pressed={sourceMode}
              disabled={!diff?.sharedSource}
              onClick={() => align(true)}
            >
              {t('Origen compartido', 'Shared footage')}
            </button>
            <button aria-pressed={listen === 'mute'} onClick={() => setListen('mute')}>
              {t('Silenciar ambas', 'Mute both')}
            </button>
            {playError && (
              <small role="alert">
                {t('No se pudo reproducir el par.', 'Could not play this pair.')}
              </small>
            )}
          </div>
          <div className="compare-stage">
            {(
              [
                ['a', a, vidA, lufsA],
                ['b', b, vidB, lufsB],
              ] as const
            ).map(([side, item, ref, lufs]) => (
              <div key={side} className={'compare-card' + (listen === side ? ' audible' : '')}>
                <div className="row">
                  <b>
                    {side.toUpperCase()} · v{item.version}
                  </b>
                  {typeof lufs === 'number' && <small>{lufs.toFixed(1)} LUFS</small>}
                  <button
                    className={listen === side ? 'chosen' : ''}
                    aria-pressed={listen === side}
                    onClick={() => setListen(side)}
                  >
                    <Volume2 />
                    {side === 'a' ? t('Escuchar A', 'Listen A') : t('Escuchar B', 'Listen B')}
                  </button>
                </div>
                <video
                  ref={ref}
                  key={item.job}
                  src={pair.url(item)}
                  playsInline
                  muted={listen !== side}
                  preload="auto"
                  onLoadedMetadata={() => {
                    if (ref.current)
                      ref.current.volume =
                        matchLoudness && volumes.matched
                          ? side === 'a'
                            ? volumes.a
                            : volumes.b
                          : 1
                    if (shared && !playing) seekBoth(shared.start)
                  }}
                />
                <SourceTimes clip={item.clip} t={t} />
                <button
                  className="prefer"
                  aria-pressed={item.job === preferred}
                  title={t(
                    'Preferencia local para esta versión. No cambia la revisión.',
                    'Local preference for this version. Leaves review unchanged.',
                  )}
                  onClick={() => {
                    if (item.job === preferred) {
                      localStorage.removeItem(prefKey)
                      prefer(null)
                    } else {
                      localStorage.setItem(prefKey, item.job)
                      prefer(item.job)
                    }
                  }}
                >
                  {item.job === preferred
                    ? t('★ Preferida', '★ Preferred')
                    : t('☆ Marcar preferida', '☆ Mark preferred')}
                </button>
              </div>
            ))}
          </div>

          {shared && (
            <div className="compare-transport">
              <button className="primary" onClick={() => togglePlay()}>
                {playing ? <Pause /> : <Play />}
                {playing ? t('Pausar A/B', 'Pause A/B') : t('Reproducir A/B', 'Play A/B')}
              </button>
              <button onClick={() => togglePlay(true)}>{t('Repetir A/B', 'Replay A/B')}</button>
              {!a.draft && !b.draft && (
                <button
                  type="button"
                  className={'loudness-match' + (matchLoudness ? ' chosen' : '')}
                  aria-pressed={matchLoudness}
                  disabled={matchingBusy}
                  onClick={() => void toggleMatchLoudness()}
                >
                  <SlidersHorizontal />
                  {matchingBusy
                    ? t('Midiendo LUFS…', 'Measuring LUFS…')
                    : matchLoudness && volumes.matched
                      ? t('Volumen igualado', 'Loudness matched') + ' · Δ' + volumes.deltaDb + ' dB'
                      : t('Igualar volumen', 'Match loudness')}
                </button>
              )}
              <input
                type="range"
                aria-label={
                  sourceMode
                    ? t('Momento de origen compartido', 'Shared source moment')
                    : t('Tiempo del montaje', 'Output time')
                }
                min={shared.start}
                max={shared.end}
                step={20000}
                value={Math.max(shared.start, Math.min(shared.end, sourceAt))}
                onChange={(e) => {
                  pauseBoth()
                  seekBoth(Number(e.target.value))
                }}
              />
              <time>
                {clock(sourceAt, true)} / {clock(shared.end, true)}
              </time>
            </div>
          )}
        </>
      )}
    </div>
  )
}
