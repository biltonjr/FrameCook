import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, SlidersHorizontal, Sparkles, Volume2 } from 'lucide-react'
import { diffVariants, matchedPlaybackVolumes, type VariantVariable } from '../compare.ts'
import type { Edit, Project } from '../model.ts'
import { clipDuration, outputToSource, sourceToOutput } from '../segments.ts'
import { designs, type Design } from '../graphics.ts'
import { hookSettings, variantIssue } from '../hooklab.ts'
import { hookSounds } from '../sound.ts'
import { clock, SECOND } from '../time.ts'
import type { Translate } from './timeline.tsx'
import './compare.css'

export interface RenderedVariant {
  job: string
  version: number
  index: number
  label: string
  clip: Edit
  integratedLUFS?: number
}

export function ComparePanel({
  p,
  index,
  t,
  api,
  exportsKey,
  onCreated,
}: {
  p: Project
  index: number
  t: Translate
  api: (path: string, method?: string, body?: unknown) => Promise<any>
  exportsKey: string
  onCreated?: (project: Project, nextIndex: number) => void
}) {
  const [items, setItems] = useState<RenderedVariant[]>([])
  const [aId, setA] = useState('')
  const [bId, setB] = useState('')
  const [listen, setListen] = useState<'a' | 'b'>('a')
  const [playing, setPlaying] = useState(false)
  const [sourceAt, setSourceAt] = useState(0)
  const [matchLoudness, setMatchLoudness] = useState(false)
  const [matchingBusy, setMatchingBusy] = useState(false)
  const [lufsMap, setLufsMap] = useState<Record<string, number>>({})
  const [labIdx, setLabIdx] = useState(index)
  const [labHook, setLabHook] = useState('')
  const [labTemplate, setLabTemplate] = useState<Design | ''>('')
  const [labBadge, setLabBadge] = useState('')
  const [labSound, setLabSound] = useState<(typeof hookSounds)[number] | ''>('')
  const [labRender, setLabRender] = useState(false)
  const [labBusy, setLabBusy] = useState(false)
  const [labNote, setLabNote] = useState('')
  const vidA = useRef<HTMLVideoElement>(null)
  const vidB = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    setLabIdx((old) => (p.clips[old] ? old : 0))
  }, [p.clips.length])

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
        if (list.length >= 2) {
          setB((old) => (list.some((x) => x.job === old) ? old : list[0].job))
          setA((old) => (list.some((x) => x.job === old) ? old : list[1].job))
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [api, p.id, exportsKey])

  const a = items.find((x) => x.job === aId) ?? items[1]
  const b = items.find((x) => x.job === bId) ?? items[0]
  const diff = useMemo(() => (a && b ? diffVariants(a.clip, b.clip) : undefined), [a, b])
  const shared = diff?.sharedSource ?? (a ? { start: a.clip.start, end: a.clip.end } : null)
  const lufsA = a ? lufsMap[a.job] : undefined
  const lufsB = b ? lufsMap[b.job] : undefined
  const volumes = useMemo(() => matchedPlaybackVolumes(lufsA, lufsB), [lufsA, lufsB])

  useEffect(() => {
    if (vidA.current) vidA.current.volume = matchLoudness && volumes.matched ? volumes.a : 1
    if (vidB.current) vidB.current.volume = matchLoudness && volumes.matched ? volumes.b : 1
  }, [matchLoudness, volumes, a?.job, b?.job])

  useEffect(() => {
    if (!shared) return
    setSourceAt(shared.start)
    seekBoth(shared.start)
  }, [a?.job, b?.job])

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

  const base = p.clips[labIdx]
  const graphics = {
    ...(labTemplate ? { template: labTemplate } : {}),
    ...(labBadge.trim() ? { badge: labBadge.trim() } : {}),
  }
  const variant = {
    ...(Object.keys(graphics).length ? { graphics } : {}),
    ...(labHook.trim() ? { hook: labHook.trim() } : {}),
    ...(labSound ? { hookSound: labSound } : {}),
  }
  const issue =
    base && Object.keys(variant).length
      ? variantIssue(base, hookSettings(base, variant))
      : undefined
  const problems = {
    IDENTICAL_VARIANT: t(
      'Estos ajustes son idénticos al original.',
      'These settings match the original.',
    ),
    MULTIPLE_VARIABLES: t(
      'Cambia solo el gancho o solo el sonido.',
      'Change only the hook or only the sound.',
    ),
    INACTIVE_HOOK: t(
      'Activa el cartel inicial para probar esta variante.',
      'Enable the opening title to test this variant.',
    ),
  }

  async function createVariant() {
    if (issue || !base || !Object.keys(variant).length) return
    setLabBusy(true)
    setLabNote('')
    try {
      const result = await api('projects/' + p.id + '/hook-lab', 'POST', {
        version: p.version,
        index: labIdx,
        variants: [variant],
        render: labRender,
      })
      setLabHook('')
      setLabTemplate('')
      setLabBadge('')
      setLabSound('')
      setLabNote(
        t('Variante creada', 'Variant created') +
          ' (#' +
          (result.createdIndices[0] + 1) +
          ')' +
          (labRender ? ' · ' + t('En cola', 'Queued') : ''),
      )
      onCreated?.(result.project, result.createdIndices[0])
    } catch {
      setLabNote(t('No se pudo crear la variante.', 'Could not create variant.'))
    } finally {
      setLabBusy(false)
    }
  }

  function seekBoth(srcUs: number) {
    if (!a || !b) return
    const outA = sourceToOutput(a.clip, srcUs)
    const outB = sourceToOutput(b.clip, srcUs)
    if (vidA.current && outA !== undefined) vidA.current.currentTime = outA / SECOND
    if (vidB.current && outB !== undefined) vidB.current.currentTime = outB / SECOND
    setSourceAt(srcUs)
  }

  function pauseBoth() {
    vidA.current?.pause()
    vidB.current?.pause()
    setPlaying(false)
  }

  function togglePlay() {
    if (!a || !b || !shared) return
    if (playing) {
      pauseBoth()
      return
    }
    const startFrom = sourceAt >= shared.end - 50000 ? shared.start : sourceAt
    seekBoth(startFrom)
    setPlaying(true)
    void vidA.current?.play().catch(() => {})
    void vidB.current?.play().catch(() => {})
  }

  useEffect(() => {
    if (!playing || !a || !b || !shared) return
    let frame = 0
    function tick() {
      const va = vidA.current,
        vb = vidB.current
      if (!va || !vb) return
      const mapped = outputToSource(a!.clip, Math.round(va.currentTime * SECOND))
      if (!mapped || mapped.source >= shared!.end) {
        pauseBoth()
        return
      }
      setSourceAt(mapped.source)
      const expectedB = sourceToOutput(b!.clip, mapped.source)
      if (expectedB !== undefined && Math.abs(vb.currentTime - expectedB / SECOND) > 0.08) {
        vb.currentTime = expectedB / SECOND
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, a, b, shared])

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

  const hookLabBox = (
    <div className="hook-lab">
      <div className="row">
        <Sparkles />
        <b>{t('Hook Lab · Nueva variante (1 variable)', 'Hook Lab · New variant (1 variable)')}</b>
      </div>
      <div className="hook-lab-grid">
        <label>
          {t('Clip base', 'Base clip')}
          <select value={labIdx} onChange={(e) => setLabIdx(+e.target.value)}>
            {p.clips.map((c, ci) => (
              <option key={ci} value={ci}>
                #{ci + 1} · {c.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Gancho alternativo', 'Alternative hook')}
          <input
            maxLength={80}
            placeholder={t('Ej. ¿Por qué nadie habla de esto?', 'e.g. Why nobody talks about this')}
            value={labHook}
            onChange={(e) => setLabHook(e.target.value)}
          />
        </label>
        <label>
          {t('Plantilla del gancho', 'Hook template')}
          <select
            value={labTemplate}
            onChange={(e) => setLabTemplate(e.target.value as Design | '')}
          >
            <option value="">{t('Igual al base', 'Same as base')}</option>
            {designs.map((design) => (
              <option key={design} value={design}>
                {design}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Etiqueta del gancho', 'Hook badge')}
          <input
            maxLength={32}
            placeholder={t('Igual al base', 'Same as base')}
            value={labBadge}
            onChange={(e) => setLabBadge(e.target.value)}
          />
        </label>
        <label>
          {t('Sonido del gancho', 'Hook sound')}
          <select
            value={labSound}
            onChange={(e) => setLabSound(e.target.value as (typeof hookSounds)[number] | '')}
          >
            <option value="">{t('Igual al base', 'Same as base')}</option>
            {hookSounds.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row hook-lab-actions">
        <label className="lab-check">
          <input
            type="checkbox"
            checked={labRender}
            onChange={(e) => setLabRender(e.target.checked)}
          />
          {t('Exportar al crear', 'Queue render')}
        </label>
        <button
          type="button"
          className="primary lab-create"
          disabled={labBusy || !!issue || !base || !Object.keys(variant).length}
          onClick={() => void createVariant()}
        >
          {labBusy ? t('Creando…', 'Creating…') : t('Crear variante A/B', 'Create A/B variant')}
        </button>
      </div>
      {issue && (
        <small className="compare-warn" role="alert">
          {problems[issue]}
        </small>
      )}
      {!issue && labNote && (
        <small className="lab-note" role="status">
          {labNote}
        </small>
      )}
    </div>
  )

  if (items.length < 2) {
    return (
      <div className="compare-empty">
        <p>
          {t(
            'Exporta al menos dos versiones (cambiando una sola variable por vez: gancho, música o encuadre) para compararlas sincronizadas aquí.',
            'Export at least two revisions (changing one variable at a time: hook, music or framing) to compare them synchronized here.',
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
                onChange={(e) => {
                  pauseBoth()
                  if (side === 'a') setA(e.target.value)
                  else setB(e.target.value)
                }}
              >
                {items.map((item) => (
                  <option key={item.job} value={item.job}>
                    v{item.version} · #{item.index + 1} {item.label} (
                    {(clipDuration(item.clip) / SECOND).toFixed(1)} s)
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
              {t('Cambiaron varias variables: ', 'Multiple variables changed: ')}
              {diff.changedVariables.map((v) => varNames[v]).join(' · ')} —{' '}
              {t('prueba una variable por vez.', 'test one variable at a time.')}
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

      {a && b && (
        <>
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
                  src={'/api/jobs/' + item.job + '/clip.mp4'}
                  playsInline
                  muted={listen !== side}
                  preload="metadata"
                  onLoadedMetadata={() => {
                    if (ref.current)
                      ref.current.volume =
                        matchLoudness && volumes.matched
                          ? side === 'a'
                            ? volumes.a
                            : volumes.b
                          : 1
                    if (shared) seekBoth(shared.start)
                  }}
                />
              </div>
            ))}
          </div>

          {shared && (
            <div className="compare-transport">
              <button className="primary" onClick={togglePlay}>
                {playing ? <Pause /> : <Play />}
                {playing ? t('Pausar A/B', 'Pause A/B') : t('Reproducir A/B', 'Play A/B')}
              </button>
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
              <input
                type="range"
                aria-label={t('Momento de origen compartido', 'Shared source moment')}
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
