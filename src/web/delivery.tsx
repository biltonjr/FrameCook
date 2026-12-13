import { useEffect, useMemo, useState, type RefObject } from 'react'
import { FolderDown, Download, ScanLine, CircleCheck, Copy, Check } from 'lucide-react'
import type { Edit, PlatformPostOverride, Project, Publication } from '../model.ts'
import { postChecks, type BatchRow } from '../campaign.ts'
import { platforms, type Platform } from '../layout.ts'
import {
  basePost,
  cleanPlatformOverrides,
  tailorClipPosts,
  type PostPlatformWarning,
} from '../post.ts'
import type { Report } from '../server/delivery.ts'
import { review } from '../review.ts'
import { clock, SECOND } from '../time.ts'
import { hookSpans } from '../hooks.ts'
import type { Translate } from './timeline.tsx'
import './delivery.css'

export function postRuleLabels(t: Translate): Record<string, string> {
  return {
    POST_TITLE: t('Falta texto de publicación', 'Missing explicit post copy'),
    POST_TITLE_PREFIX: t('Prefijo del post', 'Post title prefix'),
    POST_TITLE_VERB: t('Verbo del post', 'Post title verb'),
    POST_SOURCE: t('Falta fuente', 'Missing source'),
    POST_HASHTAGS: t('Faltan etiquetas', 'Missing hashtags'),
    POST_FINAL_MENTION: t('Falta mención final', 'Missing final mention'),
  }
}

export function platformWarningLabels(t: Translate): Record<PostPlatformWarning, string> {
  return {
    EMPTY_TITLE: t('Falta título para Shorts', 'Missing Shorts title'),
    TITLE_TOO_LONG: t(
      'Título supera 100 caracteres en Shorts',
      'Title exceeds 100 characters on Shorts',
    ),
    CAPTION_TOO_LONG: t(
      'El texto supera el límite de esta red',
      'Caption exceeds this platform limit',
    ),
    TOO_MANY_HASHTAGS: t(
      'Demasiados hashtags para esta red',
      'Too many hashtags for this platform',
    ),
  }
}

const platformNames: Record<Platform, string> = {
  tiktok: 'TikTok',
  reels: 'Reels',
  shorts: 'Shorts',
}

export function CopyEditor({
  p,
  idx,
  clip,
  t,
  change,
}: {
  p: Project
  idx: number
  clip: Edit
  t: Translate
  change: (patch: Partial<Edit>) => void
}) {
  const hook = hookSpans(clip)
    .map((x) => x.text)
    .join(' ')
  const post = basePost(clip, hook)
  const [platform, setPlatform] = useState<Platform>(clip.safePlatform ?? 'tiktok')
  const [copied, setCopied] = useState<'title' | 'body' | null>(null)
  useEffect(() => {
    setCopied(null)
  }, [idx, platform])
  const flags = postChecks(p, idx)
  const labels = postRuleLabels(t)
  const warnLabels = platformWarningLabels(t)
  const mention = p.campaign?.postRules?.finalMention
  const tailored = useMemo(
    () => tailorClipPosts(clip, p.campaign?.postRules, hook),
    [clip, p.campaign?.postRules, hook],
  )
  const current = tailored[platform]
  const override = clip.post?.platforms?.[platform]
  function updatePost(next: Publication) {
    const cleaned = cleanPlatformOverrides(next.platforms)
    change({
      post: {
        title: next.title,
        description: next.description,
        hashtags: next.hashtags,
        ...(cleaned ? { platforms: cleaned } : {}),
      },
    })
  }
  function updatePlatform(patch: Partial<PlatformPostOverride>) {
    updatePost({
      ...post,
      platforms: {
        ...post.platforms,
        [platform]: {
          title: override?.title ?? post.title,
          description: override?.description ?? post.description,
          hashtags: override?.hashtags ?? post.hashtags,
          ...patch,
        },
      },
    })
  }
  function resetPlatform() {
    if (!post.platforms) return
    const next = { ...post.platforms }
    delete next[platform]
    updatePost({ ...post, platforms: next })
  }
  async function copyText(kind: 'title' | 'body', value: string) {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(kind)
      window.setTimeout(() => setCopied((v) => (v === kind ? null : v)), 1500)
    } catch {
      // Clipboard access can be blocked outside a focused secure gesture.
    }
  }
  const activeAlerts = [
    ...current.warnings.map((w) => warnLabels[w]),
    ...(current.customized ? current.campaignChecks.map((f) => labels[f] ?? f) : []),
  ]
  return (
    <section className="copy-editor">
      <details>
        <summary>
          {t('Texto de publicación', 'Post copy')}
          {!!flags.length && <strong className="copy-count"> · {flags.length}</strong>}
        </summary>
        {!!flags.length && (
          <strong className="copy-flags" role="status">
            {flags.map((f) => labels[f]).join(' · ')}
          </strong>
        )}
        <label>
          {t('Título de publicación', 'Post title')}
          <input
            maxLength={250}
            value={post.title}
            onChange={(e) => updatePost({ ...post, title: e.target.value })}
          />
        </label>
        <small className="hint">
          {t(
            'Título para redes, distinto del cartel en pantalla.',
            'Social post title, separate from the on-screen title.',
          )}
        </small>
        <label>
          {t('Descripción', 'Description')}
          <textarea
            rows={4}
            maxLength={4000}
            value={post.description}
            onChange={(e) => updatePost({ ...post, description: e.target.value })}
          />
        </label>
        <label>
          Hashtags
          <textarea
            rows={2}
            maxLength={600}
            value={post.hashtags}
            onChange={(e) => updatePost({ ...post, hashtags: e.target.value })}
          />
        </label>
        <div className="platform-drafts">
          <div className="platform-head">
            <span className="platform-label">{t('Borrador por red', 'Platform drafts')}</span>
            <div
              className="platform-tabs"
              role="tablist"
              aria-label={t('Red destino', 'Destination platform')}
            >
              {platforms.map((plat) => {
                const item = tailored[plat]
                const hasWarn =
                  item.warnings.length > 0 || (item.customized && item.campaignChecks.length > 0)
                return (
                  <button
                    key={plat}
                    type="button"
                    role="tab"
                    aria-selected={platform === plat}
                    className={platform === plat ? 'active' : ''}
                    onClick={() => setPlatform(plat)}
                  >
                    {platformNames[plat]}
                    {hasWarn ? (
                      <span className="dot warn" aria-hidden="true" />
                    ) : item.customized ? (
                      <span className="dot custom" aria-hidden="true" />
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="platform-card" role="tabpanel">
            {!!activeAlerts.length && (
              <strong className="platform-warn" role="status">
                {activeAlerts.join(' · ')}
              </strong>
            )}
            {current.overFold && !activeAlerts.length && (
              <small className="hint">
                {t(
                  'La primera línea supera el corte visible antes de «ver más».',
                  'Opening line exceeds the visible preview fold.',
                )}
              </small>
            )}
            {current.mode === 'split' ? (
              <>
                <div className="platform-block">
                  <div className="platform-meta">
                    <span>{t('Título', 'Title')}</span>
                    <span className="platform-actions">
                      <code
                        className={
                          current.chars.titleLimit && current.chars.title > current.chars.titleLimit
                            ? 'over'
                            : ''
                        }
                      >
                        {current.chars.title}/{current.chars.titleLimit}
                      </code>
                      <button
                        type="button"
                        className="copy-btn"
                        disabled={!current.title}
                        onClick={() => copyText('title', current.title)}
                      >
                        {copied === 'title' ? <Check /> : <Copy />}
                        {copied === 'title'
                          ? t('Copiado', 'Copied')
                          : t('Copiar título', 'Copy title')}
                      </button>
                    </span>
                  </div>
                  <pre className="platform-preview">{current.title || '—'}</pre>
                </div>
                <div className="platform-block">
                  <div className="platform-meta">
                    <span>{t('Descripción', 'Description')}</span>
                    <span className="platform-actions">
                      <code
                        className={
                          current.chars.body > current.chars.bodyLimit ||
                          current.hashtagCount > current.hashtagLimit
                            ? 'over'
                            : ''
                        }
                      >
                        {current.chars.body}/{current.chars.bodyLimit} · #{current.hashtagCount}/
                        {current.hashtagLimit}
                      </code>
                      <button
                        type="button"
                        className="copy-btn"
                        disabled={!current.body}
                        onClick={() => copyText('body', current.body)}
                      >
                        {copied === 'body' ? <Check /> : <Copy />}
                        {copied === 'body'
                          ? t('Copiado', 'Copied')
                          : t('Copiar descripción', 'Copy description')}
                      </button>
                    </span>
                  </div>
                  <pre className="platform-preview">{current.body || '—'}</pre>
                </div>
              </>
            ) : (
              <div className="platform-block">
                <div className="platform-meta">
                  <span>{t('Texto listo', 'Ready caption')}</span>
                  <span className="platform-actions">
                    <code
                      className={
                        current.chars.body > current.chars.bodyLimit ||
                        current.hashtagCount > current.hashtagLimit
                          ? 'over'
                          : ''
                      }
                    >
                      {current.chars.body}/{current.chars.bodyLimit} · #{current.hashtagCount}/
                      {current.hashtagLimit}
                    </code>
                    <button
                      type="button"
                      className="copy-btn"
                      disabled={!current.body}
                      onClick={() => copyText('body', current.body)}
                    >
                      {copied === 'body' ? <Check /> : <Copy />}
                      {copied === 'body'
                        ? t('Copiado', 'Copied')
                        : t('Copiar texto', 'Copy caption')}
                    </button>
                  </span>
                </div>
                <pre className="platform-preview">{current.body || '—'}</pre>
              </div>
            )}
            {current.customized ? (
              <div className="platform-override">
                <div className="platform-meta">
                  <span className="custom-tag">
                    {t('Personalizado para ', 'Customized for ') + platformNames[platform]}
                  </span>
                  <button type="button" className="platform-reset" onClick={resetPlatform}>
                    {t('Usar texto base', 'Use base copy')}
                  </button>
                </div>
                <label>
                  {t('Título en ', 'Title on ') + platformNames[platform]}
                  <input
                    maxLength={250}
                    value={override?.title ?? post.title}
                    onChange={(e) => updatePlatform({ title: e.target.value })}
                  />
                </label>
                <label>
                  {t('Descripción en ', 'Description on ') + platformNames[platform]}
                  <textarea
                    rows={3}
                    maxLength={4000}
                    value={override?.description ?? post.description}
                    onChange={(e) => updatePlatform({ description: e.target.value })}
                  />
                </label>
                <label>
                  {t('Hashtags en ', 'Hashtags on ') + platformNames[platform]}
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={override?.hashtags ?? post.hashtags}
                    onChange={(e) => updatePlatform({ hashtags: e.target.value })}
                  />
                </label>
              </div>
            ) : (
              <button
                type="button"
                className="platform-customize"
                onClick={() => updatePlatform({})}
              >
                {t('Personalizar para ', 'Customize for ') + platformNames[platform]}
              </button>
            )}
          </div>
        </div>
        {mention && (
          <small className="hint">
            {t('Comprueba en la red destino que ', 'Verify on the destination platform that ')}
            {mention}
            {t(' quede clicable.', ' is clickable.')}
          </small>
        )}
        <p>
          {t(
            'Solo se incluye en el paquete de entrega. Corregirlo no requiere re-renderizar el MP4.',
            'Included only in the delivery package. Updating copy reuses an existing MP4.',
          )}
        </p>
        {clip.post && (
          <button onClick={() => change({ post: undefined })}>
            {t('Usar nombre y gancho', 'Use name and hook')}
          </button>
        )}
      </details>
    </section>
  )
}

type Shared = {
  p: Project
  t: Translate
  api: (path: string, method?: string, body?: unknown) => Promise<any>
}
type Result = {
  id: string
  folder: string
  items: {
    index: number
    checks: string[]
    videoChecks: string[]
    postChecks: string[]
    report: Report
  }[]
}

export function Delivery({
  p,
  t,
  api,
  selected,
  rows,
  choose,
  update,
  unsaved,
}: Shared & {
  selected: number[]
  rows: BatchRow[]
  choose: (v: number[]) => void
  update: (reports: Report[]) => void
  unsaved: boolean
}) {
  const [busy, lock] = useState(false)
  const [error, warn] = useState('')
  const [done, set] = useState<Result>()
  const [archives, history] = useState<
    { id: string; created: string; version: number; clips: { index: number; title: string }[] }[]
  >([])
  useEffect(() => {
    let live = true
    api('projects/' + p.id + '/deliveries')
      .then((rows) => {
        if (live) history(rows)
      })
      .catch(() => {
        if (live) history([])
      })
    return () => {
      live = false
    }
  }, [p.id, api, done?.id])
  const past = archives.filter((v) => v.id !== done?.id)
  const kept = rows.filter((r) => r.decision?.state === 'keep').map((r) => r.index)
  const missing = selected.filter((i) => !rows[i]?.job)
  async function prepare() {
    lock(true)
    warn('')
    set(undefined)
    try {
      const result: Result = await api('projects/' + p.id + '/deliveries', 'POST', {
        version: p.version,
        indices: selected,
      })
      update(result.items.map((v) => v.report))
      set(result)
    } catch (e) {
      const code = (e as Error).message
      warn(
        code === 'CONFLICT'
          ? t('El lote cambió. Revisa la selección.', 'Batch changed. Check your selection.')
          : code === 'DELIVERY_BUSY'
            ? t('Hay otra entrega en curso.', 'Another delivery is in progress.')
            : code === 'LOW_SPACE'
              ? t('Falta espacio en disco.', 'Insufficient disk space.')
              : t(
                  'Comprueba los archivos de exportación y vuelve a intentarlo.',
                  'Check the export files and retry.',
                ),
      )
    } finally {
      lock(false)
    }
  }
  return (
    <div className="delivery">
      <div className="row">
        <h3>{t('Entrega privada', 'Private delivery')}</h3>
        {!!kept.length && (
          <button disabled={busy} onClick={() => choose(kept)}>
            {t('Elegir conservados', 'Select kept')}
          </button>
        )}
      </div>
      <p>
        {!selected.length
          ? t('Marca los clips que quieres incluir.', 'Check the clips to include.')
          : missing.length
            ? t('Primero exporta los clips ', 'First export clips ') +
              missing.map((i) => i + 1).join(', ')
            : unsaved
              ? t(
                  'Guarda las revisiones pendientes para incluirlas.',
                  'Save your pending reviews to include them.',
                )
              : t(
                  'Incluye MP4, subtítulos, borradores por red y notas privadas.',
                  'Includes MP4s, captions, platform post drafts and private notes.',
                )}
      </p>
      <button
        className="pack"
        disabled={busy || !selected.length || !!missing.length || unsaved}
        onClick={prepare}
      >
        <FolderDown />
        {busy
          ? t('Verificando archivos…', 'Checking files…')
          : t('Preparar paquete', 'Prepare package') + ' (' + selected.length + ')'}
      </button>
      {error && <p role="alert">{error}</p>}
      {!!past.length && (
        <details className="archives">
          <summary>
            {t('Entregas anteriores', 'Past deliveries')} ({past.length})
          </summary>
          {past.map((v) => (
            <a key={v.id} href={'/api/deliveries/' + v.id} download>
              <span>
                <small>
                  {new Date(v.created).toLocaleString(document.documentElement.lang)} · v{v.version}
                </small>
                {v.clips.map((c) => c.title).join(' · ')}
              </span>
              <Download aria-label={t('Descargar ZIP', 'Download ZIP')} />
            </a>
          ))}
        </details>
      )}
      {done && (
        <div className="receipt">
          <a href={'/api/deliveries/' + done.id} download>
            <Download />
            {t('Descargar ZIP', 'Download ZIP')} · {done.items.length}
          </a>
          <small>
            {t('Clips con avisos', 'Clips with warnings')}{' '}
            {done.items.filter((v) => v.checks.length).length} / {done.items.length}
          </small>
          <details>
            <summary>{t('Carpeta local', 'Local folder')}</summary>
            <code>{done.folder}</code>
          </details>
        </div>
      )}
    </div>
  )
}

export function AuditPanel({
  p,
  t,
  api,
  index,
  video,
  report,
  update,
  job,
}: Shared & {
  index: number
  video: RefObject<HTMLVideoElement | null>
  report?: Report
  update: (reports: Report[]) => void
  job: string
}) {
  const detail = useMemo(() => review(p, index), [p, index])
  const [busy, lock] = useState(false)
  const [error, warn] = useState(false)
  const labels: Record<string, string> = {
    VIDEO_PROFILE: t('Revisar formato', 'Check format'),
    NO_AUDIO: t('Sin audio', 'No audio'),
    CHECK_AV_LENGTH: t('Revisar sincronía', 'Check sync'),
    CHECK_AUDIO: t('Revisar audio', 'Check audio'),
    CHECK_PEAK: t('Pico de audio', 'Audio peak'),
    CHECK_BLACK: t('Cuadro negro', 'Black frame'),
    NO_TRANSCRIPT: t('Sin transcripción', 'No transcript'),
    PARTIAL_FIRST_CUE: t('Entrada a mitad de frase', 'Partial first cue'),
    PARTIAL_LAST_CUE: t('Salida a mitad de frase', 'Partial last cue'),
    CHECK_OPENING_GAP: t('Pausa inicial', 'Opening pause'),
    CHECK_ENDING_GAP: t('Pausa final', 'Closing pause'),
    OVERLAY_UNVERIFIED: t('Verificar capa', 'Verify overlay'),
  }
  const marks = [
    ...(report?.blackFramesAtSeconds ?? []).map((at) => ({
      time: at * SECOND,
      label: t('Cuadro negro', 'Black frame'),
    })),
    ...(report?.quietAtSeconds ?? []).map((at) => ({
      time: at * SECOND,
      label: t('Pausa', 'Pause'),
    })),
    ...(detail.timing?.checks ?? []).map((c) => ({
      time: c.start,
      label:
        (c.reason === 'BRIEF_HIGHLIGHT' ? t('Breve', 'Brief') : t('Largo', 'Long')) +
        ' · ' +
        c.word,
    })),
  ].sort((a, b) => a.time - b.time)
  const alerts = [...detail.flags, ...(report?.flags ?? [])]
  return (
    <div className="technical">
      {report ? (
        <div className="row meters">
          <CircleCheck />
          {report.integratedLUFS ?? '—'} LUFS · {report.truePeakDBFS ?? '—'} dBTP
        </div>
      ) : (
        <button
          disabled={busy}
          onClick={async () => {
            lock(true)
            warn(false)
            try {
              update([await api('jobs/' + job + '/audit', 'POST')])
            } catch {
              warn(true)
            } finally {
              lock(false)
            }
          }}
        >
          <ScanLine />
          {busy ? t('Analizando…', 'Analyzing…') : t('Analizar MP4', 'Analyze MP4')}
        </button>
      )}
      {error && (
        <p role="alert">{t('No se pudo analizar el archivo.', 'Could not analyze file.')}</p>
      )}
      {!!alerts.length && <strong>{alerts.map((f) => labels[f]).join(' · ')}</strong>}
      {detail.estimatedWordTiming && (
        <small>{t('Tiempos de palabra estimados', 'Estimated word timings')}</small>
      )}
      {!!marks.length && (
        <details>
          <summary>
            {t('Momentos a revisar', 'Moments to check')} ({marks.length})
          </summary>
          <div>
            {marks.map(({ time, label }, i) => (
              <button
                key={i}
                onClick={() => {
                  const v = video.current
                  if (v) {
                    v.currentTime = Math.max(0, time / SECOND - 0.3)
                    void v.play().catch(() => warn(true))
                  }
                }}
              >
                <time>{clock(time, true)}</time>
                {label}
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
