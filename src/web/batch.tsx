import { useEffect, useRef, useState } from 'react'
import { X, Pencil, Play, ListVideo } from 'lucide-react'
import type { Campaign, BatchRow, Decision, PostRules } from '../campaign.ts'
import { decisions } from '../campaign.ts'
import type { Job, Project } from '../model.ts'
import { moods } from '../music.ts'
import { clipDuration } from '../segments.ts'
import type { Translate } from './timeline.tsx'
import { Moments } from './moments.tsx'
import { ComparePanel } from './compare.tsx'
import { OutcomesPanel } from './outcomes.tsx'
import { Delivery, AuditPanel, postRuleLabels } from './delivery.tsx'
import type { Report } from '../server/delivery.ts'
import './batch.css'

type Props = {
  p: Project
  index: number
  t: Translate
  jobs: Job[]
  api: (path: string, method?: string, body?: unknown) => Promise<any>
  reload: (p: Project, i: number) => void
  close: (i?: number) => void
}

function Profile({
  p,
  index,
  t,
  profiles,
  save,
  busy,
}: Pick<Props, 'p' | 'index' | 't'> & {
  profiles: Campaign[]
  save: (value: Campaign | null) => void
  busy: boolean
}) {
  const [c, set] = useState<Campaign>(
    p.campaign ?? {
      name: '',
      briefDate: new Date().toLocaleDateString('sv-SE'),
      minSeconds: 0,
      maxSeconds: 60,
      requireTitle: false,
      requireCaptions: false,
      requireLogo: false,
      audio: 'optional',
      mood: 'neutral',
      notes: '',
    },
  )
  const [verbs, setVerbs] = useState((p.campaign?.postRules?.allowedVerbs ?? []).join(', '))
  const [tags, setTags] = useState((p.campaign?.postRules?.hashtags ?? []).join(' '))
  useEffect(() => {
    if (!p.campaign) return
    set(p.campaign)
    setVerbs((p.campaign.postRules?.allowedVerbs ?? []).join(', '))
    setTags((p.campaign.postRules?.hashtags ?? []).join(' '))
  }, [p.version, p.campaign])
  const overlay = p.clips[index].overlay
  const patch = (v: Partial<Campaign>) => set({ ...c, ...v })
  const patchRules = (v: Partial<PostRules>) => set({ ...c, postRules: { ...c.postRules, ...v } })
  function buildRules(): PostRules | undefined {
    const r = c.postRules ?? {}
    const titlePrefix = r.titlePrefix?.trim() || undefined
    const allowedVerbs = verbs
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
    const source = r.source?.trim() || undefined
    const hashtags = tags
      .split(/[\s,]+/)
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => (v.startsWith('#') ? v : '#' + v))
    const rawMention = r.finalMention?.trim()
    const finalMention = rawMention
      ? rawMention.startsWith('@')
        ? rawMention
        : '@' + rawMention
      : undefined
    const next: PostRules = {
      ...(r.strictTitle ? { strictTitle: true } : {}),
      ...(r.requireTitle ? { requireTitle: true } : {}),
      ...(titlePrefix ? { titlePrefix } : {}),
      ...(allowedVerbs.length ? { allowedVerbs } : {}),
      ...(source ? { source } : {}),
      ...(hashtags.length ? { hashtags } : {}),
      ...(finalMention ? { finalMention } : {}),
    }
    return Object.keys(next).length ? next : undefined
  }
  return (
    <details className="brief">
      <summary>
        {p.campaign?.name ?? t('Configurar campaña', 'Set up campaign')}{' '}
        <small>{p.campaign?.briefDate}</small>
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const postRules = buildRules()
          save({ ...c, postRules })
        }}
      >
        {!!profiles.length && (
          <select
            className="wide"
            aria-label={t('Copiar perfil', 'Copy profile')}
            value=""
            onChange={(e) => {
              const chosen = profiles[+e.target.value]
              set(chosen)
              setVerbs((chosen.postRules?.allowedVerbs ?? []).join(', '))
              setTags((chosen.postRules?.hashtags ?? []).join(' '))
            }}
          >
            <option value="" disabled>
              {t('Copiar de otra campaña…', 'Copy from another campaign…')}
            </option>
            {profiles.map((v, i) => (
              <option key={v.name} value={i}>
                {v.name}
              </option>
            ))}
          </select>
        )}
        <label>
          {t('Campaña', 'Campaign')}
          <input
            required
            maxLength={100}
            value={c.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label>
          {t('Fecha de la guía', 'Brief date')}
          <input
            type="date"
            required
            value={c.briefDate}
            onChange={(e) => patch({ briefDate: e.target.value })}
          />
        </label>
        <label>
          {t('Mínimo (s)', 'Minimum (s)')}
          <input
            type="number"
            required
            min={0}
            max={3600}
            step="any"
            value={c.minSeconds}
            onChange={(e) => patch({ minSeconds: +e.target.value })}
          />
        </label>
        <label>
          {t('Máximo (s)', 'Maximum (s)')}
          <input
            type="number"
            required
            min={Math.max(0.5, c.minSeconds)}
            max={3600}
            step="any"
            value={c.maxSeconds}
            onChange={(e) => patch({ maxSeconds: +e.target.value })}
          />
        </label>
        <label>
          {t('Música de fondo', 'Background music')}
          <select
            value={c.audio}
            onChange={(e) => patch({ audio: e.target.value as Campaign['audio'] })}
          >
            <option value="optional">{t('Opcional', 'Optional')}</option>
            <option value="required">{t('Obligatoria', 'Required')}</option>
            <option value="forbidden">{t('Prohibida', 'Forbidden')}</option>
          </select>
        </label>
        <label>
          {t('Estilo sugerido', 'Suggested mood')}
          <select
            value={c.mood}
            disabled={c.audio === 'forbidden'}
            onChange={(e) => patch({ mood: e.target.value as Campaign['mood'] })}
          >
            {moods.map((v) => (
              <option value={v} key={v}>
                {
                  {
                    calm: t('Calma', 'Calm'),
                    focus: t('Enfoque', 'Focus'),
                    neutral: t('Neutra', 'Neutral'),
                    energy: t('Energía', 'Energy'),
                  }[v]
                }
              </option>
            ))}
          </select>
        </label>
        <div className="wide row">
          {(['requireTitle', 'requireCaptions', 'requireLogo'] as const).map((k, i) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={c[k]}
                onChange={(e) => patch({ [k]: e.target.checked })}
              />
              {[t('Cartel', 'Title card'), t('Subtítulos', 'Captions'), t('Marca', 'Logo')][i]}
            </label>
          ))}
        </div>
        {c.requireLogo && (
          <label className="wide">
            {t('Marca obligatoria', 'Required logo')}
            <select
              value={c.logo ?? ''}
              onChange={(e) => patch({ logo: e.target.value || undefined })}
            >
              <option value="">{t('Cualquier marca', 'Any logo')}</option>
              {c.logo && c.logo !== overlay && (
                <option value={c.logo}>{t('Marca guardada', 'Saved logo')}</option>
              )}
              {overlay && (
                <option value={overlay}>
                  {t('Marca del clip', 'Logo from clip')} {index + 1}
                </option>
              )}
            </select>
          </label>
        )}
        <details className="wide post-rules">
          <summary>{t('Reglas de publicación (opcional)', 'Post copy rules (optional)')}</summary>
          <div className="post-rules-grid">
            <label className="wide row">
              <input
                type="checkbox"
                checked={!!c.postRules?.requireTitle}
                onChange={(e) => patchRules({ requireTitle: e.target.checked })}
              />
              {t('Exigir texto de publicación', 'Require explicit post copy')}
            </label>
            <label className="wide row">
              <input
                type="checkbox"
                checked={!!c.postRules?.strictTitle}
                onChange={(e) => patchRules({ strictTitle: e.target.checked })}
              />
              {t('Plantilla estricta de título', 'Strict title template')}
            </label>
            {c.postRules?.strictTitle && (
              <small className="wide">
                {t(
                  'Escribe el título del post. Si configuras un verbo, debe ir al inicio o justo después del prefijo. Incluye la fuente y termina con la mención si las exiges.',
                  'Write an explicit post title. A required verb must come first or immediately after the prefix. Include the source and end with the mention if required.',
                )}
              </small>
            )}
            <label>
              {t('Prefijo del título del post', 'Post title prefix')}
              <input
                maxLength={80}
                placeholder={t('Ej.: Autor:', 'e.g. Speaker:')}
                value={c.postRules?.titlePrefix ?? ''}
                onChange={(e) => patchRules({ titlePrefix: e.target.value })}
              />
            </label>
            <label>
              {t('Verbos permitidos', 'Allowed verbs')}
              <input
                maxLength={320}
                placeholder={t('explica, revela', 'explains, reveals')}
                value={verbs}
                onChange={(e) => setVerbs(e.target.value)}
              />
            </label>
            <label>
              {t('Fuente obligatoria', 'Required source')}
              <input
                maxLength={120}
                placeholder={t('Ej.: Podcast', 'e.g. Podcast')}
                value={c.postRules?.source ?? ''}
                onChange={(e) => patchRules({ source: e.target.value })}
              />
            </label>
            <label>
              {t('Etiquetas obligatorias', 'Required hashtags')}
              <input
                maxLength={320}
                placeholder="#clips #entrevista"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
              />
            </label>
            <label className="wide">
              {t('Mención final', 'Final mention')}
              <input
                maxLength={64}
                placeholder={t('@cuenta', '@handle')}
                value={c.postRules?.finalMention ?? ''}
                onChange={(e) => patchRules({ finalMention: e.target.value })}
              />
            </label>
            <small className="wide">
              {t(
                'El título del post es independiente del cartel en pantalla. El estado clicable de una mención se verifica en la red destino.',
                'Post title is separate from the on-screen title. Clickable mention status must be verified on the destination platform.',
              )}
            </small>
          </div>
        </details>
        <label className="wide">
          {t('Revisión manual', 'Manual checks')}
          <textarea
            maxLength={2000}
            value={c.notes}
            rows={3}
            onChange={(e) => patch({ notes: e.target.value })}
          />
        </label>
        <div className="wide row">
          <button className="primary" disabled={busy}>
            {t('Guardar perfil', 'Save profile')}
          </button>
          {p.campaign && (
            <button type="button" disabled={busy} onClick={() => save(null)}>
              {t('Desvincular', 'Detach')}
            </button>
          )}
        </div>
      </form>
    </details>
  )
}

type Draft = Pick<Decision, 'note' | 'state'>
export function Batch({ p, index, t, jobs, api, reload, close }: Props) {
  const [i, select] = useState(index)
  const [mode, setMode] = useState<'clips' | 'moments' | 'compare' | 'outcomes'>('clips')
  const [profiles, list] = useState<Campaign[]>([])
  const [rows, set] = useState<BatchRow[]>([])
  const [selected, check] = useState<number[]>([])
  const [drafts, edit] = useState<Record<number, Draft>>({})
  const [busy, lock] = useState(false)
  const [message, notify] = useState('')
  const [error, warn] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const [reports, remember] = useState<Record<string, Report>>({})
  function update(items: Report[]) {
    remember((old) => ({ ...old, ...Object.fromEntries(items.map((item) => [item.job, item])) }))
  }
  const unsaved = selected.some(
    (k) =>
      drafts[k] &&
      (drafts[k].note !== (rows[k]?.decision?.note ?? '') ||
        drafts[k].state !== (rows[k]?.decision?.state ?? 'pending')),
  )
  const dialog = useRef<HTMLDialogElement>(null)
  const elapsed = useRef<Record<number, number>>({})
  const started = useRef<number | null>(null)
  function checkpoint(k: number) {
    const now = performance.now()
    if (started.current !== null)
      elapsed.current[k] = (elapsed.current[k] ?? 0) + now - started.current
    started.current = document.hidden ? null : now
  }
  useEffect(() => {
    if (mode !== 'clips') {
      started.current = null
      return
    }
    const visibility = () => checkpoint(i)
    started.current = document.hidden ? null : performance.now()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      checkpoint(i)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [i, mode])
  const path = 'projects/' + p.id,
    version = p.version
  const exports = jobs
    .filter((j) => j.project === p.id && j.status === 'done')
    .map((j) => j.id)
    .join()
  const failed = t('No se pudo cargar el lote.', 'Could not load the batch.')
  useEffect(() => {
    dialog.current?.showModal()
    api('profiles')
      .then(list)
      .catch(() => warn(failed))
  }, [api, failed])
  useEffect(() => {
    let live = true
    api(path + '/batch')
      .then((data) => {
        if (live && data.version === version) set(data.rows)
      })
      .catch(() => warn(failed))
    return () => {
      live = false
    }
  }, [api, path, version, exports, failed])
  async function run(fn: () => Promise<void>) {
    lock(true)
    notify('')
    warn('')
    try {
      await fn()
    } catch (e) {
      warn(
        (e as Error).message === 'CONFLICT'
          ? t(
              'Versión desactualizada. Abre el lote de nuevo.',
              'Version changed. Reopen the batch.',
            )
          : t(
              'No se pudo guardar. Revisa los campos y la conexión.',
              'Save failed. Check the fields and connection.',
            ),
      )
    } finally {
      lock(false)
    }
  }
  const labels = {
    pending: t('Pendiente', 'Pending'),
    changes: t('Corregir', 'Revise'),
    keep: t('Conservar', 'Keep'),
    skip: t('Descartar', 'Discard'),
  }
  const rules: Record<string, string> = {
    TITLE: t('Falta cartel', 'Missing title card'),
    LOGO: t('Revisar marca', 'Check logo'),
    OVERLAY_UNVERIFIED: t('Verificar capa', 'Verify overlay'),
    CAPTIONS: t('Faltan subtítulos', 'Missing captions'),
    DURATION: t('Duración fuera de rango', 'Duration out of range'),
    NEEDS_MUSIC: t('Falta música', 'Missing music'),
    REMOVE_MUSIC: t('Quitar música', 'Remove music'),
  }
  const copyLabels = postRuleLabels(t)
  const row = rows[i],
    d = drafts[i] ?? row?.decision ?? { state: 'pending', note: '' }
  const keeps = rows.filter((r) => r.decision?.state === 'keep')
  const active = jobs.filter((j) => j.project === p.id && j.version === version)
  function render(indices: number[]) {
    void run(async () => {
      await api(path + '/batch', 'POST', { version, indices })
      check([])
      notify(t('Ver progreso en Exportaciones.', 'See progress in Exports.'))
    })
  }
  function saveDecision() {
    void run(async () => {
      checkpoint(i)
      const seconds = Math.min(86400, Math.round((elapsed.current[i] ?? 0) / 1000))
      const decision = await api(path + '/decisions', 'POST', {
        index: i,
        version,
        note: d.note,
        state: d.state,
        seconds,
      })
      edit((prev) => ({ ...prev, [i]: { note: decision.note, state: decision.state } }))
      elapsed.current[i] = 0
      set((prev) => prev.map((r) => (r.index === i ? { ...r, decision } : r)))
      notify(t('Revisión guardada', 'Review saved'))
    })
  }
  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-label={t('Revisión por lote', 'Batch review')}
      className="batch"
      aria-busy={busy}
      onCancel={(e) => {
        if (busy) e.preventDefault()
        else close()
      }}
    >
      <div className="row">
        <h2>{t('Revisión por lote', 'Batch review')}</h2>
        <small>v{version}</small>
        <button
          disabled={busy}
          className="spacer-close"
          aria-label={t('Cerrar', 'Close')}
          onClick={() => close()}
        >
          <X />
        </button>
      </div>
      <div className="batch-tabs">
        <button
          disabled={busy}
          aria-pressed={mode === 'clips'}
          onClick={() => {
            dialog.current?.querySelectorAll<HTMLVideoElement>('video').forEach((v) => v.pause())
            setMode('clips')
          }}
        >
          {t('Mis clips', 'My clips')} ({p.clips.length})
        </button>
        <button
          disabled={busy}
          aria-pressed={mode === 'moments'}
          onClick={() => {
            dialog.current?.querySelectorAll<HTMLVideoElement>('video').forEach((v) => v.pause())
            setMode('moments')
          }}
        >
          {t('Buscar momentos', 'Find moments')}
        </button>
        <button
          disabled={busy}
          aria-pressed={mode === 'compare'}
          onClick={() => {
            dialog.current?.querySelectorAll<HTMLVideoElement>('video').forEach((v) => v.pause())
            setMode('compare')
          }}
        >
          {t('Comparar A/B', 'Compare A/B')}
        </button>
        <button
          disabled={busy}
          aria-pressed={mode === 'outcomes'}
          onClick={() => {
            dialog.current?.querySelectorAll<HTMLVideoElement>('video').forEach((v) => v.pause())
            setMode('outcomes')
          }}
        >
          {t('Resultados', 'Outcomes')}
        </button>
      </div>
      <div hidden={mode !== 'moments'}>
        <Moments {...{ p, t, api, busy, lock }} open={(project) => reload(project, 0)} />
      </div>
      <div hidden={mode !== 'compare'}>
        {mode === 'compare' && (
          <ComparePanel
            {...{ p, t, api }}
            index={i}
            exportsKey={exports}
            onCreated={(project) => reload(project, i)}
          />
        )}
      </div>
      <div hidden={mode !== 'outcomes'}>
        {mode === 'outcomes' && <OutcomesPanel {...{ p, t, api }} index={i} />}
      </div>
      <div hidden={mode !== 'clips'}>
        <Profile
          {...{ p, t, profiles, busy }}
          index={i}
          save={(campaign) =>
            run(async () => reload(await api(path, 'PATCH', { version, campaign }), i))
          }
        />
        {p.campaign?.notes && <p className="brief-notes">{p.campaign.notes}</p>}
        {!!p.derivedFrom?.uncertain?.length && p.version === 1 && (
          <p>
            <strong>
              {t('Comprueba el encuadre en los clips ', 'Check the framing in clips ')}
              {p.derivedFrom.uncertain.map((n) => n + 1).join(', ')}
            </strong>
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="batch-grid">
          <div>
            <div className="row">
              <label>
                <input
                  type="checkbox"
                  checked={!!rows.length && selected.length === rows.length}
                  onChange={(e) => check(e.target.checked ? rows.map((r) => r.index) : [])}
                />
                {t('Todos', 'All')}
              </label>
              <button
                className="enqueue"
                disabled={busy || !selected.length}
                onClick={() => render(selected)}
              >
                <ListVideo />
                {t('Exportar', 'Export')} ({selected.length})
              </button>
            </div>
            <div className="cuts">
              {rows.map(({ index: k, flags, postFlags, job, decision }) => {
                const task = active.find((j) => j.index === k)
                return (
                  <div key={k} className={'row cut' + (i === k ? ' current' : '')}>
                    <input
                      type="checkbox"
                      aria-label={t('Seleccionar', 'Select') + ' ' + (k + 1)}
                      checked={selected.includes(k)}
                      onChange={(e) =>
                        check(e.target.checked ? [...selected, k] : selected.filter((v) => v !== k))
                      }
                    />
                    <button
                      disabled={busy}
                      aria-pressed={k === i}
                      onClick={() => {
                        if (i !== k) {
                          select(k)

                          notify('')
                        }
                      }}
                    >
                      <span>
                        {k + 1}. {p.clips[k].title}
                      </span>
                      <small>
                        {job && <Play />}
                        {labels[decision?.state ?? 'pending']} ·{' '}
                        {(clipDuration(p.clips[k]) / 1e6).toFixed(1)} s
                        {job &&
                          reports[job]?.integratedLUFS != null &&
                          ' · ' + reports[job].integratedLUFS + ' LUFS'}
                        {task?.status === 'running'
                          ? ' · ' + task.progress + '%'
                          : task?.status === 'waiting'
                            ? t(' · En cola', ' · Queued')
                            : task?.status === 'failed'
                              ? t(' · Error', ' · Failed')
                              : ''}
                      </small>
                      {!!flags.length && <strong>{flags.map((f) => rules[f]).join(' · ')}</strong>}
                      {!!postFlags.length && (
                        <em className="copy-flags">
                          {t('Texto', 'Post')}: {postFlags.map((f) => copyLabels[f]).join(' · ')}
                        </em>
                      )}
                    </button>
                  </div>
                )
              })}
            </div>
            <small>
              {t('Conservados', 'Kept')} {keeps.length} / {rows.length} ·{' '}
              {keeps.reduce((n, r) => n + (r.decision?.seconds ?? 0), 0)} s
            </small>
            <Delivery {...{ p, t, api, rows, selected, update, unsaved }} choose={check} />
          </div>
          {row && (
            <div className="watch">
              {row.job ? (
                <video
                  ref={video}
                  key={row.job}
                  playsInline
                  controls
                  preload="metadata"
                  src={'/api/jobs/' + row.job + '/clip.mp4'}
                />
              ) : (
                <button disabled={busy} onClick={() => render([i])}>
                  {t('Exportar este clip', 'Export this clip')}
                </button>
              )}
              {row.job && (
                <AuditPanel
                  key={row.job}
                  {...{ p, t, api, video, update }}
                  job={row.job}
                  index={i}
                  report={reports[row.job]}
                />
              )}
              {(!!row.postFlags.length || p.campaign?.postRules?.finalMention) && (
                <div className="copy-status">
                  {!!row.postFlags.length && (
                    <em className="copy-flags">
                      {t('Texto de publicación', 'Post copy')}:{' '}
                      {row.postFlags.map((f) => copyLabels[f]).join(' · ')}
                    </em>
                  )}
                  {p.campaign?.postRules?.finalMention && (
                    <small>
                      {t(
                        'Comprueba en la red que ' +
                          p.campaign.postRules.finalMention +
                          ' quede clicable.',
                        'Verify on the platform that ' +
                          p.campaign.postRules.finalMention +
                          ' is clickable.',
                      )}
                    </small>
                  )}
                </div>
              )}
              <button onClick={() => close(i)}>
                <Pencil />
                {t('Editar clip', 'Edit clip')} {i + 1}
              </button>
              <select
                aria-label={t('Decisión', 'Decision')}
                value={d.state}
                onChange={(e) =>
                  edit({ ...drafts, [i]: { ...d, state: e.target.value as Decision['state'] } })
                }
              >
                {decisions.map((v) => (
                  <option key={v} value={v}>
                    {labels[v]}
                  </option>
                ))}
              </select>
              <textarea
                aria-label={t('Notas', 'Notes')}
                placeholder={t('Notas de revisión', 'Review notes')}
                rows={2}
                value={d.note}
                maxLength={1200}
                onChange={(e) => edit({ ...drafts, [i]: { ...d, note: e.target.value } })}
              />
              <button className="primary" disabled={busy} onClick={saveDecision}>
                {t('Guardar revisión', 'Save review')}
              </button>
              {row.decision && (
                <small>
                  v{row.decision.version} · {row.decision.seconds} s
                </small>
              )}
            </div>
          )}
        </div>
        <div role="status">{message}</div>
      </div>
    </dialog>
  )
}
