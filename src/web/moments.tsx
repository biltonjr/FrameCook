import { useRef, useState } from 'react'
import { Search, LoaderCircle, Clapperboard, RotateCcw } from 'lucide-react'
import { clock, SECOND } from '../time.ts'
import type { Project } from '../model.ts'
import type { Moment, RejectedDuplicate, Signal } from '../moments.ts'
import type { Translate } from './timeline.tsx'
import './moments.css'

type Draft = Moment & { selected: boolean; title: string; hook: string }
export function Moments({
  p,
  t,
  api,
  open,
  busy,
  lock,
}: {
  p: Project
  t: Translate
  api: (path: string, method?: string, data?: unknown) => Promise<any>
  open: (p: Project) => void
  busy: boolean
  lock: (v: boolean) => void
}) {
  const [focus, filter] = useState('')
  const [limit, count] = useState(8)
  const [skip, exclude] = useState(false)
  const [combine, setMultimodal] = useState(false)
  const multimodal = combine || !p.cues.length
  const [coverage, setCoverage] = useState<{ videoUs: number; audioUs: number }>()
  const [list, set] = useState<Draft[]>()
  const [duplicates, setDuplicates] = useState<RejectedDuplicate[]>([])
  const [index, select] = useState(0)
  const [name, rename] = useState(p.name.slice(0, 90) + t(' · Selección', ' · Selection'))
  const [frame, track] = useState(false)
  const [zoom, accent] = useState(false)
  const [render, queue] = useState(false)
  const [status, message] = useState('')
  const [error, warn] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const path = 'projects/' + p.id
  const selected = list?.filter((v) => v.selected) ?? []
  const current = list?.[index]
  const labels: Record<Signal, string> = {
    question: t('Pregunta', 'Question'),
    example: t('Ejemplo', 'Example'),
    contrast: t('Contraste', 'Contrast'),
    pause: t('Tras una pausa', 'After a pause'),
    topic: t('Tema', 'Topic'),
    estimate: t('Revisar límites', 'Check boundaries'),
    scene_cut: t('Cambio de plano', 'Scene cut'),
    visual_activity: t('Actividad visual', 'Visual motion'),
    audio_peak: t('Energía de audio', 'Audio energy'),
  }
  function patch(i: number, next: Partial<Draft>) {
    set((old) => old?.map((v, k) => (k === i ? { ...v, ...next } : v)))
  }
  function move(i: number) {
    const v = video.current
    if (v && list) {
      v.pause()
      v.currentTime = list[i].start / SECOND
    }
    select(i)
  }
  async function run(creating: boolean) {
    if (busy) return
    video.current?.pause()
    warn('')
    message(
      creating
        ? frame
          ? t('Analizando planos…', 'Analyzing shots…')
          : t('Creando proyecto…', 'Creating project…')
        : multimodal
          ? t('Analizando imagen y audio…', 'Scanning video and audio…')
          : t('Buscando en la transcripción…', 'Searching the transcript…'),
    )
    lock(true)
    try {
      if (creating) {
        const result = await api(path + '/produce', 'POST', {
          version: p.version,
          name,
          render,
          autoFrame: frame,
          allowUncaptioned: selected.some((v) => v.uncaptioned),
          autoZoom: zoom,
          clips: selected.map(({ start, end, title, hook }) => ({
            start,
            end,
            title,
            hook,
            hookMotion: 'rise',
          })),
        })
        open(await api('projects/' + result.id))
      } else {
        const res = await api(path + '/scout', 'POST', {
          version: p.version,
          focus: p.cues.length ? focus : '',
          limit,
          exclude: skip,
          multimodal,
        })
        select(0)
        setCoverage(res.coverage)
        setDuplicates(res.rejectedDuplicates ?? [])
        set(
          res.moments.map((v: Moment) => {
            const opening = v.uncaptioned
              ? t('Acción sin subtítulos', 'Uncaptioned action') + ' · ' + clock(v.start)
              : v.text.split(/(?<=[.!?])\s+/)[0]
            const title =
              opening.length > 72 ? opening.slice(0, 69).replace(/\s+\S*$/, '') + '…' : opening
            return { ...v, selected: false, title, hook: '' }
          }),
        )
      }
    } catch (e) {
      const errors: Record<string, string> = {
        VISION_MISSING: t(
          'Instala el análisis de planos o desactiva el encuadre automático.',
          'Install shot analysis or disable automatic framing.',
        ),
        VISION_BUSY: t('Hay otro análisis en curso.', 'Another scan is running.'),
        CONFLICT: t('El proyecto cambió. Vuelve a abrirlo.', 'The project changed. Reopen it.'),
        EMPTY_TRANSCRIPT: t('Importa primero una transcripción.', 'Import a transcript first.'),
        REPEATED_CUT: t(
          'Dos fragmentos repiten el mismo texto.',
          'Two clips repeat the same text.',
        ),
        SCAN_FAILED: t(
          'Falló el análisis. Prueba sin encuadre automático.',
          'Scan failed. Try without automatic framing.',
        ),
      }
      warn(
        errors[(e as Error).message] ??
          t(
            'No se pudo completar la operación. Revisa los campos y el archivo local.',
            'Could not finish. Check the fields and local file.',
          ),
      )
    } finally {
      lock(false)
      message('')
    }
  }
  return (
    <div className="moments">
      <form
        className="finder"
        onSubmit={(e) => {
          e.preventDefault()
          if (
            list?.some((v) => v.selected || v.hook) &&
            !confirm(
              t(
                '¿Reemplazar esta selección con otra búsqueda?',
                'Replace this selection with a new search?',
              ),
            )
          )
            return
          void run(false)
        }}
      >
        <label>
          {t('Tema o frase', 'Topic or phrase')}
          <input
            type="search"
            disabled={!p.cues.length}
            placeholder={t('Toda la entrevista', 'Entire interview')}
            maxLength={100}
            value={focus}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        <label>
          {t('Máximo', 'Limit')}
          <input
            type="number"
            min={1}
            max={20}
            required
            value={limit || ''}
            onChange={(e) => count(Number(e.target.value))}
          />
        </label>
        <button className="primary" disabled={busy}>
          <Search />
          {t('Buscar', 'Search')}
        </button>
      </form>
      <label className="moment-check">
        <input type="checkbox" checked={skip} onChange={(e) => exclude(e.target.checked)} />
        {t('Omitir partes ya usadas en este proyecto', 'Skip ranges already used in this project')}
      </label>
      <label className="moment-check">
        <input
          type="checkbox"
          checked={multimodal}
          disabled={!p.cues.length}
          onChange={(e) => setMultimodal(e.target.checked)}
        />
        {t(
          'Combinar cambios de plano, movimiento visual y audio',
          'Combine scene cuts, visual motion and audio energy',
        )}
      </label>
      {coverage && (
        <small>
          {t('Analizado', 'Scanned')} · {t('Vídeo', 'Video')} {clock(coverage.videoUs)} · Audio{' '}
          {clock(coverage.audioUs)}
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {status && (
        <div role="status" className="row">
          <LoaderCircle className="spin" />
          {status}
        </div>
      )}
      {!list && (
        <div className="scope">
          <h3>
            {clock(p.duration)} · {p.cues.length} {t('frases', 'cues')}
          </h3>
          <p>
            {t(
              'Busca frases en los subtítulos o deja el tema vacío para encontrar también escenas de acción sin transcripción con el análisis de imagen y audio.',
              'Search captions for a phrase or leave the topic blank to also find uncaptioned action with video and audio analysis.',
            )}
          </p>
          {p.campaign && (
            <p>
              {p.campaign.name} · {p.campaign.minSeconds} – {p.campaign.maxSeconds} s
            </p>
          )}
        </div>
      )}
      {list && !list.length && (
        <p className="scope">
          {t(
            'Sin coincidencias. Prueba una frase más corta o revisa los límites de duración de la campaña.',
            'No matches. Try a shorter phrase or check campaign duration limits.',
          )}
        </p>
      )}
      {list && current && (
        <>
          <div className="moment-grid">
            <div>
              <div className="row">
                <h3>
                  {t('Sugerencias', 'Suggestions')} ({list.length})
                </h3>
                <button
                  disabled={busy}
                  onClick={() =>
                    set(list.map((v) => ({ ...v, selected: selected.length !== list.length })))
                  }
                >
                  {selected.length === list.length
                    ? t('Limpiar', 'Clear')
                    : t('Elegir todas', 'Select all')}
                </button>
              </div>
              <div className="passages">
                {list.map((v, k) => (
                  <div key={v.start} className={'row passage' + (index === k ? ' is-current' : '')}>
                    <input
                      type="checkbox"
                      disabled={busy}
                      aria-label={t('Incluir', 'Include') + ' ' + (k + 1)}
                      checked={v.selected}
                      onChange={(e) => patch(k, { selected: e.target.checked })}
                    />
                    <button aria-pressed={index === k} onClick={() => move(k)}>
                      <time>
                        {clock(v.start)} – {clock(v.end)} ·{' '}
                        {((v.end - v.start) / SECOND).toFixed(1)} s
                      </time>
                      <span>{v.title}</span>
                      <small>{v.signals.map((s) => labels[s]).join(' · ')}</small>
                      {!!v.overlaps.length && (
                        <strong>
                          {t('Coincide con', 'Overlaps')} {v.overlaps.map((i) => i + 1).join(', ')}
                        </strong>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="audition">
              <video
                key={list[0].start + '-' + list.length}
                src={'/api/projects/' + p.id + '/video'}
                controls
                playsInline
                ref={video}
                preload="metadata"
                onLoadedMetadata={(e) => {
                  e.currentTarget.currentTime = current.start / SECOND
                }}
                onPlay={(e) => {
                  const v = e.currentTarget
                  if (
                    v.currentTime >= current.end / SECOND ||
                    v.currentTime < current.start / SECOND - 0.05
                  )
                    v.currentTime = current.start / SECOND
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget
                  if (v.currentTime >= current.end / SECOND && !v.paused) v.pause()
                }}
              />
              <button
                onClick={() => {
                  move(index)
                  void video.current
                    ?.play()
                    .catch(() => warn(t('No se pudo reproducir.', 'Playback failed.')))
                }}
              >
                <RotateCcw />
                {t('Reproducir corte', 'Play cut')}
              </button>
              <div className="passage-text" key={current.start}>
                <details>
                  <summary>{t('Antes del corte', 'Before the cut')}</summary>
                  <p>{current.before || '—'}</p>
                </details>
                <p>
                  {current.uncaptioned
                    ? t(
                        'Tramo sin subtítulos. Revisa la acción y comprueba si falta diálogo antes de publicarlo.',
                        'Uncaptioned passage. Review the action and check for missing dialogue before publishing.',
                      )
                    : current.text}
                </p>
                {current.payoff && (
                  <p className="payoff">
                    <b>{t('Remate', 'Payoff')}:</b> {current.payoff}
                  </p>
                )}
                <details>
                  <summary>{t('Después del corte', 'After the cut')}</summary>
                  <p>{current.after || '—'}</p>
                </details>
              </div>
              {!!duplicates.length && (
                <details className="duplicates">
                  <summary>
                    {t('Descartados por idea repetida', 'Filtered duplicate ideas')} (
                    {duplicates.length})
                  </summary>
                  {duplicates.map((d) => (
                    <small key={d.start}>
                      {clock(d.start)}–{clock(d.end)} · {d.payoff}
                    </small>
                  ))}
                </details>
              )}
              <label>
                {t('Nombre del clip', 'Clip name')}
                <input
                  value={current.title}
                  disabled={busy}
                  maxLength={120}
                  onChange={(e) => patch(index, { title: e.target.value })}
                />
              </label>
              <label>
                {t('Cartel inicial', 'Opening title')}
                <input
                  value={current.hook}
                  disabled={busy}
                  maxLength={80}
                  placeholder={t('Opcional para el borrador', 'Optional for drafts')}
                  onChange={(e) => patch(index, { hook: e.target.value })}
                />
              </label>
              <label className="moment-check">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={current.selected}
                  onChange={(e) => patch(index, { selected: e.target.checked })}
                />
                {t('Incluir en el nuevo proyecto', 'Include in new project')}
              </label>
            </div>
          </div>
          <div className="production">
            <label>
              {t('Proyecto nuevo', 'New project')}
              <input
                required
                disabled={busy}
                maxLength={120}
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <div className="row">
              <label className="moment-check">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={frame}
                  onChange={(e) => track(e.target.checked)}
                />
                {t('Encuadre automático', 'Auto frame')}
              </label>
              <label className="moment-check">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={zoom}
                  onChange={(e) => accent(e.target.checked)}
                />
                {t('Zoom sugerido', 'Suggested zoom')}
              </label>
              <label className="moment-check">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={render}
                  onChange={(e) => queue(e.target.checked)}
                />
                {t('Exportar MP4', 'Export MP4')}
              </label>
            </div>
            <button
              className="primary"
              disabled={
                busy || !name.trim() || !selected.length || selected.some((v) => !v.title.trim())
              }
              onClick={() => run(true)}
            >
              <Clapperboard />
              {t('Crear proyecto', 'Create project')} ({selected.length})
            </button>
          </div>
        </>
      )}
    </div>
  )
}
