import { useState } from 'react'
import { ArrowDown, ArrowUp, Play, Plus, Scissors, Sparkles, Trash2, Unlink2 } from 'lucide-react'
import type { Edit } from '../model.ts'
import {
  addSegment,
  clipBounds,
  clipSegments,
  hasSpeedChanges,
  joinSounds,
  joinTransitions,
  maxSegments,
  minSegment,
  moveSegment,
  removeSegment,
  segmentSpeed,
  setSegmentJoin,
  setSegmentSpeed,
  speedPresets,
  splitSegment,
  type JoinSound,
  type JoinTransition,
  type PauseProposal,
  type Segment,
} from '../segments.ts'
import { clock, SECOND } from '../time.ts'
import type { Translate } from './timeline.tsx'
import './segments.css'

interface Props {
  projectId: string
  version: number
  index: number
  dirty: boolean
  clip: Edit
  duration: number
  at: number
  t: Translate
  change: (patch: Partial<Edit>) => void
  seek: (sourceUs: number) => void
  playJoin: (index: number) => void
}

export function SegmentsPanel({
  projectId,
  version,
  index,
  dirty,
  clip,
  duration,
  at,
  t,
  change,
  seek,
  playJoin,
}: Props) {
  const segs = clipSegments(clip)
  const multi = !!clip.segments?.length
  const canSplit = !!splitSegment(clip, at)
  const [adding, setAdding] = useState(false)
  const [fromSec, setFromSec] = useState('')
  const [toSec, setToSec] = useState('')
  const [err, setErr] = useState(false)
  const [tightening, setTightening] = useState(false)
  const [proposal, setProposal] = useState<PauseProposal | null>(null)
  const [tightenNote, setTightenNote] = useState('')

  async function scanPauses() {
    setTightening(true)
    setTightenNote('')
    setProposal(null)
    try {
      const res = await fetch('/api/projects/' + projectId + '/tighten', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version, index }),
      })
      const json = await res.json()
      if (!res.ok) throw Error(json.error || 'FAILED')
      if (json.savedUs > 0 && json.removed?.length) setProposal(json)
      else
        setTightenNote(
          t(
            'Sin pausas largas (>0,65 s) por recortar.',
            'No long dead-air pauses (>0.65 s) found.',
          ),
        )
    } catch {
      setTightenNote(t('No se pudieron analizar los silencios.', 'Could not scan audio pauses.'))
    } finally {
      setTightening(false)
    }
  }

  function commit(next: Segment[] | undefined) {
    if (!next) return
    const bounds = clipBounds(next)
    const keep = next.length > 1 || next.some((s) => segmentSpeed(s) !== 1)
    change({
      ...bounds,
      segments: keep ? next : undefined,
      holdAt: undefined,
    })
  }

  function openAdd() {
    const start = Math.max(0, Math.min(duration - minSegment, Math.round(at)))
    const end = Math.min(duration, start + 2 * SECOND)
    setFromSec((start / SECOND).toFixed(2))
    setToSec((end / SECOND).toFixed(2))
    setErr(false)
    setAdding(true)
  }

  function confirmAdd() {
    const start = Math.round(Number(fromSec) * SECOND)
    const end = Math.round(Number(toSec) * SECOND)
    const next = addSegment(clip, start, end, duration, 0)
    if (!next) {
      setErr(true)
      return
    }
    setErr(false)
    setAdding(false)
    commit(next)
    seek(start)
  }

  const transitionLabels: Record<JoinTransition, string> = {
    none: t('Corte', 'Cut'),
    flash: 'Flash',
    zoom: 'Zoom',
    whip: 'Whip',
  }
  const joinSoundLabels: Record<JoinSound, string> = {
    off: t('Sin SFX', 'No SFX'),
    tap: t('Toque', 'Tap'),
    ding: 'Ding',
    chime: t('Campanilla', 'Chime'),
    whoosh: 'Whoosh',
    hit: t('Golpe', 'Hit'),
    air: t('Aire', 'Air'),
    pop: 'Pop',
    riser: 'Riser',
    rewind: 'Rewind',
    boom: 'Boom',
    glitch: 'Glitch',
  }
  return (
    <div className="segments-panel">
      <div className="row seg-actions">
        <button
          className="seg-split"
          disabled={!canSplit}
          onClick={() => commit(splitSegment(clip, at))}
          title={t('Dividir en el cabezal', 'Split at playhead')}
        >
          <Scissors />
          {t('Dividir aquí', 'Split here')}
        </button>
        <button
          className="seg-add"
          disabled={segs.length >= maxSegments}
          onClick={openAdd}
          title={t('Añadir tramo de adelanto o escena', 'Add teaser or extra segment')}
        >
          <Plus />
          {t('Añadir tramo', 'Add segment')}
        </button>
        <button
          className="seg-tighten"
          disabled={tightening || dirty}
          onClick={() => void scanPauses()}
          title={
            dirty
              ? t('Guarda antes de buscar silencios', 'Save before scanning pauses')
              : t('Proponer cortes de pausas muertas', 'Propose dead-air pause cuts')
          }
        >
          <Sparkles />
          {tightening ? t('Analizando…', 'Scanning…') : t('Quitar silencios', 'Tighten pauses')}
        </button>
        {!multi && (
          <select
            className="seg-select"
            aria-label={t('Velocidad del clip', 'Clip speed')}
            value={segmentSpeed(segs[0])}
            onChange={(e) => commit(setSegmentSpeed(clip, 0, Number(e.target.value), duration))}
          >
            {speedPresets.map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        )}
        {(multi || hasSpeedChanges(clip)) && (
          <button
            className="seg-reset"
            onClick={() => {
              const bounds = clipBounds(segs)
              change({ ...bounds, segments: undefined, holdAt: undefined })
            }}
            title={t('Volver a un solo corte continuo a 1×', 'Reset to a single 1× cut')}
          >
            <Unlink2 />
            {t('Un corte', 'Single cut')}
          </button>
        )}
      </div>
      {tightenNote && <small className="seg-note">{tightenNote}</small>}
      {proposal && (
        <div className="seg-proposal">
          <small>
            {proposal.removed.length}{' '}
            {proposal.removed.length === 1 ? t('pausa', 'pause') : t('pausas', 'pauses')} · −
            {(proposal.savedUs / SECOND).toFixed(1)} s
          </small>
          <div className="row">
            <button
              className="primary"
              onClick={() => {
                commit(proposal.segments)
                setProposal(null)
              }}
            >
              {t('Aplicar cortes', 'Apply cuts')}
            </button>
            <button onClick={() => setProposal(null)}>{t('Descartar', 'Dismiss')}</button>
          </div>
        </div>
      )}
      {adding && (
        <div className="seg-form">
          <div className="bounds">
            <label>
              {t('Origen inicio (s)', 'Source in (s)')}
              <input
                type="number"
                step="0.1"
                value={fromSec}
                onChange={(e) => setFromSec(e.target.value)}
              />
            </label>
            <label>
              {t('Origen fin (s)', 'Source out (s)')}
              <input
                type="number"
                step="0.1"
                value={toSec}
                onChange={(e) => setToSec(e.target.value)}
              />
            </label>
          </div>
          {err && (
            <small role="alert">
              {t(
                'El tramo debe durar al menos 0,2 s y no solaparse con otro tramo.',
                'Segment must be at least 0.2 s and not overlap an existing segment.',
              )}
            </small>
          )}
          <div className="row">
            <button className="primary" onClick={confirmAdd}>
              {t('Insertar al inicio', 'Insert at start')}
            </button>
            <button onClick={() => setAdding(false)}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </div>
      )}
      {multi && (
        <div className="seg-list">
          {segs.map((s, i) => (
            <div key={s.start + '-' + s.end} className="seg-entry">
              <div className={'row seg-row' + (at >= s.start && at < s.end ? ' active' : '')}>
                <button
                  className="seg-jump"
                  onClick={() => seek(s.start)}
                  title={t('Saltar al tramo', 'Jump to segment')}
                >
                  <b>{i + 1}</b>
                  <span>
                    {clock(s.outStart, true)}–{clock(s.outEnd, true)}
                  </span>
                  <small>
                    ← {clock(s.start, true)}–{clock(s.end, true)}
                  </small>
                </button>
                <div className="seg-controls">
                  <select
                    className="seg-select"
                    aria-label={t('Velocidad tramo', 'Segment speed') + ' ' + (i + 1)}
                    value={segmentSpeed(s)}
                    onChange={(e) =>
                      commit(setSegmentSpeed(clip, i, Number(e.target.value), duration))
                    }
                  >
                    {speedPresets.map((v) => (
                      <option key={v} value={v}>
                        {v}×
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={i === 0}
                    aria-label={t('Subir tramo', 'Move segment up') + ' ' + (i + 1)}
                    onClick={() => commit(moveSegment(clip, i, -1))}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    disabled={i === segs.length - 1}
                    aria-label={t('Bajar tramo', 'Move segment down') + ' ' + (i + 1)}
                    onClick={() => commit(moveSegment(clip, i, 1))}
                  >
                    <ArrowDown />
                  </button>
                  <button
                    disabled={!removeSegment(clip, i, duration)}
                    aria-label={t('Quitar tramo', 'Remove segment') + ' ' + (i + 1)}
                    onClick={() => commit(removeSegment(clip, i, duration))}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
              {i < segs.length - 1 && (
                <div className="row seg-join-row">
                  <button className="seg-join" onClick={() => playJoin(i)}>
                    <Play />
                    {t('Unión', 'Join')} {i + 1}→{i + 2} ({clock(s.outEnd, true)})
                  </button>
                  <select
                    className="seg-select"
                    aria-label={
                      t('Transición unión', 'Join transition') + ' ' + (i + 1) + '→' + (i + 2)
                    }
                    value={s.joinTransition ?? 'none'}
                    onChange={(e) =>
                      commit(
                        setSegmentJoin(clip, i, {
                          joinTransition: e.target.value as JoinTransition,
                        }),
                      )
                    }
                  >
                    {joinTransitions.map((kind) => (
                      <option key={kind} value={kind}>
                        {transitionLabels[kind]}
                      </option>
                    ))}
                  </select>
                  <select
                    className="seg-select"
                    aria-label={t('Sonido unión', 'Join sound') + ' ' + (i + 1) + '→' + (i + 2)}
                    value={s.joinSound ?? 'off'}
                    onChange={(e) =>
                      commit(setSegmentJoin(clip, i, { joinSound: e.target.value as JoinSound }))
                    }
                  >
                    {joinSounds.map((kind) => (
                      <option key={kind} value={kind}>
                        {joinSoundLabels[kind]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
