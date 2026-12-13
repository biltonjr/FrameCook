import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, Volume2 } from 'lucide-react'
import { diffVariants, type VariantVariable } from '../compare.ts'
import type { Edit, Project } from '../model.ts'
import { clipDuration, outputToSource, sourceToOutput } from '../segments.ts'
import { clock, SECOND } from '../time.ts'
import type { Translate } from './timeline.tsx'
import './compare.css'

export interface RenderedVariant {
  job: string
  version: number
  index: number
  label: string
  clip: Edit
}

export function ComparePanel({
  p,
  t,
  api,
  exportsKey,
}: {
  p: Project
  t: Translate
  api: (path: string, method?: string, body?: unknown) => Promise<any>
  exportsKey: string
}) {
  const [items, setItems] = useState<RenderedVariant[]>([])
  const [aId, setA] = useState('')
  const [bId, setB] = useState('')
  const [listen, setListen] = useState<'a' | 'b'>('a')
  const [playing, setPlaying] = useState(false)
  const [sourceAt, setSourceAt] = useState(0)
  const vidA = useRef<HTMLVideoElement>(null)
  const vidB = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    let live = true
    api('projects/' + p.id + '/variants')
      .then((list: RenderedVariant[]) => {
        if (!live) return
        setItems(list)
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

  useEffect(() => {
    if (!shared) return
    setSourceAt(shared.start)
    seekBoth(shared.start)
  }, [a?.job, b?.job])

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
  }

  if (items.length < 2) {
    return (
      <div className="compare-empty">
        <p>
          {t(
            'Exporta al menos dos versiones del mismo clip (cambiando una sola variable por vez: gancho, música o encuadre) para compararlas sincronizadas aquí sin crear clips duplicados.',
            'Export at least two revisions of a clip (changing one variable at a time: hook, music or framing) to compare them synchronized here without duplicating publishable clips.',
          )}
        </p>
      </div>
    )
  }

  return (
    <div className="compare-panel">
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
                ['a', a, vidA],
                ['b', b, vidB],
              ] as const
            ).map(([side, item, ref]) => (
              <div key={side} className={'compare-card' + (listen === side ? ' audible' : '')}>
                <div className="row">
                  <b>
                    {side.toUpperCase()} · v{item.version}
                  </b>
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
