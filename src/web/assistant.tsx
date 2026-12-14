import { useState } from 'react'
import {
  ScanFace,
  LoaderCircle,
  ChevronRight,
  Users,
  Focus,
  Eye,
  AudioLines,
  Zap,
} from 'lucide-react'
import { clock, SECOND } from '../time.ts'
import type { Analysis } from '../analysis.ts'
import type { Edit, Project } from '../model.ts'
import type { Translate } from './timeline.tsx'

function fingerprint(clip: Edit) {
  return JSON.stringify([clip.x, clip.shots ?? []])
}
export function ShotReview({
  p,
  clip,
  change,
  seek,
  t,
}: {
  p: Project
  clip: Edit
  change: (part: Partial<Edit>) => void
  seek: (us: number) => void
  t: Translate
}) {
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [report, set] = useState<{ plan: Analysis; before: string }>()
  const plan = report?.plan
  const last = plan?.views.at(-1)?.at
  const canHold = last !== undefined && last >= clip.start + 200000 && clip.end - last <= 500000
  const stale = report && report.before !== fingerprint(clip)
  const applied = plan && fingerprint({ ...clip, ...plan.framing }) === fingerprint(clip)
  const labels = {
    tracking: t('Seguimiento', 'Tracking'),
    single: t('Un rostro', 'One face'),
    group: t('Varios rostros', 'Multiple faces'),
    missing: t('Revisar plano', 'Review shot'),
    motion: t('Movimiento', 'Motion'),
  }
  const cueLabels = {
    silent_action: t('Acción sin voz', 'Silent action'),
    visual_burst: t('Acción visual', 'Visual action'),
    facial_reaction: t('Reacción facial', 'Facial reaction'),
    group_reaction: t('Reacción grupal', 'Group reaction'),
  }
  const messages: Record<string, string> = {
    VISION_MISSING: t(
      'Para activar el análisis ejecuta bash vision/install.sh',
      'Enable analysis with bash vision/install.sh',
    ),
    VISION_BUSY: t(
      'Ya hay un análisis en curso. Inténtalo de nuevo en unos segundos.',
      'Analysis in progress. Try again shortly.',
    ),
    ANALYSIS_RANGE: t('Analiza un corte de hasta 120 segundos.', 'Select up to 120 seconds.'),
    CONFLICT: t(
      'El proyecto cambió. Revisa la versión más reciente.',
      'Project changed. Check the latest version.',
    ),
    TOO_MANY_SHOTS: t(
      'Demasiados planos. Prueba un corte más breve.',
      'Too many shots. Try a shorter cut.',
    ),
  }
  async function scan() {
    setBusy(true)
    fail('')
    set(undefined)
    try {
      const res = await fetch('/api/projects/' + p.id + '/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: p.version, clip }),
      })
      const json = await res.json()
      if (!res.ok) throw Error(json.error)
      set({ plan: json, before: fingerprint(clip) })
    } catch (e) {
      fail(e instanceof Error ? e.message : 'FAILED')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="review">
      <button className="scan" onClick={scan} disabled={busy}>
        {busy ? <LoaderCircle className="spin" /> : <ScanFace />}
        {busy
          ? t('Analizando planos…', 'Analyzing shots…')
          : t('Analizar planos y pausas', 'Analyze shots and pauses')}
      </button>
      {error && (
        <p className="hint" role="alert">
          {messages[error] ??
            t(
              'No se pudo leer el clip. Comprueba FFmpeg y el entorno de visión.',
              'Cannot read clip. Check FFmpeg and vision setup.',
            )}
        </p>
      )}
      {plan && (
        <div className="report" aria-live="polite">
          {plan.views.map((v) => (
            <button
              key={v.at}
              className={'view ' + v.reason}
              onClick={() => seek(Math.min(clip.end - 1, v.at + 40000))}
            >
              {v.reason === 'group' ? <Users /> : v.reason === 'single' ? <Focus /> : <Eye />}
              <span>
                {labels[v.reason]}
                {v.reason === 'single' ? ' · ' + v.x + '%' : ''}
              </span>
              <small>{clock(v.at - clip.start, true)}</small>
              <ChevronRight />
            </button>
          ))}
          {plan.views.some((v) => v.reason !== 'single' && v.reason !== 'tracking') && (
            <p className="hint">
              {t(
                'Revisa los planos en amarillo. Mantendrán su encuadre actual.',
                'Review yellow shots. They keep their existing framing.',
              )}
            </p>
          )}
          {stale && !applied ? (
            <p className="hint">
              {t('El encuadre cambió. Vuelve a analizar.', 'Framing changed. Analyze again.')}
            </p>
          ) : (
            <button className="apply" disabled={applied} onClick={() => change(plan.framing)}>
              {applied
                ? t('Encuadre actualizado', 'Framing up to date')
                : t('Aplicar encuadres', 'Apply framing')}
            </button>
          )}
          {plan.speakerShots?.length ? (
            <button
              className="apply"
              onClick={() => {
                const [first, ...rest] = plan.speakerShots!
                change({
                  x: first.x,
                  layout: first.layout === 'fill' ? undefined : first.layout,
                  ...(first.splitX !== undefined ? { splitX: first.splitX } : {}),
                  shots: rest.length
                    ? rest.map(({ at, x, layout, splitX }) => ({
                        at,
                        x,
                        layout,
                        ...(splitX !== undefined ? { splitX } : {}),
                      }))
                    : undefined,
                })
              }}
            >
              {t('Seguir al hablante activo', 'Follow active speaker')} · {plan.speakerShots.length}{' '}
              {t('planos', 'shots')}
            </button>
          ) : null}
          {plan.recommendedLayout && plan.recommendedLayout !== (clip.layout ?? 'fill') && (
            <button
              className="apply"
              onClick={() =>
                change({
                  layout: plan.recommendedLayout,
                  ...(plan.split ? { x: plan.split.x, splitX: plan.split.splitX } : {}),
                })
              }
            >
              {plan.recommendedLayout === 'split'
                ? t('Probar pantalla dividida', 'Try split screen')
                : t('Probar ancho con fondo desenfocado', 'Try blur-fit landscape')}
            </button>
          )}
          {plan.reviewChecks?.length ? (
            <small className="hint">
              {t('Revisar en el vídeo: ', 'Inspect in footage: ')}
              {plan.reviewChecks
                .map((c) =>
                  c === 'faces'
                    ? t('caras', 'faces')
                    : c === 'wide_action'
                      ? t('acción ancha / objetos', 'wide action / objects')
                      : t('texto ya incrustado', 'embedded text'),
                )
                .join(' · ')}
            </small>
          ) : null}
          {plan.zoom > 100 && plan.zoom !== clip.zoom && (!stale || applied) && (
            <button className="apply" onClick={() => change({ zoom: plan.zoom })}>
              {t('Probar zoom', 'Try zoom')} · {plan.zoom}%
            </button>
          )}
          {canHold && !clip.holdAt && (
            <button className="apply" onClick={() => change({ holdAt: last })}>
              {t('Mantener imagen al final', 'Hold final shot')} ·{' '}
              {Math.round((clip.end - last!) / 1000)} ms
            </button>
          )}
          {plan.trim && (
            <button
              className="apply"
              onClick={() => {
                change({ ...plan.trim!, holdAt: undefined })
                seek(plan.trim!.start)
              }}
            >
              {t('Recortar silencio en los extremos', 'Trim quiet edges')}
            </button>
          )}
          {plan.pauses.length > 0 && (
            <details>
              <summary>
                <AudioLines />
                {t('Revisar pausas', 'Review pauses')} · {plan.pauses.length}
              </summary>
              {plan.pauses.map((s) => (
                <button
                  className="view"
                  key={s.start}
                  onClick={() => seek(Math.max(clip.start, s.start - 500000))}
                >
                  <span>{clock(s.start - clip.start, true)}</span>
                  <small>{((s.end - s.start) / SECOND).toFixed(2)} s</small>
                  <ChevronRight />
                </button>
              ))}
            </details>
          )}
          {plan.activityCues?.length ? (
            <details>
              <summary>
                <Zap />
                {t('Acción y reacciones', 'Action and reactions')} · {plan.activityCues.length}
              </summary>
              {plan.activityCues.map((c) => (
                <button
                  className={c.uncertain ? 'view' : 'view single'}
                  key={`${c.at}-${c.reason}`}
                  onClick={() => seek(Math.min(clip.end - 1, Math.max(clip.start, c.at)))}
                >
                  <span>
                    {cueLabels[c.reason]} · {Math.round(c.confidence * 100)}%
                    {c.uncertain ? t(' · revisar', ' · check') : ''}
                  </span>
                  <small>{clock(c.at - clip.start, true)}</small>
                  <ChevronRight />
                </button>
              ))}
            </details>
          ) : null}
        </div>
      )}
      {clip.holdAt !== undefined && (
        <button className="apply" onClick={() => change({ holdAt: undefined })}>
          {t('Restaurar imagen final', 'Restore final shot')} ·{' '}
          {Math.round((clip.end - clip.holdAt) / 1000)} ms
        </button>
      )}
    </div>
  )
}
