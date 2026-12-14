import { useState } from 'react'
import { MessageSquareQuote, Plus, Trash2 } from 'lucide-react'
import {
  calloutPositions,
  calloutStyles,
  calloutTopPct,
  clipCallouts,
  maxCallouts,
  type Callout,
  type CalloutPosition,
  type CalloutStyle,
} from '../callouts.ts'
import { captionColor } from '../graphics.ts'
import type { Edit } from '../model.ts'
import { sourceToOutput } from '../segments.ts'
import { clock, SECOND } from '../time.ts'
import type { Translate } from './timeline.tsx'
import './callouts.css'

export function CalloutPreview({ clip, outAt }: { clip: Edit; outAt: number }) {
  const active = clipCallouts(clip).find((c) => outAt >= c.outStart && outAt < c.outEnd)
  if (!active) return null
  const accent = captionColor(clip)
  const ageMs = Math.max(0, (outAt - active.outStart) / 1000)
  const scale = ageMs < 160 ? 0.86 + 0.14 * (ageMs / 160) : 1
  return (
    <div
      className={'callout-card callout-' + active.style}
      style={{
        top: calloutTopPct(active.position) + '%',
        transform: `translateX(-50%) scale(${scale.toFixed(3)})`,
        ...(active.style === 'stat' ? { background: accent } : {}),
      }}
    >
      <strong>{active.text}</strong>
      {active.subtext && <span>{active.subtext}</span>}
    </div>
  )
}

export function CalloutsPanel({
  clip,
  at,
  inside,
  t,
  change,
  seek,
}: {
  clip: Edit
  at: number
  inside: boolean
  t: Translate
  change: (patch: Partial<Edit>) => void
  seek: (sourceUs: number) => void
}) {
  const [text, setText] = useState('')
  const [subtext, setSubtext] = useState('')
  const [style, setStyle] = useState<CalloutStyle>('stat')
  const [position, setPosition] = useState<CalloutPosition>('top')
  const [seconds, setSeconds] = useState(2.2)
  const items = clip.callouts ?? []
  const styleLabels: Record<CalloutStyle, string> = {
    stat: t('Dato', 'Stat'),
    quote: t('Cita', 'Quote'),
    alert: t('Alerta', 'Alert'),
  }
  const posLabels: Record<CalloutPosition, string> = {
    top: t('Arriba', 'Top'),
    middle: t('Centro', 'Middle'),
  }
  function add() {
    const clean = text.trim()
    if (!clean || !inside || items.length >= maxCallouts) return
    const next: Callout = {
      at: Math.round(at),
      duration: Math.round(seconds * SECOND),
      text: clean.slice(0, 48),
      ...(subtext.trim() ? { subtext: subtext.trim().slice(0, 72) } : {}),
      style,
      position,
    }
    change({ callouts: [...items, next].sort((a, b) => a.at - b.at) })
    setText('')
    setSubtext('')
  }
  return (
    <section className="callouts-panel">
      <details>
        <summary>
          <MessageSquareQuote />
          {t('Tarjetas en pantalla', 'Mid-clip callouts')}
          {items.length > 0 && <small> ({items.length})</small>}
        </summary>
        <small className="hint">
          {t(
            'Destaca cifras, citas o giros en el punto exacto del cabezal.',
            'Highlight stats, quotes or turns at the current playhead.',
          )}
        </small>
        <label>
          {t('Texto principal', 'Headline')}
          <input
            maxLength={48}
            placeholder={t('Ej. $40M o 3 errores', 'e.g. $40M or 3 mistakes')}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <label>
          {t('Subtítulo (opcional)', 'Subtext (optional)')}
          <input
            maxLength={72}
            placeholder={t('Ej. en solo 48 horas', 'e.g. in 48 hours')}
            value={subtext}
            onChange={(e) => setSubtext(e.target.value)}
          />
        </label>
        <div className="choices" role="group" aria-label={t('Estilo de tarjeta', 'Callout style')}>
          {calloutStyles.map((s) => (
            <button
              key={s}
              type="button"
              className={style === s ? 'chosen' : ''}
              aria-pressed={style === s}
              onClick={() => setStyle(s)}
            >
              {styleLabels[s]}
            </button>
          ))}
        </div>
        <div
          className="choices"
          role="group"
          aria-label={t('Posición de tarjeta', 'Callout position')}
        >
          {calloutPositions.map((pos) => (
            <button
              key={pos}
              type="button"
              className={position === pos ? 'chosen' : ''}
              aria-pressed={position === pos}
              onClick={() => setPosition(pos)}
            >
              {posLabels[pos]}
            </button>
          ))}
        </div>
        <label>
          {t('Duración', 'Duration')} · {seconds.toFixed(1)} s
          <input
            type="range"
            min={0.6}
            max={5}
            step={0.2}
            value={seconds}
            onChange={(e) => setSeconds(+e.target.value)}
          />
        </label>
        <button
          type="button"
          className="callout-add"
          disabled={!text.trim() || !inside || items.length >= maxCallouts}
          onClick={add}
        >
          <Plus />
          {t('Añadir tarjeta aquí', 'Add callout here')}
        </button>
        {!!items.length && (
          <div className="callout-list">
            {items.map((item, i) => {
              const out = sourceToOutput(clip, item.at)
              return (
                <div className="callout-row" key={item.at + '-' + i}>
                  <button type="button" className="callout-jump" onClick={() => seek(item.at)}>
                    <time>{clock(out ?? item.at - clip.start, true)}</time>
                    <span>{item.text}</span>
                    <small>{styleLabels[item.style]}</small>
                  </button>
                  <button
                    type="button"
                    aria-label={t('Quitar tarjeta', 'Remove callout') + ' ' + (i + 1)}
                    onClick={() => {
                      const next = items.filter((_, idx) => idx !== i)
                      change({ callouts: next.length ? next : undefined })
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </details>
    </section>
  )
}
