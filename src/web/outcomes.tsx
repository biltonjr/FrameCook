import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { InsightsReport } from '../insights.ts'
import {
  approvalSources,
  approvalStates,
  outcomeNiches,
  outcomePlatforms,
  outcomeTestedVariables,
  type ApprovalSource,
  type ApprovalState,
  type Outcome,
  type OutcomeNiche,
  type OutcomePlatform,
  type OutcomeTestedVariable,
} from '../outcomes.ts'
import type { Project } from '../model.ts'
import type { Translate } from './timeline.tsx'
import './outcomes.css'

type Summary = {
  total: number
  approved: number
  rejected: number
  pending: number
  byApprovalSource: { mcp: number; manual: number }
  medians: { views24h: number | null; views72h: number | null; retentionPct: number | null }
}

export function OutcomesPanel({
  p,
  index,
  t,
  api,
}: {
  p: Project
  index: number
  t: Translate
  api: (path: string, method?: string, body?: unknown) => Promise<any>
}) {
  const [view, setView] = useState<'project' | 'library'>('project')
  const [items, setItems] = useState<Outcome[]>([])
  const [summary, setSummary] = useState<Summary>()
  const [insights, setInsights] = useState<InsightsReport>()
  const [filterPlatform, setFilterPlatform] = useState<OutcomePlatform | ''>('')
  const [filterNiche, setFilterNiche] = useState<OutcomeNiche | ''>('')

  const [clip, setClip] = useState(index)
  const [campaign, setCampaign] = useState(p.campaign?.name ?? '')
  const [creator, setCreator] = useState('')
  const [niche, setNiche] = useState<OutcomeNiche | ''>('')
  const [platform, setPlatform] = useState<OutcomePlatform>('tiktok')
  const [publishedDate, setDate] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const [testedVariable, setTestedVariable] = useState<OutcomeTestedVariable | ''>('')
  const [variantLabel, setVariantLabel] = useState('')
  const [experimentId, setExperimentId] = useState('')
  const [url, setUrl] = useState('')
  const [approval, setApproval] = useState<ApprovalState>('pending')
  const [approvalSource, setSource] = useState<ApprovalSource>('manual')
  const [rejectionReason, setReason] = useState('')
  const [views24h, setV24] = useState('')
  const [views72h, setV72] = useState('')
  const [retentionPct, setRet] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const load = () =>
    api('projects/' + p.id + '/outcomes')
      .then((res) => {
        setItems(res.items)
        setSummary(res.summary)
      })
      .catch(() => {})

  const loadInsights = (plat = filterPlatform, n = filterNiche) => {
    const params = new URLSearchParams()
    if (plat) params.set('platform', plat)
    if (n) params.set('niche', n)
    const qs = params.toString()
    return api('insights' + (qs ? '?' + qs : ''))
      .then(setInsights)
      .catch(() => {})
  }

  useEffect(() => {
    void load()
  }, [p.id])

  useEffect(() => {
    if (view === 'library') void loadInsights(filterPlatform, filterNiche)
  }, [view, filterPlatform, filterNiche])

  const approvalLabels: Record<ApprovalState, string> = {
    pending: t('Pendiente', 'Pending'),
    approved: t('Aprobado', 'Approved'),
    rejected: t('Rechazado', 'Rejected'),
  }
  const sourceLabels: Record<ApprovalSource, string> = {
    manual: t('Manual', 'Manual'),
    mcp: t('MCP de campaña', 'Campaign MCP'),
  }
  const platformLabels: Record<OutcomePlatform, string> = {
    tiktok: 'TikTok',
    reels: 'Reels',
    shorts: 'Shorts',
    youtube: 'YouTube',
    other: t('Otra', 'Other'),
  }
  const nicheLabels: Record<OutcomeNiche, string> = {
    gaming: 'Gaming',
    vlog: 'Vlog',
    podcast: 'Podcast',
    education: t('Educación', 'Education'),
    finance: t('Finanzas', 'Finance'),
    comedy: t('Comedia', 'Comedy'),
    sports: t('Deportes', 'Sports'),
    other: t('Otro', 'Other'),
  }
  const variableLabels: Record<OutcomeTestedVariable, string> = {
    none: t('Ninguna', 'None'),
    hook: t('Gancho', 'Hook'),
    framing: t('Encuadre', 'Framing'),
    music: t('Música', 'Music'),
    captions: t('Subtítulos', 'Captions'),
    audio: t('Audio / SFX', 'Audio / SFX'),
    timing: t('Ritmo / cortes', 'Timing / cuts'),
    overlays: t('Overlays', 'Overlays'),
    layers: t('Capas animadas', 'Animated layers'),
    callouts: t('Tarjetas', 'Callouts'),
    progressBar: t('Barra', 'Progress bar'),
    multiple: t('Múltiples', 'Multiple'),
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await api('projects/' + p.id + '/outcomes', 'POST', {
        version: p.version,
        clip,
        url,
        campaign,
        ...(creator.trim() ? { creator: creator.trim() } : {}),
        ...(niche ? { niche } : {}),
        platform,
        publishedDate,
        ...(testedVariable ? { testedVariable } : {}),
        ...(variantLabel.trim() ? { variantLabel: variantLabel.trim() } : {}),
        ...(experimentId.trim() ? { experimentId: experimentId.trim() } : {}),
        approval,
        approvalSource,
        rejectionReason,
        views24h: views24h.trim() ? Number(views24h) : null,
        views72h: views72h.trim() ? Number(views72h) : null,
        retentionPct: retentionPct.trim() ? Number(retentionPct) : null,
        notes,
      })
      setUrl('')
      setReason('')
      setV24('')
      setV72('')
      setRet('')
      setNotes('')
      setVariantLabel('')
      await load()
    } catch {
      setErr(
        t(
          'Revisa la URL (http/https), el ID de experimento (letras/números/-/_), la fecha y los números.',
          'Check URL (http/https), experiment ID (letters/numbers/-/_), date and numeric fields.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="outcomes-panel">
      <div className="outcomes-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'project'}
          className={view === 'project' ? 'chosen' : ''}
          onClick={() => setView('project')}
        >
          {t('Este proyecto', 'This project')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'library'}
          className={view === 'library' ? 'chosen' : ''}
          onClick={() => setView('library')}
        >
          {t('Memoria global', 'Cross-project memory')}
        </button>
      </div>

      {view === 'project' ? (
        <>
          <p className="outcomes-note">
            {t(
              'Registro manual por versión. Separa el estado de campaña (MCP/manual) de las estadísticas de cada red. No atribuyas causalidad a una sola publicación.',
              'Manual log per version. Keep campaign approval (MCP/manual) separate from social network analytics. Do not attribute causality to a single post.',
            )}
          </p>
          <form className="outcomes-form" onSubmit={(e) => void submit(e)}>
            <label>
              Clip
              <select value={clip} onChange={(e) => setClip(Number(e.target.value))}>
                {p.clips.map((c, i) => (
                  <option key={i} value={i}>
                    {i + 1}. {c.title} (v{p.version})
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('Campaña', 'Campaign')}
              <input
                required
                maxLength={120}
                value={campaign}
                onChange={(e) => setCampaign(e.target.value)}
              />
            </label>
            <fieldset className="wide outcome-group">
              <legend>
                {t('Contexto y prueba A/B (opcional)', 'Context & A/B test (optional)')}
              </legend>
              <label>
                {t('Creador', 'Creator')}
                <input
                  maxLength={80}
                  placeholder={t('Ej. Rubén Holgado', 'e.g. Alex Rivera')}
                  value={creator}
                  onChange={(e) => setCreator(e.target.value)}
                />
              </label>
              <label>
                {t('Nicho', 'Niche')}
                <select
                  value={niche}
                  onChange={(e) => setNiche(e.target.value as OutcomeNiche | '')}
                >
                  <option value="">{t('Sin clasificar', 'Unclassified')}</option>
                  {outcomeNiches.map((n) => (
                    <option key={n} value={n}>
                      {nicheLabels[n]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('Variable probada', 'Tested variable')}
                <select
                  value={testedVariable}
                  onChange={(e) => setTestedVariable(e.target.value as OutcomeTestedVariable | '')}
                >
                  <option value="">{t('Auto / sin etiqueta', 'Auto / untagged')}</option>
                  {outcomeTestedVariables.map((v) => (
                    <option key={v} value={v}>
                      {variableLabels[v]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('Etiqueta de variante', 'Variant label')}
                <input
                  maxLength={80}
                  placeholder={t('Ej. headline + badge', 'e.g. headline + badge')}
                  value={variantLabel}
                  onChange={(e) => setVariantLabel(e.target.value)}
                />
              </label>
              <label className="wide">
                {t('ID de experimento (opcional)', 'Experiment ID (optional)')}
                <input
                  maxLength={60}
                  placeholder={t('Ej. hook-ab-01', 'e.g. hook-ab-01')}
                  value={experimentId}
                  onChange={(e) => setExperimentId(e.target.value)}
                />
              </label>
            </fieldset>
            <fieldset className="wide outcome-group">
              <legend>
                {t('Estado de campaña (MCP o manual)', 'Campaign review (MCP or manual)')}
              </legend>
              <label>
                {t('Aprobación', 'Approval')}
                <select
                  value={approval}
                  onChange={(e) => setApproval(e.target.value as ApprovalState)}
                >
                  {approvalStates.map((s) => (
                    <option key={s} value={s}>
                      {approvalLabels[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('Origen del estado', 'Status source')}
                <select
                  value={approvalSource}
                  onChange={(e) => setSource(e.target.value as ApprovalSource)}
                >
                  {approvalSources.map((s) => (
                    <option key={s} value={s}>
                      {sourceLabels[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="wide">
                {t('Motivo de rechazo (si aplica)', 'Rejection reason (if any)')}
                <input
                  maxLength={400}
                  value={rejectionReason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            </fieldset>
            <fieldset className="wide outcome-group">
              <legend>{t('Estadísticas de la red (manual)', 'Platform analytics (manual)')}</legend>
              <label>
                {t('Plataforma', 'Platform')}
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as OutcomePlatform)}
                >
                  {outcomePlatforms.map((pl) => (
                    <option key={pl} value={pl}>
                      {platformLabels[pl]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('Fecha de publicación', 'Published date')}
                <input
                  type="date"
                  required
                  value={publishedDate}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label className="wide">
                URL
                <input
                  type="url"
                  maxLength={500}
                  placeholder="https://..."
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
              <label>
                {t('Vistas 24 h', 'Views 24h')}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={views24h}
                  onChange={(e) => setV24(e.target.value)}
                />
              </label>
              <label>
                {t('Vistas 72 h', 'Views 72h')}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={views72h}
                  onChange={(e) => setV72(e.target.value)}
                />
              </label>
              <label>
                {t('Retención (%)', 'Retention (%)')}
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={retentionPct}
                  onChange={(e) => setRet(e.target.value)}
                />
              </label>
              <label>
                {t('Notas', 'Notes')}
                <input maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
            </fieldset>
            {err && (
              <p className="wide" role="alert">
                {err}
              </p>
            )}
            <button className="primary wide" disabled={busy}>
              {t('Registrar resultado', 'Save outcome')}
            </button>
          </form>
          {summary && summary.total > 0 && (
            <div className="outcomes-summary">
              <small>
                {t('Registros', 'Logged')}: {summary.total} · {t('Aprobados', 'Approved')}{' '}
                {summary.approved} · {t('Rechazados', 'Rejected')} {summary.rejected}
                {summary.medians.views72h !== null &&
                  ' · ' + t('Mediana 72 h: ', '72h median: ') + summary.medians.views72h}
              </small>
            </div>
          )}
          <div className="outcomes-list">
            {items.map((item) => (
              <article key={item.id} className="outcome-row">
                <div className="row">
                  <strong>
                    v{item.version} · #{item.clip + 1} · {platformLabels[item.platform]} ·{' '}
                    {item.publishedDate}
                  </strong>
                  <button
                    aria-label={t('Eliminar resultado', 'Delete outcome')}
                    onClick={async () => {
                      await api('projects/' + p.id + '/outcomes/' + item.id, 'DELETE')
                      await load()
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
                <small>
                  {item.campaign}
                  {item.creator ? ' · ' + item.creator : ''}
                  {item.niche ? ' · ' + nicheLabels[item.niche] : ''}
                  {item.testedVariable ? ' · ' + variableLabels[item.testedVariable] : ''}
                  {item.variantLabel ? ' (' + item.variantLabel + ')' : ''}
                </small>
                <small>
                  {approvalLabels[item.approval]} ({sourceLabels[item.approvalSource]})
                  {item.rejectionReason ? ' · ' + item.rejectionReason : ''}
                </small>
                <small>
                  {item.views24h != null && '24h: ' + item.views24h + ' · '}
                  {item.views72h != null && '72h: ' + item.views72h + ' · '}
                  {item.retentionPct != null &&
                    t('Retención: ', 'Retention: ') + item.retentionPct + '%'}
                </small>
                {item.url && <small className="outcome-url">{item.url}</small>}
              </article>
            ))}
          </div>
        </>
      ) : (
        <div className="insights-view">
          <p className="outcomes-note">
            {t(
              'Memoria local entre proyectos: hipótesis para inspirar pruebas, nunca reglas rígidas que limiten la creatividad. Revisiones de campaña y retención siempre se muestran separadas.',
              'Local cross-project memory: hypotheses to inform tests, never rigid rules restricting creativity. Campaign review decisions and audience retention always stay separate.',
            )}
          </p>
          <div className="insights-filters">
            <label>
              {t('Plataforma', 'Platform')}
              <select
                aria-label={t('Filtrar por plataforma', 'Filter by platform')}
                value={filterPlatform}
                onChange={(e) => setFilterPlatform(e.target.value as OutcomePlatform | '')}
              >
                <option value="">{t('Todas', 'All')}</option>
                {outcomePlatforms.map((pl) => (
                  <option key={pl} value={pl}>
                    {platformLabels[pl]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('Nicho', 'Niche')}
              <select
                aria-label={t('Filtrar por nicho', 'Filter by niche')}
                value={filterNiche}
                onChange={(e) => setFilterNiche(e.target.value as OutcomeNiche | '')}
              >
                <option value="">{t('Todos', 'All')}</option>
                {outcomeNiches.map((n) => (
                  <option key={n} value={n}>
                    {nicheLabels[n]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!insights || insights.empty ? (
            <div className="insights-card">
              <small>
                {t(
                  'Aún no hay resultados registrados con estos filtros. Registra publicaciones en la pestaña "Este proyecto" para empezar a acumular memoria.',
                  'No recorded outcomes match these filters yet. Log published clips under "This project" to start building memory.',
                )}
              </small>
            </div>
          ) : (
            <>
              <div className="insights-grid">
                <div className="insights-card">
                  <h4>{t('Revisiones de campaña', 'Campaign reviews')}</h4>
                  <small>
                    {t('Proyectos', 'Projects')}: {insights.overall.projectsWithOutcomes} ·{' '}
                    {t('Registros', 'Logged')}: {insights.overall.totalOutcomes}
                  </small>
                  <small>
                    {t('Aprobados', 'Approved')}: {insights.overall.review.approved} ·{' '}
                    {t('Rechazados', 'Rejected')}: {insights.overall.review.rejected} ·{' '}
                    {t('Pendientes', 'Pending')}: {insights.overall.review.pending}
                  </small>
                  {insights.overall.review.approvalRatePct !== null && (
                    <small>
                      {t('Tasa sobre decididos', 'Decided approval rate')}:{' '}
                      {insights.overall.review.approvalRatePct}%
                    </small>
                  )}
                  {insights.overall.review.topRejectionReasons.map((r) => (
                    <small key={r.reason}>
                      {t('Rechazo', 'Rejection')}: {r.reason} (×{r.count})
                    </small>
                  ))}
                </div>
                <div className="insights-card">
                  <h4>{t('Audiencia (redes)', 'Audience (platforms)')}</h4>
                  {insights.overall.sparseAudience && (
                    <span className="insights-badge">
                      {t(
                        `Muestra escasa (<${insights.minSampleSize} datos)`,
                        `Sparse sample (<${insights.minSampleSize} points)`,
                      )}
                    </span>
                  )}
                  <small>
                    {t('Mediana retención', 'Retention median')}:{' '}
                    {insights.overall.audience.medians.retentionPct !== null
                      ? insights.overall.audience.medians.retentionPct + '%'
                      : '—'}{' '}
                    ({insights.overall.audience.withRetention}/{insights.overall.totalOutcomes})
                  </small>
                  <small>
                    {t('Mediana vistas 72 h', '72h views median')}:{' '}
                    {insights.overall.audience.medians.views72h ?? '—'} (
                    {insights.overall.audience.withViews72h}/{insights.overall.totalOutcomes})
                  </small>
                  <small>
                    {t('Faltan datos de retención', 'Missing retention')}:{' '}
                    {insights.overall.missingFields.retentionPct} ·{' '}
                    {t('Sin creador', 'Missing creator')}: {insights.overall.missingFields.creator}
                  </small>
                </div>
              </div>

              {insights.hypotheses.length > 0 && (
                <div className="insights-list">
                  {insights.hypotheses.map((h, i) => (
                    <article key={i} className="insights-card">
                      <span className="insights-badge mint">
                        {t('Hipótesis · explorar libremente', 'Hypothesis · explore freely')} · n=
                        {h.support.metricCount}
                      </span>
                      <small>{h.statement}</small>
                    </article>
                  ))}
                </div>
              )}

              {insights.controlledPairs.length > 0 && (
                <div className="insights-card">
                  <h4>
                    {t('Pares A/B controlados', 'Controlled A/B pairs')} (
                    {insights.controlledPairs.length})
                  </h4>
                  {insights.controlledPairs.map((pair, i) => (
                    <small key={i}>
                      [{pair.variable}] {pair.a.label} → {pair.b.label} ({pair.platform}):{' '}
                      {pair.retentionDeltaPp !== null
                        ? (pair.retentionDeltaPp >= 0 ? '+' : '') + pair.retentionDeltaPp + ' pp'
                        : t(
                            'Incompleto (sin retención en ambos)',
                            'Incomplete (missing retention)',
                          )}
                    </small>
                  ))}
                </div>
              )}

              {insights.byNiche.length > 0 && (
                <div className="insights-card">
                  <h4>{t('Por nicho', 'By niche')}</h4>
                  {insights.byNiche.map((b) => (
                    <small key={b.key}>
                      <strong>{b.label}</strong>: {b.review.approved}/{b.review.decided || 0}{' '}
                      {t('aprob.', 'appr.')} · {t('ret.', 'ret.')}{' '}
                      {b.audience.medians.retentionPct !== null
                        ? b.audience.medians.retentionPct + '%'
                        : '—'}{' '}
                      ({b.audience.withRetention}/{b.review.total})
                      {b.sparseAudience ? ' · ' + t('muestra escasa', 'sparse') : ''}
                    </small>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
