import { useEffect, useState } from 'react'
import { Clapperboard, StepBack, StepForward } from 'lucide-react'
import {
  defaults,
  designs,
  frameAt,
  graphicPlan,
  stripHeight,
  stripInset,
  fps,
  type Graphics,
} from '../graphics.ts'
import { hookTop } from '../hooks.ts'
import type { Edit } from '../model.ts'
import { SECOND } from '../time.ts'
import { AnimatedTitle } from '../title.tsx'
import type { Translate } from './timeline.tsx'
import './graphics.css'

export function GraphicPreview({ clip, elapsed }: { clip: Edit; elapsed: number }) {
  const plan = graphicPlan(clip)
  const frame = frameAt(elapsed)
  if (!plan || frame < 0 || frame >= plan.frames) return null
  return (
    <div
      className="graphic-preview"
      style={{
        position: 'absolute',
        left: 0,
        width: '100%',
        height: stripHeight / 19.2 + '%',
        top: (hookTop(clip) - stripInset) / 19.2 + '%',
        pointerEvents: 'none',
        zIndex: 3,
      }}
    >
      <AnimatedTitle plan={plan} frame={frame} />
    </div>
  )
}

const palette = ['#ffd364', '#c1fa52', '#71e1d6', '#88bcff', '#ff9390', '#dfacff']
export function GraphicsPanel({
  clip,
  t,
  change,
  elapsed,
  seek,
}: {
  clip: Edit
  t: Translate
  change: (patch: Partial<Edit>) => void
  elapsed: number
  seek: (frame: number) => void
}) {
  const [ready, setReady] = useState<boolean>()
  useEffect(() => {
    fetch('/api/motion')
      .then((r) => r.json())
      .then((v) => setReady(v.ready))
      .catch(() => setReady(false))
  }, [])
  const g = clip.graphics
  const plan = graphicPlan(clip)
  const names: Record<(typeof designs)[number], string> = {
    marker: t('Trazo', 'Marker'),
    impact: t('Impacto', 'Impact'),
    editorial: 'Editorial',
    headline: t('Titular', 'Headline'),
    kinetic: t('Cinético', 'Kinetic'),
  }
  const notes: Record<(typeof designs)[number], string> = {
    marker: t(
      'Entrada por palabra y subrayado a mano.',
      'Word reveals and a hand-drawn underline.',
    ),
    impact: t('Golpes rápidos, mayúsculas y contraste.', 'Fast punches, capitals and contrast.'),
    editorial: t('Entrada por línea con una barra de color.', 'Line reveals with a colored rule.'),
    headline: t(
      'Tarjeta de alto contraste con barra superior y realce.',
      'High-contrast editorial card with top accent bar and highlight.',
    ),
    kinetic: t(
      'Rebote enérgico por palabra y etiqueta inclinada en el foco.',
      'Springy word pops with a tilted sticker pill on the focus word.',
    ),
  }
  const frame = Math.max(0, Math.min(frameAt(elapsed), (plan?.frames ?? 1) - 1))
  const words = plan?.phrases.flatMap((v) => v.words) ?? []
  function adjust(patch: Partial<Graphics>) {
    if (g) change({ graphics: { ...g, ...patch } })
  }
  return (
    <div className="graphics-tools">
      <div className="choices engine">
        <button
          className={!g ? 'chosen' : ''}
          aria-pressed={!g}
          onClick={() => change({ graphics: undefined })}
        >
          {t('Básico', 'Basic')}
        </button>
        <button
          className={g ? 'chosen' : ''}
          aria-pressed={!!g}
          onClick={() => change({ graphics: g ?? defaults.marker })}
        >
          <Clapperboard />
          HyperFrames
        </button>
      </div>
      {g && (
        <>
          {ready === false && (
            <small className="missing-renderer">
              {t(
                'Solo vista previa. Para exportar, elige Básico o instala el módulo de HyperFrames.',
                'Preview only. For export, choose Basic or set up the HyperFrames module.',
              )}
            </small>
          )}
          <div className="template-list">
            {designs.map((id) => (
              <button
                key={id}
                aria-pressed={g.template === id}
                onClick={() =>
                  change({
                    graphics: {
                      ...defaults[id],
                      focus: g.focus,
                      badge: g.badge,
                      matchCaptions: g.matchCaptions,
                    },
                  })
                }
              >
                <span aria-hidden="true" className={'type-sample sample-' + id}>
                  {id === 'impact' ? 'AA' : 'Aa'}
                </span>
                {names[id]}
              </button>
            ))}
          </div>
          <small>{notes[g.template]}</small>
          <label className="badge-field">
            {t('Etiqueta superior (opcional)', 'Top badge (optional)')}
            <input
              type="text"
              maxLength={32}
              value={g.badge ?? ''}
              placeholder={t('Ej. TÍBET · 4.600M', 'e.g. 1 HP · 1v4')}
              onChange={(e) => adjust({ badge: e.target.value || undefined })}
            />
          </label>
          <div className="swatches" role="group" aria-label={t('Color de énfasis', 'Accent color')}>
            {palette.map((color) => (
              <button
                key={color}
                style={{ backgroundColor: color }}
                aria-label={color}
                aria-pressed={color === g.color}
                onClick={() => adjust({ color })}
              />
            ))}
            <input
              type="color"
              aria-label={t('Color personalizado', 'Custom color')}
              value={g.color}
              onChange={(e) => adjust({ color: e.target.value })}
            />
          </div>
          <div className="accent-field">
            <label>
              {t('Destacar', 'Emphasis')}
              <select
                value={g.focus !== undefined && g.focus < words.length ? g.focus : ''}
                onChange={(e) => {
                  const focus = e.target.value === '' ? undefined : Number(e.target.value)
                  adjust({ focus })
                }}
              >
                <option value="">{t('Cierre de cada frase', 'Last word per phrase')}</option>
                {words.map((w, i) => (
                  <option value={i} key={i}>
                    {i + 1} · {w}
                  </option>
                ))}
              </select>
            </label>
            <label className="match-captions">
              <input
                type="checkbox"
                checked={g.matchCaptions}
                onChange={(e) => adjust({ matchCaptions: e.target.checked })}
              />
              {t('Usar color en subtítulos', 'Match caption highlights')}
            </label>
          </div>
          <label>
            {t('Velocidad de entrada', 'Entrance speed')} · {g.pace}×
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.05}
              value={g.pace}
              onChange={(e) => adjust({ pace: Number(e.target.value) })}
            />
          </label>
          {plan && (
            <div className="scrub-title">
              <div className="row">
                <label htmlFor="hook-frame">
                  {t('Fotograma', 'Frame')} {frame + 1} / {plan.frames}
                </label>
                <output>{(frame / fps).toFixed(2)} s</output>
              </div>
              <div className="row">
                <button
                  aria-label={t('Fotograma anterior', 'Previous frame')}
                  disabled={!frame}
                  onClick={() => seek(frame - 1)}
                >
                  <StepBack />
                </button>
                <input
                  id="hook-frame"
                  type="range"
                  min={0}
                  max={plan.frames - 1}
                  step={1}
                  value={frame}
                  onChange={(e) => seek(Number(e.target.value))}
                />
                <button
                  aria-label={t('Fotograma siguiente', 'Next frame')}
                  disabled={frame === plan.frames - 1}
                  onClick={() => seek(frame + 1)}
                >
                  <StepForward />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function titleTime(frame: number) {
  return Math.ceil((frame * SECOND) / fps)
}
