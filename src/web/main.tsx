import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownToLine,
  FolderOpen,
  Plus,
  Upload,
  X,
  Check,
  Save,
  ChevronDown,
  Video,
  ListVideo,
  ClipboardList,
  LoaderCircle,
  Film,
  RefreshCw,
} from 'lucide-react'
import type { Job, Project, Summary } from '../model.ts'
import { clock } from '../time.ts'
import { Batch } from './batch.tsx'
import { Editor } from './editor.tsx'
import '@fontsource-variable/manrope'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'
import './timeline.css'
import { MontageEditor } from './montage.tsx'

async function api(path: string, method = 'GET', body?: unknown) {
  const form = body instanceof FormData
  const response = await fetch('/api/' + path, {
    method,
    headers: form ? {} : { 'Content-Type': 'application/json' },
    body: form ? body : JSON.stringify(body),
  })
  const json = await response.json()
  if (!response.ok) throw Error(json.error)
  return json
}
function App() {
  const [lang, changeLang] = useState(localStorage.getItem('lang') ?? 'es')
  const t = (es: string, en: string) => (lang === 'es' ? es : en)
  const [projects, list] = useState<Summary[]>([])
  const [p, load] = useState<Project>()
  const [idx, choose] = useState(0)
  const [dirty, mark] = useState(false)
  const [busy, lock] = useState(false)
  const [error, warn] = useState('')
  const [jobs, queue] = useState<Job[]>([])
  const [panel, open] = useState('')
  const [ready, init] = useState(false)
  const [online, status] = useState(false)
  const [stale, conflict] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const booting = useRef(false)
  const jobsSeq = useRef(0)
  const active = useRef({ p, dirty, busy })
  active.current = { p, dirty, busy }
  function show(project: Project, index = 0) {
    active.current = { ...active.current, p: project, dirty: false }
    load(project)
    choose(Math.min(index, project.clips.length - 1))
    mark(false)
    conflict(false)
    open('')
    warn('')
    localStorage.setItem('last', project.id)
  }
  const loadJobs = useCallback(async () => {
    const seq = ++jobsSeq.current
    const current: Job[] = await api('jobs')
    if (seq === jobsSeq.current) queue(current)
  }, [])
  const refresh = useCallback(async (id?: string) => {
    if (!id) {
      if (booting.current) return
      booting.current = true
      try {
        const all: Summary[] = await api('projects')
        list(all)
        const next = all.find((x) => x.id === localStorage.getItem('last')) ?? all[0]
        if (next && !active.current.p) {
          const loaded: Project = await api('projects/' + next.id)
          if (!active.current.p) show(loaded)
        }
        init(true)
      } finally {
        booting.current = false
      }
      return
    }
    const all: Summary[] = await api('projects')
    list(all)
    const state = active.current
    if (
      state.p?.id === id &&
      !state.busy &&
      all.some((x) => x.id === id && x.version > state.p!.version)
    ) {
      const newer: Project = await api('projects/' + id)
      if (active.current.p?.id !== id || active.current.busy) return
      if (active.current.dirty) conflict(true)
      else {
        load(newer)
        choose((i) => Math.min(i, newer.clips.length - 1))
      }
    }
  }, [])
  useEffect(() => {
    refresh().catch(() => warn('OFFLINE'))
    const events = new EventSource('/api/events')
    events.onopen = () => {
      status(true)
      loadJobs().catch(() => status(false))
      if (active.current.p?.id) refresh(active.current.p.id).catch(() => warn('OFFLINE'))
      else if (!booting.current) refresh().catch(() => warn('OFFLINE'))
    }
    events.onerror = () => status(false)
    events.onmessage = async (e) => {
      try {
        if (e.data === 'jobs') await loadJobs()
        else await refresh(e.data.split(' ')[1])
      } catch {
        status(false)
      }
    }
    return () => events.close()
  }, [refresh, loadJobs])
  useEffect(() => {
    document.documentElement.lang = lang
    localStorage.setItem('lang', lang)
  }, [lang])
  useEffect(() => {
    function prevent(e: BeforeUnloadEvent) {
      e.preventDefault()
    }
    if (dirty) window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [dirty])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.batch[aria-busy="true"]')) open('')
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  const errors: Record<string, string> = {
    OFFLINE: t(
      'No hay conexión con el servicio local. Recarga la página.',
      'Local service unavailable. Reload the page.',
    ),
    WRONG_SOURCE: t(
      'Este plan pertenece a otro proyecto.',
      'This plan belongs to another project.',
    ),
    BAD_PLAN: t(
      'Elige un plan JSON válido de hasta 10 MB.',
      'Choose a valid JSON plan up to 10 MB.',
    ),
    MISSING_DIRECTION: t(
      'El plan necesita una dirección editorial por clip.',
      'Each clip needs editorial direction.',
    ),
    QUOTE_MISMATCH: t(
      'Una cita falta o se repite. Revisa el texto y el índice de frase.',
      'Missing or ambiguous quote. Check the text and cue index.',
    ),
    UNORDERED_STEPS: t(
      'Ordena los pasos por tiempo de aparición.',
      'Sort the steps by spoken time.',
    ),
    OUTSIDE_CUT: t('Hay una cita fuera del corte.', 'A quote falls outside the cut.'),
    INVALID_INSERT_RANGE: t(
      'Comprueba el archivo de apoyo y su duración.',
      'Check the insert and its duration.',
    ),
    EFFECT_CONFLICT: t(
      'Hay efectos incompatibles. Revisa los tiempos y los ajustes del clip.',
      'Conflicting effects. Check timing and clip settings.',
    ),
    INVALID_MEDIA: t(
      'Usa un MP4 H.264 o un video WebM compatible.',
      'Choose an H.264 MP4 or a compatible WebM video.',
    ),
    CONFLICT: t(
      'Hay cambios más recientes. Recarga para revisarlos.',
      'A newer version is available. Reload to review it.',
    ),
    INVALID_RANGE: t(
      'El clip debe durar al menos medio segundo.',
      'Clips must be at least half a second long.',
    ),
    LOW_SPACE: t('Se necesitan más de 5 GiB libres.', 'More than 5 GiB of free space required.'),
    LIMIT_FILE_SIZE: t(
      'No hay espacio suficiente para este archivo.',
      'Insufficient space for this file.',
    ),
    INVALID_LEAD: t('Revisa las frases del gancho hablado.', 'Check the spoken opening selection.'),
    LEAD_BUSY: t('Ya se está montando otra copia.', 'Another copy is being assembled.'),
    NO_AUDIO: t('El video no contiene audio.', 'The video has no audio.'),
    TOO_MANY_SHOTS: t('Reduce la cantidad de planos.', 'Reduce the number of shots.'),
    INVALID_MUSIC_RANGE: t(
      'Revisa el recorte y la pista de música.',
      'Check the music track and trim.',
    ),
    MUSIC_LENGTH: t(
      'La mezcla admite clips de hasta 5 minutos.',
      'Music accepts clips up to 5 minutes.',
    ),
    INVALID_DATA: t('Revisa los campos vacíos y la duración.', 'Check empty fields and duration.'),
    EMPTY_TRANSCRIPT: t(
      'No hay frases dentro de este intervalo.',
      'There are no cues in this interval.',
    ),
    INVALID_SUBTITLES: t(
      'Revisa el formato del archivo SRT o VTT.',
      'Check the SRT or WebVTT format.',
    ),
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return
    lock(true)
    warn('')
    try {
      await fn()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      lock(false)
    }
  }
  const discard = () =>
    !dirty || confirm(t('¿Descartar los cambios sin guardar?', 'Discard unsaved changes?'))
  function importVideo(video?: File) {
    if (!video || !discard()) return
    void run(async () => {
      const data = new FormData()
      data.append('video', video)
      const result = await api('projects', 'POST', data)
      show(result)
      list(await api('projects'))
    })
  }
  async function save() {
    if (!p || !dirty) return p!
    const saved = await api('projects/' + p.id, 'PATCH', {
      version: p.version,
      clips: p.clips,
      cues: p.cues,
    })
    show(saved, idx)
    return saved as Project
  }
  const count = jobs.filter((j) => ['running', 'waiting'].includes(j.status)).length
  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        importVideo(e.dataTransfer.files[0])
      }}
    >
      <input
        ref={file}
        type="file"
        hidden
        accept=".mp4,.webm,.mov"
        onChange={(e) => {
          importVideo(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <header>
        <div className="brand">
          <img src="/mark.svg" alt="" />
          FrameCook
        </div>
        <button className="project" onClick={() => open('projects')}>
          <FolderOpen />
          <span>{p?.name ?? t('Proyectos', 'Projects')}</span>
          <ChevronDown />
        </button>
        <div className="spacer" />
        {busy && <LoaderCircle className="spin" />}
        <button className="lang" onClick={() => changeLang(lang === 'es' ? 'en' : 'es')}>
          {lang === 'es' ? 'EN' : 'ES'}
        </button>
        {p && (
          <>
            <button
              className="batch-open"
              disabled={busy || !online}
              title={
                dirty
                  ? t('Guardar y revisar lote', 'Save and review batch')
                  : t('Campaña y lote', 'Campaign and batch')
              }
              onClick={() =>
                run(async () => {
                  document.querySelector<HTMLVideoElement>('.monitor video')?.pause()
                  await save()
                  open('batch')
                })
              }
            >
              <ClipboardList />
              <span>{t('Lote', 'Batch')}</span>
            </button>
            <button
              className="save"
              title={dirty ? t('Guardar', 'Save') : t('Guardado', 'Saved')}
              disabled={!dirty || busy}
              onClick={() =>
                run(async () => {
                  await save()
                })
              }
            >
              {dirty ? <Save /> : <Check />}
              <span>{dirty ? t('Guardar', 'Save') : t('Guardado', 'Saved')}</span>
            </button>
            <button
              className="exports"
              title={t('Exportaciones', 'Exports')}
              onClick={() => {
                open('exports')
                loadJobs().catch(() => {})
              }}
            >
              <ListVideo />
              {count > 0 && count}
            </button>
            <button
              className="primary"
              disabled={busy || !online}
              onClick={() =>
                run(async () => {
                  const saved = await save()
                  await api('projects/' + saved.id + '/render', 'POST', {
                    version: saved.version,
                    index: idx,
                  })
                  await loadJobs()
                  open('exports')
                })
              }
            >
              <ArrowDownToLine />
              {t('Exportar', 'Export')}
            </button>
          </>
        )}
      </header>
      {(error || stale || (!online && ready)) && (
        <div className="alert" role="alert">
          {errors[error || (stale ? 'CONFLICT' : 'OFFLINE')] ??
            t('No se pudo completar la solicitud.', 'Request failed.')}{' '}
          {error}
          <button
            onClick={() => {
              warn('')
              if (stale && discard()) location.reload()
            }}
          >
            {stale ? <RefreshCw /> : <X />}
          </button>
        </div>
      )}
      {p ? (
        <fieldset disabled={busy}>
          <Editor
            key={p.id}
            {...{ p, idx, choose, t, dirty }}
            importPlan={(file) =>
              run(async () => {
                if (dirty) throw Error('CONFLICT')
                let plan: unknown
                try {
                  if (file.size > 10 * 1024 * 1024) throw Error()
                  plan = JSON.parse(await file.text())
                } catch {
                  throw Error('BAD_PLAN')
                }
                const result = await api('projects/' + p.id + '/direct', 'POST', plan)
                show(await api('projects/' + result.id))
                list(await api('projects'))
              })
            }
            update={(next) => {
              load(next)
              mark(true)
            }}
            makeLead={(first, last) =>
              run(async () => {
                const saved = await save()
                const result = await api('projects/' + saved.id + '/lead', 'POST', {
                  version: saved.version,
                  index: idx,
                  first,
                  last,
                })
                show(result)
                list(await api('projects'))
              })
            }
            importTrack={(caption, offset) =>
              run(async () => {
                const saved = await save()
                const result = await api('projects/' + saved.id + '/captions', 'POST', {
                  version: saved.version,
                  text: await caption.text(),
                  offset,
                })
                show(result, idx)
              })
            }
          />
        </fieldset>
      ) : (
        ready && (
          <main className="landing">
            <div className="art">
              <div />
              <div>
                <img src="/mark.svg" alt="" />
              </div>
              <div />
            </div>
            <h1>{t('Tu primer corte', 'Your first cut')}</h1>
            <p>
              {t(
                'Arrastra un video aquí o elige uno de tu equipo.',
                'Drop a video here or choose one on your device.',
              )}
            </p>
            <button className="primary" disabled={busy} onClick={() => file.current?.click()}>
              <Upload />
              {busy ? t('Importando…', 'Importing…') : t('Importar video', 'Import video')}
            </button>
            <small>MP4 · WebM · {t('Procesamiento local', 'Local processing')}</small>
          </main>
        )
      )}
      {panel === 'batch' && p ? (
        <Batch
          key={p.id + p.version}
          {...{ p, t, jobs, api }}
          index={idx}
          close={(i) => {
            if (i !== undefined) choose(i)
            open('')
          }}
          reload={(result, i) => {
            show(result, i)
            open('batch')
          }}
        />
      ) : (
        panel && (
          <div className="overlay" onClick={() => open('')}>
            <section
              className="drawer"
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="row">
                <h2>
                  {panel === 'projects'
                    ? t('Proyectos', 'Projects')
                    : t('Exportaciones', 'Exports')}
                </h2>
                <button onClick={() => open('')}>
                  <X />
                </button>
              </div>
              {panel === 'projects' ? (
                <>
                  <button className="new" onClick={() => file.current?.click()} disabled={busy}>
                    <Plus />
                    {t('Importar video', 'Import video')}
                  </button>
                  {p && (
                    <MontageEditor
                      key={p.id + ':' + p.version}
                      {...{ p, idx, projects, t, busy, dirty }}
                      submit={async (data) => {
                        lock(true)
                        try {
                          const { project } = await api('montages', 'POST', data)
                          show(project)
                          list(await api('projects'))
                        } finally {
                          lock(false)
                        }
                      }}
                    />
                  )}
                  {projects.map((item) => (
                    <button
                      key={item.id}
                      className="item"
                      onClick={() => {
                        if (discard()) run(async () => show(await api('projects/' + item.id)))
                      }}
                    >
                      <Video />
                      {item.name}
                      <small>{clock(item.duration)}</small>
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {!jobs.length && (
                    <p>
                      {t('Aquí aparecerán los videos exportados.', 'Exports will appear here.')}
                    </p>
                  )}
                  {jobs.some((j) => j.status === 'failed') && (
                    <button
                      className="new resume-jobs"
                      disabled={busy}
                      onClick={() => run(async () => void (await api('jobs/resume', 'POST', {})))}
                    >
                      <RefreshCw />
                      {t('Reanudar exportaciones fallidas', 'Resume failed exports')}
                    </button>
                  )}
                  {jobs.map((j) => (
                    <article className="job" key={j.id}>
                      <div className="row">
                        <Film />
                        <strong>{j.label}</strong>
                        <small>v{j.version}</small>
                      </div>
                      <small>{projects.find((a) => a.id === j.project)?.name}</small>
                      {j.status === 'done' ? (
                        <div className="links">
                          {['mp4', 'srt', 'ass'].map((ext) => (
                            <a key={ext} href={'/api/jobs/' + j.id + '/clip.' + ext} download>
                              <ArrowDownToLine />
                              {ext.toUpperCase()}
                            </a>
                          ))}
                          <small>{j.encoder}</small>
                          {j.metrics && (
                            <small>
                              {(j.metrics.elapsedMs / 1000).toFixed(1)} s
                              {j.metrics.totalSegments
                                ? ' · ' +
                                  j.metrics.cachedSegments +
                                  '/' +
                                  j.metrics.totalSegments +
                                  ' ' +
                                  t('caché', 'cached')
                                : ''}
                            </small>
                          )}
                          {j.motion && (
                            <small>
                              {j.motion === 'cached' ? t('Caché', 'Cached') : 'HyperFrames'}
                            </small>
                          )}
                        </div>
                      ) : j.status === 'failed' ? (
                        <p>
                          {j.error === 'STALE_DIRECTION'
                            ? t(
                                'Revisa los pasos señalados en Dirección editorial.',
                                'Review the flagged steps in Editorial direction.',
                              )
                            : j.error === 'MOTION_UNAVAILABLE'
                              ? t(
                                  'Falta HyperFrames o Chromium. Elige Básico en Gancho o instala el módulo.',
                                  'Missing HyperFrames or Chromium. Choose Basic under Hook or set up the module.',
                                )
                              : j.error === 'MOTION_FAILED'
                                ? t(
                                    'Falló la animación. Reintenta o elige Básico en Gancho.',
                                    'Animation failed. Retry or choose Basic under Hook.',
                                  )
                                : t(
                                    'Error de exportación. Revisa FFmpeg y vuelve a intentarlo.',
                                    'Export failed. Check FFmpeg and try again.',
                                  )}
                        </p>
                      ) : (
                        <div className="row">
                          <progress value={j.progress} max={100} />
                          {j.status === 'waiting'
                            ? t('En cola', 'Queued')
                            : j.motion === 'animating'
                              ? t('Animando…', 'Animating…')
                              : j.progress + '%'}
                        </div>
                      )}
                    </article>
                  ))}
                </>
              )}
            </section>
          </div>
        )
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
