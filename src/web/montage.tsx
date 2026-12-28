import { useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import type { Project, Summary } from '../model.ts'
import { montagePlan, maxTakes, type Montage, type Take, type Voice } from '../montage.ts'
import { minSpeed, maxSpeed } from '../segments.ts'
import { SECOND } from '../time.ts'
import './montage.css'

function range(p: Summary, start = 0, end = Math.min(SECOND, p.duration)) {
  return { project: p.id, version: p.version, start, end }
}

export function MontageEditor({
  p,
  idx,
  projects,
  t,
  busy,
  dirty,
  submit,
}: {
  p: Project
  idx: number
  projects: Summary[]
  t: (es: string, en: string) => string
  busy: boolean
  dirty: boolean
  submit: (data: Montage) => Promise<void>
}) {
  const clip = p.clips[idx]
  const [picture, shots] = useState<Take[]>(
    () => p.montage?.picture ?? [range(p, clip?.start, clip?.end)],
  )
  const [voice, lines] = useState<Voice[]>(() => p.montage?.voice ?? [])
  const [name, rename] = useState(
    () => p.name.slice(0, 105) + (p.montage ? ' · B' : t(' · Montaje', ' · Montage')),
  )
  const [error, warn] = useState('')
  const [keep, copy] = useState(!!p.montage)
  const [timing, setTiming] = useState<'new' | 'scale' | 'shots'>('new')
  const recipe = { picture, voice, name }
  let plan: ReturnType<typeof montagePlan> | undefined,
    issue = ''
  try {
    plan = montagePlan(recipe)
    if (
      [...picture, ...voice].some(
        (r) => r.end > (projects.find((s) => s.id === r.project)?.duration ?? 0),
      )
    )
      issue = t('El corte supera la duración del video.', 'Cut exceeds source duration.')
  } catch (e) {
    issue =
      (e as Error).message === 'INVALID_SPEED'
        ? t('Usa una velocidad de 0,5× a 2×.', 'Use a speed from 0.5× to 2×.')
        : (e as Error).message === 'INVALID_VOICE_RANGE'
          ? t(
              'Revisa las voces superpuestas o fuera del montaje.',
              'Check for overlapping lines or lines outside the cut.',
            )
          : t(
              'Mínimo 0,1 s por corte y entre 0,5 y 180 s en total.',
              'Use at least 0.1 s per cut and 0.5–180 s total.',
            )
  }
  const duration = plan?.duration ?? 0
  const sameLength = duration === p.duration
  const canMatch = plan?.picture.length === p.montage?.picture.filter((s) => !s.disabled).length
  const retime =
    sameLength || timing === 'new' || (timing === 'shots' && !canMatch) ? undefined : timing
  const fork = !!p.montage && (sameLength ? keep : !!retime)
  const label = t('Montaje multifuente', 'Multi-source montage')
  function card(item: Take | Voice, i: number) {
    const line = 'at' in item
    const source = projects.find((s) => s.id === item.project)
    function update(data: Partial<Take & Voice>) {
      if (line) lines(voice.map((s, j) => (i === j ? { ...s, ...data } : s)))
      else shots(picture.map((s, j) => (i === j ? { ...s, ...data } : s)))
    }
    function move(by: number) {
      const result = picture.slice()
      result.splice(i + by, 0, ...result.splice(i, 1))
      shots(result)
    }
    function focus(key: 'x' | 'y' | 'endX' | 'endY', label: string) {
      if (line) return null
      const end = key === 'endX' || key === 'endY'
      return (
        <label>
          {label}
          <input
            type="number"
            min="0"
            max="100"
            step="any"
            placeholder={end ? String((key === 'endX' ? item.x : item.y) ?? 50) : '50'}
            value={item[key] ?? ''}
            onChange={(e) =>
              update({ [key]: e.target.value === '' ? undefined : e.target.valueAsNumber })
            }
          />
        </label>
      )
    }
    function time(key: 'start' | 'end' | 'at', value: number, text: string) {
      return (
        <label>
          {text}
          <input
            type="number"
            step="any"
            min="0"
            required
            value={Number.isFinite(value) ? value / SECOND : ''}
            onChange={(e) => update({ [key]: Math.round(e.target.valueAsNumber * SECOND) })}
          />
        </label>
      )
    }
    return (
      <div key={i} className="take" data-disabled={!!item.disabled}>
        <div className="row">
          <b>{i + 1}</b>
          <select
            aria-label={t('Fuente', 'Source')}
            value={item.project}
            onChange={(e) => {
              const next = projects.find((s) => s.id === e.target.value)!
              update(range(next, 0, Math.min(next.duration, item.end - item.start || SECOND)))
            }}
          >
            {projects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.id.slice(0, 5)}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={t('Quitar', 'Remove')}
            onClick={() =>
              line
                ? lines(voice.filter((_, j) => i !== j))
                : shots(picture.filter((_, j) => i !== j))
            }
          >
            <Trash2 />
          </button>
        </div>
        <small>
          v{item.version} · {((source?.duration ?? 0) / SECOND).toFixed(3)} s
        </small>
        <div className="row">
          {time('start', item.start, t('Entrada (s)', 'In (s)'))}
          {time('end', item.end, t('Salida (s)', 'Out (s)'))}
          {line ? (
            time('at', item.at, t('Insertar (s)', 'Place (s)'))
          ) : (
            <label>
              {t('Velocidad ×', 'Speed ×')}
              <input
                type="number"
                required
                min={minSpeed}
                max={maxSpeed}
                step="any"
                value={Number.isNaN(item.speed) ? '' : (item.speed ?? 1)}
                onChange={(e) => update({ speed: e.target.valueAsNumber })}
              />
            </label>
          )}
        </div>
        {!line && (
          <>
            <div className="row">
              {focus('x', t('Foco X %', 'Focus X %'))}
              {focus('endX', t('X final %', 'End X %'))}
            </div>
            <div className="row">
              {focus('y', t('Foco Y %', 'Focus Y %'))}
              {focus('endY', t('Y final %', 'End Y %'))}
            </div>
          </>
        )}
        <div className="row">
          <label>
            <input
              type="checkbox"
              checked={!item.disabled}
              onChange={(e) => update({ disabled: !e.target.checked })}
            />
            {t('Activa', 'Active')}
          </label>
          {!line && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={!!item.mute}
                  onChange={(e) => update({ mute: e.target.checked })}
                />
                {t('Silenciar', 'Mute')}
              </label>
              <button
                type="button"
                disabled={!i}
                aria-label={t('Subir', 'Move up')}
                onClick={() => move(-1)}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                disabled={i === picture.length - 1}
                aria-label={t('Bajar', 'Move down')}
                onClick={() => move(1)}
              >
                <ArrowDown />
              </button>
            </>
          )}
        </div>
      </div>
    )
  }
  return (
    <details className="montage">
      <summary>{label}</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy || dirty || issue || !plan) return
          warn('')
          try {
            await submit({
              ...recipe,
              ...(fork ? { from: { project: p.id, version: p.version, retime } } : {}),
            })
          } catch (err) {
            const code = (err as Error).message
            warn(
              code === 'VARIANT_TIMING'
                ? t(
                    'El ajuste deja cortes o capas con tiempos inválidos. Revisa los tramos o crea un montaje nuevo.',
                    'The adjusted cuts or layers have invalid times. Review the ranges or create a new montage.',
                  )
                : code === 'NO_AUDIO'
                  ? t('La fuente de voz no tiene audio.', 'The voice source has no audio.')
                  : t('No se pudo montar. ', 'Assembly failed. ') + code,
            )
          }
        }}
      >
        <label>
          {t('Nombre', 'Name')}
          <input required maxLength={120} value={name} onChange={(e) => rename(e.target.value)} />
        </label>
        {plan && (
          <div className="tracks">
            <small>9:16 · {duration / SECOND} s</small>
            <div>
              {plan.picture.map((s, i) => (
                <span key={i} style={{ width: (s.length * 100) / duration + '%' }}>
                  {i + 1}
                </span>
              ))}
            </div>
            <div>
              {voice.map(
                (s, i) =>
                  !s.disabled && (
                    <span
                      key={i}
                      style={{
                        left: (s.at * 100) / duration + '%',
                        width: ((s.end - s.start) * 100) / duration + '%',
                      }}
                    >
                      {i + 1}
                    </span>
                  ),
              )}
            </div>
          </div>
        )}
        <b>{t('Video · en orden', 'Picture · in order')}</b>
        {picture.map(card)}
        <button
          type="button"
          disabled={picture.length >= maxTakes}
          onClick={() => shots([...picture, range(p)])}
        >
          {t('+ Toma', '+ Shot')}
        </button>
        <b>{t('Voz · reemplaza el audio original', 'Voice · replaces original sound')}</b>
        {voice.map(card)}
        <button
          type="button"
          disabled={voice.length >= maxTakes}
          onClick={() => {
            const at = Math.max(
              0,
              ...voice.filter((v) => !v.disabled).map((v) => v.at + v.end - v.start),
            )
            lines([
              ...voice,
              { ...range(p, 0, Math.min(p.duration, SECOND, Math.max(100000, duration - at))), at },
            ])
          }}
        >
          {t('+ Voz', '+ Voice')}
        </button>
        {p.montage &&
          (sameLength ? (
            <label>
              <input type="checkbox" checked={keep} onChange={(e) => copy(e.target.checked)} />
              {t('Copiar clips y capas guardados', 'Copy saved clips and layers')}
            </label>
          ) : (
            <label>
              {t('Edición guardada', 'Saved edits')}
              <select
                value={retime ?? 'new'}
                onChange={(e) => setTiming(e.target.value as typeof timing)}
              >
                <option value="new">{t('Empezar sin capas', 'Start without layers')}</option>
                <option value="shots" disabled={!canMatch}>
                  {t('Ajustar por toma', 'Match by shot')}
                </option>
                <option value="scale">{t('Escalar tiempos', 'Scale timeline')}</option>
              </select>
              <small>
                {!canMatch &&
                  t(
                    'Ajustar por toma requiere la misma cantidad de tomas activas. ',
                    'Shot matching needs the same number of active shots. ',
                  )}
                {retime &&
                  t(
                    'Revisa las capas, las voces y los subtítulos. Los archivos de audio y las animaciones mantienen su velocidad.',
                    'Check layers, voices and subtitles. Audio files and animations keep their playback speed.',
                  )}
              </small>
            </label>
          ))}
        {dirty && (
          <small>
            {t('Guarda tus cambios antes de montar.', 'Save changes before assembling.')}
          </small>
        )}
        {(issue || error) && <small role="alert">{issue || error}</small>}
        <button className="assemble" disabled={busy || dirty || !!issue || !name.trim()}>
          {busy
            ? t('Montando…', 'Assembling…')
            : fork
              ? t('Crear variante', 'Create variant')
              : t('Crear montaje nuevo', 'Create new montage')}
        </button>
      </form>
    </details>
  )
}
