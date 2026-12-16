import { useState } from 'react'
import { AudioLines, Pencil, Play, Undo2 } from 'lucide-react'
import { maxAudioClips, validSourceAudio, type SourceAudio } from '../audio.ts'
import type { Edit, Project } from '../model.ts'
import { clipDuration } from '../segments.ts'
import { SECOND, clock } from '../time.ts'
import type { Translate } from './timeline.tsx'

export type RangeFields = { start: string; end: string }
export const rangeFields = (start: number, end: number) => ({
  start: String(start / SECOND),
  end: String(end / SECOND),
})
export const readSeconds = (s: string) => (s.trim() ? Math.round(Number(s) * SECOND) : NaN)

export function SourceRange({
  value,
  onChange,
  t,
}: {
  value: RangeFields
  onChange: (v: RangeFields) => void
  t: Translate
}) {
  return (
    <div className="layers-grid">
      {(['start', 'end'] as const).map((k) => (
        <label key={k}>
          {k === 'start' ? t('Desde (s)', 'From (s)') : t('Hasta (s)', 'To (s)')}
          <input
            type="number"
            step="0.001"
            min="0"
            value={value[k]}
            onChange={(e) => onChange({ ...value, [k]: e.target.value })}
          />
        </label>
      ))}
    </div>
  )
}

export function SourceAudioPanel({
  clip,
  p,
  t,
  outAt,
  at,
  change,
  replay,
  original,
}: {
  clip: Edit
  p: Project
  t: Translate
  outAt: number
  at: number
  change: (patch: Partial<Edit>) => void
  replay: (start: number, end: number) => void
  original: (start: number, end: number) => void
}) {
  const items = clip.sourceAudio ?? []
  const [draft, set] = useState<{ index: number; at: string; range: RangeFields }>()
  const length = clipDuration(clip)
  const [search, query] = useState('')
  const cue = p.cues.find((c) => c.start <= at && at < c.end)
  const line = draft && {
    at: readSeconds(draft.at),
    start: readSeconds(draft.range.start),
    end: readSeconds(draft.range.end),
  }
  const rest = items.filter((_, i) => i !== draft?.index)
  const next = line ? [...rest, line].sort((a, b) => a.at - b.at) : []
  const valid = !!line && validSourceAudio(next, p.duration, length)
  function edit(index: number, item: SourceAudio) {
    query('')
    set({ index, at: String(item.at / SECOND), range: rangeFields(item.start, item.end) })
  }
  function apply(ranges: SourceAudio[]) {
    change({ sourceAudio: ranges.length ? ranges : undefined })
    set(undefined)
  }
  return (
    <section className="audioclips-panel source-audio">
      <details>
        <summary>
          <AudioLines />
          {t('Audio del original', 'Source dialogue')}
          {items.length > 0 && <small> ({items.length})</small>}
        </summary>
        <small className="hint">
          {t(
            'Elige una frase del vídeo. Reemplaza el sonido y los subtítulos del tramo. Al terminar vuelve el audio sincronizado.',
            'Choose a line from the recording. It replaces sound and captions for that interval, then linked audio resumes.',
          )}
        </small>
        {items.map(({ at, start, end }, i) => (
          <div key={at} className="seg-entry">
            <b>
              {t('Montaje', 'Output')} · {clock(at, true)} – {clock(at + end - start, true)}
            </b>
            <small>
              {t('Original', 'Source')} · {clock(start, true)} – {clock(end, true)}
            </small>
            <div className="row seg-actions">
              <button
                title={t('Escuchar montaje', 'Play edit')}
                onClick={() => replay(Math.max(0, at - 350000), at + end - start + 500000)}
              >
                <Play />
              </button>
              <button title={t('Editar tramo', 'Edit range')} onClick={() => edit(i, items[i])}>
                <Pencil />
              </button>
              <button onClick={() => apply(items.filter((_, j) => i !== j))}>
                <Undo2 />
                {t('Resincronizar', 'Relink')}
              </button>
            </div>
          </div>
        ))}
        {!draft ? (
          <button
            className="layers-add"
            disabled={items.length >= maxAudioClips}
            onClick={() => {
              const start = cue?.start ?? at
              edit(-1, {
                at: outAt,
                start,
                end: cue?.end ?? Math.min(p.duration, start + 2 * SECOND, start + length - outAt),
              })
            }}
          >
            {t('Reemplazar desde el cabezal', 'Replace at playhead')}
          </button>
        ) : (
          <div className="seg-form">
            <label>
              {t('Inicio en el montaje (s)', 'Output start (s)')}
              <input
                type="number"
                step="0.001"
                min="0"
                value={draft.at}
                onChange={(e) => set({ ...draft, at: e.target.value })}
              />
            </label>
            <b>{t('Audio de origen', 'Source audio')}</b>
            {!!p.cues.length && (
              <label>
                {t('Buscar una frase', 'Find a line')}
                <input type="search" value={search} onChange={(e) => query(e.target.value)} />
              </label>
            )}
            {search.trim() &&
              p.cues
                .filter((c) => c.text.toLowerCase().includes(search.trim().toLowerCase()))
                .slice(0, 6)
                .map((c) => (
                  <button
                    className="layer-jump"
                    key={c.start}
                    onClick={() => {
                      set({ ...draft, range: rangeFields(c.start, c.end) })
                      query('')
                    }}
                  >
                    <time>{clock(c.start)}</time>
                    <span>{c.text}</span>
                  </button>
                ))}
            <SourceRange t={t} value={draft.range} onChange={(range) => set({ ...draft, range })} />
            {line && line.start >= 0 && line.end > line.start && line.end <= p.duration && (
              <button
                className="layers-add"
                onClick={() =>
                  original(
                    Math.max(0, line.start - 500000),
                    Math.min(p.duration, line.end + 500000),
                  )
                }
              >
                {t('Escuchar en contexto', 'Listen in context')}
              </button>
            )}
            {!valid && (
              <small role="alert">
                {t(
                  'Usa al menos 0,05 s, sin solapar tramos ni salir del original o del montaje.',
                  'Use at least 0.05 s within both timelines, without overlapping ranges.',
                )}
              </small>
            )}
            <div className="row seg-actions">
              <button onClick={() => set(undefined)}>{t('Cancelar', 'Cancel')}</button>
              <button className="primary" disabled={!valid} onClick={() => apply(next)}>
                {t('Aplicar audio', 'Apply audio')}
              </button>
            </div>
          </div>
        )}
      </details>
    </section>
  )
}
