import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import {
  approvalSources,
  approvalStates,
  outcomePlatforms,
  type ApprovalSource,
  type ApprovalState,
  type Outcome,
  type OutcomePlatform,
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
  const [items, setItems] = useState<Outcome[]>([])
  const [summary, setSummary] = useState<Summary>()
  const [clip, setClip] = useState(index)
  const [campaign, setCampaign] = useState(p.campaign?.name ?? '')
  const [platform, setPlatform] = useState<OutcomePlatform>('tiktok')
  const [publishedDate, setDate] = useState(() => new Date().toLocaleDateString('sv-SE'))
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

  useEffect(() => {
    void load()
  }, [p.id])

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
        platform,
        publishedDate,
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
      await load()
    } catch {
      setErr(
        t(
          'Revisa la URL (http/https), la fecha y los números.',
          'Check URL (http/https), date and numeric fields.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="outcomes-panel">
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
            {t('Estado de campaña (MCP o manual)', 'Campaign review (MCP or manual)')}
          </legend>
          <label>
            {t('Aprobación', 'Approval')}
            <select value={approval} onChange={(e) => setApproval(e.target.value as ApprovalState)}>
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
              {item.campaign} · {approvalLabels[item.approval]} ({sourceLabels[item.approvalSource]}
              ){item.rejectionReason ? ' · ' + item.rejectionReason : ''}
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
    </div>
  )
}
