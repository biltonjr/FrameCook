import { Plus, Trash2, ZoomIn } from 'lucide-react'
import { useMemo } from 'react'
import { clock, SECOND } from '../time.ts'
import {
  maxBeats,
  suggestBeat,
  zoomModes,
  zoomSpans,
  type ZoomBeat,
  type ZoomMode,
} from '../zoom.ts'
import type { Edit } from '../model.ts'
import type { Cue } from '../captions.ts'
import type { Translate } from './timeline.tsx'

export function ZoomControls({
  clip,
  cues,
  at,
  t,
  change,
  seek,
}: {
  clip: Edit
  cues: Cue[]
  at: number
  change: (part: Partial<Edit>) => void
  seek: (time: number) => void
  t: Translate
}) {
  const beats = clip.zoomBeats ?? []
  const active = zoomSpans(clip)
  const suggestion = useMemo(() => suggestBeat(clip, cues), [clip, cues])
  const proposed = { at, duration: 2000000, amount: 6 }
  const ordered = (beat: ZoomBeat) => [...beats, beat].sort((a, b) => a.at - b.at)
  const possible =
    beats.length < maxBeats &&
    !beats.some((b) => Math.abs(at - b.at) < 500000) &&
    zoomSpans({ ...clip, zoomBeats: ordered(proposed) }).some((s) => s.at === at)
  const modeLabels: Record<ZoomMode, string> = {
    smooth: t('Suave', 'Smooth'),
    snap: t('Golpe', 'Snap'),
    drift: t('Deriva', 'Drift'),
    shake: t('Temblor', 'Shake'),
  }
  function add(beat: ZoomBeat) {
    const zoomBeats = ordered(beat)
    change({ zoomBeats })
    const span = zoomSpans({ ...clip, zoomBeats }).find((s) => s.at === beat.at)
    if (span) seek(beat.at + span.ramp)
  }
  function update(beat: ZoomBeat, fields: Partial<ZoomBeat>) {
    change({ zoomBeats: beats.map((b) => (b === beat ? { ...beat, ...fields } : b)) })
  }
  return (
    <div className="punches">
      <div className="choices">
        <button disabled={!possible} onClick={() => add(proposed)}>
          <Plus />
          {t('Zoom aquí', 'Zoom here')}
        </button>
        <button
          disabled={!suggestion}
          title={t(
            'Busca preguntas, contrastes y pausas',
            'Look for questions, contrasts and pauses',
          )}
          onClick={() => suggestion && add(suggestion)}
        >
          <ZoomIn />
          {t('Sugerir', 'Suggest')}
        </button>
      </div>
      {beats.map((beat) => {
        const span = active.find((s) => s.at === beat.at)
        return (
          <div key={beat.at} className="zoom-detail">
            <div className="row shot">
              <button disabled={!span} onClick={() => span && seek(beat.at + span.ramp)}>
                <ZoomIn />
                {span ? clock(beat.at - clip.start, true) : t('Inactivo', 'Inactive')}
              </button>
              <small>
                {span
                  ? Math.round((clip.zoom ?? 100) + span.amount) +
                    '% · ' +
                    Number(((span.end - span.at) / SECOND).toFixed(2)) +
                    ' s'
                  : '–'}
              </small>
              <button
                title={t('Quitar acercamiento', 'Remove zoom')}
                onClick={() => change({ zoomBeats: beats.filter((b) => b !== beat) })}
              >
                <Trash2 />
              </button>
            </div>
            <div className="bounds">
              <label>
                {t('Aumento', 'Boost')} +{beat.amount}%
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={beat.amount}
                  onChange={(e) => update(beat, { amount: +e.target.value })}
                />
              </label>
              <label>
                {t('Tiempo', 'Time')} · {beat.duration / SECOND} s
                <input
                  type="range"
                  min={0.5}
                  max={5}
                  step={0.05}
                  value={beat.duration / SECOND}
                  onChange={(e) => update(beat, { duration: Math.round(+e.target.value * SECOND) })}
                />
              </label>
            </div>
            <div
              className="choices"
              role="group"
              aria-label={t('Perfil de movimiento', 'Motion profile')}
            >
              {zoomModes.map((m) => (
                <button
                  key={m}
                  className={(beat.mode ?? 'smooth') === m ? 'chosen' : ''}
                  aria-pressed={(beat.mode ?? 'smooth') === m}
                  onClick={() => update(beat, { mode: m === 'smooth' ? undefined : m })}
                >
                  {modeLabels[m]}
                </button>
              ))}
            </div>
          </div>
        )
      })}
      {beats.length > 0 && (
        <small>
          {t(
            'El zoom vuelve al encuadre base antes del corte. Máximo 130 %.',
            'Zoom returns to the base frame before a cut. Maximum 130%.',
          )}
        </small>
      )}
    </div>
  )
}
