import { Minus } from 'lucide-react'
import { gainOffset, maxGainPoints, type GainCurve } from '../gain.ts'
import { clock } from '../time.ts'
import type { Translate } from './timeline.tsx'
import './gain-curve.css'

export function GainEditor({
  points = [],
  elapsed,
  length,
  t,
  onChange,
}: {
  points?: GainCurve
  elapsed: number
  length: number
  t: Translate
  onChange: (value: GainCurve | undefined) => void
}) {
  const at = Math.round(elapsed)
  const inside = at >= 0 && at <= length && length > 0
  const canAdd = inside && points.length < maxGainPoints && !points.some((p) => p.at === at)
  const x = (time: number) => (1000 * time) / Math.max(1, length)
  const y = (db: number) => 4 - db
  const path = [
    { at: 0, db: gainOffset(points, 0) },
    ...points.filter((p) => p.at <= length),
    { at: length, db: gainOffset(points, length) },
  ]
  const add = () => {
    if (canAdd)
      onChange(
        [...points, { at, db: Math.round(gainOffset(points, at)) }].sort((a, b) => a.at - b.at),
      )
  }
  return (
    <details className="gain-curve">
      <summary>
        {t('Curva de volumen', 'Volume curve')} · {points.length}
      </summary>
      <div className="gain-controls">
        <small>
          {t(
            'Ajuste relativo en dB. El primer y último nivel se mantienen hasta los extremos.',
            'Relative dB. The first and last levels hold to the edges.',
          )}
        </small>
        <svg viewBox="0 0 1000 68" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 34H1000" stroke="currentColor" opacity=".18" />
          <polyline
            points={path.map((p) => x(p.at) + ',' + y(p.db)).join(' ')}
            fill="none"
            stroke="var(--mint)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
          {points.map((p) => (
            <line
              key={p.at}
              x1={x(p.at)}
              x2={x(p.at)}
              y1={y(p.db) - 3}
              y2={y(p.db) + 3}
              stroke="var(--mint)"
              strokeWidth="4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {inside && (
            <line
              x1={x(at)}
              x2={x(at)}
              y1="0"
              y2="68"
              stroke="var(--gold)"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        <button type="button" disabled={!canAdd} onClick={add}>
          {inside
            ? t('+ Punto aquí', '+ Point here') + ' · ' + clock(at, true)
            : t('Sitúa el cursor sobre el audio', 'Move playhead onto the audio')}
        </button>
        {points.map((p, i) => {
          const time = clock(p.at, true)
          return (
            <div className="gain-point" key={p.at}>
              <time>{time}</time>
              <input
                type="range"
                min="-60"
                max="0"
                step="1"
                value={p.db}
                aria-label={t('Nivel en ', 'Level at ') + time}
                onChange={(e) =>
                  onChange(
                    points.map((item, k) =>
                      k === i ? { ...item, db: Math.round(e.target.valueAsNumber) } : item,
                    ),
                  )
                }
              />
              <output>{Number(p.db.toFixed(1))} dB</output>
              <button
                type="button"
                aria-label={t('Quitar punto ', 'Remove point ') + time}
                onClick={() =>
                  onChange(points.length === 1 ? undefined : points.filter((_, k) => i !== k))
                }
              >
                <Minus size={15} />
              </button>
            </div>
          )
        })}
      </div>
    </details>
  )
}
