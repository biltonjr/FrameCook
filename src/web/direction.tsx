import { useRef } from 'react'
import { FileDown, FileUp, Play, ListVideo, ChevronDown } from 'lucide-react'
import { outputMarks, type direct } from '../direction.ts'
import type { Edit } from '../model.ts'
import { clock } from '../time.ts'
import type { Translate } from './timeline.tsx'
import './direction.css'

interface Props {
  clip: Edit
  marks: ReturnType<typeof direct>['marks']
  at: number
  t: Translate
  play: (start: number, end: number) => void
  change: (patch: Partial<Edit>) => void
  dirty: boolean
  briefUrl: string
  importPlan: (file: File) => void
}

export function DirectionPanel({
  clip,
  marks,
  at,
  t,
  play,
  change,
  dirty,
  briefUrl,
  importPlan,
}: Props) {
  const input = useRef<HTMLInputElement>(null)
  const plan = clip.direction
  const names = {
    setup: t('Inicio', 'Opening'),
    turn: t('Giro', 'Turn'),
    context: t('Matiz', 'Context'),
    payoff: t('Respuesta', 'Payoff'),
  }
  const issues = {
    QUOTE_MISMATCH: t(
      'Revisa la cita en la transcripción.',
      'Check the quote against the transcript.',
    ),
    OUTSIDE_CUT: t('El paso queda fuera del corte.', 'The step is outside the cut.'),
    EFFECT_CONFLICT: t(
      'Revisa los efectos, el encuadre y los tiempos.',
      'Check effects, framing and timing.',
    ),
    UNORDERED_STEPS: t('Los pasos están fuera de orden.', 'Steps are out of order.'),
  }
  const placed = outputMarks(clip, marks)
  const current = placed.findLastIndex((m) => m.outputUs !== undefined && m.outputUs <= at)
  const blocked = marks.some((m) => m.issue && !m.step.disabled)
  return (
    <section className="direction-panel">
      <details open={!!plan}>
        <summary>
          <ListVideo />
          <h3>{t('Dirección editorial', 'Editorial direction')}</h3>
          <ChevronDown />
        </summary>
        {plan ? (
          <div className="direction-content">
            <p>{plan.intent}</p>
            {blocked && (
              <p role="alert">
                {t(
                  'Corrige o desactiva los pasos señalados antes de exportar.',
                  'Fix or disable flagged steps before export.',
                )}
              </p>
            )}
            <ol>
              {placed.map(
                (
                  { step, outputUs: time, outputStart: from, outputEnd: until, timed, issue },
                  i,
                ) => {
                  const active = i === current
                  const effects = [
                    step.emphasis ? t('Énfasis', 'Emphasis') : '',
                    step.zoom ? 'Zoom +' + step.zoom + '%' : '',
                    step.sound === 'tap'
                      ? t('Toque', 'Tap')
                      : step.sound === 'air'
                        ? t('Aire', 'Air')
                        : step.sound,
                    step.insert ? 'B-roll' : '',
                  ].filter(Boolean)
                  return (
                    <li
                      key={i}
                      aria-current={active ? 'step' : undefined}
                      data-muted={!!step.disabled}
                    >
                      <button
                        className="cue-play"
                        disabled={time === undefined}
                        onClick={() =>
                          time !== undefined &&
                          play(
                            Math.max(0, Math.min((from ?? time) - 250000, time - 850000)),
                            Math.max(
                              (until ?? time) + 400000,
                              time + 1800000,
                              time + (step.insert?.duration ?? 0) + 250000,
                            ),
                          )
                        }
                        title={t('Escuchar en contexto', 'Play in context')}
                      >
                        <span>
                          <Play />
                          {time === undefined ? '—' : clock(time, true)} <b>{names[step.role]}</b>
                        </span>
                        <strong>
                          {step.visual
                            ? t('Imagen · ', 'Visual · ') + step.visual.description
                            : step.quote?.split(/\s+/).map((s, n) => (
                                <span key={n}>
                                  {n ? ' ' : ''}
                                  {n === (step.focus ?? 0) && effects.length ? <em>{s}</em> : s}
                                </span>
                              ))}
                        </strong>
                      </button>
                      <p>{step.why}</p>
                      {timed === false && <small>{t('Tiempo estimado', 'Estimated timing')}</small>}
                      {issue && !step.disabled && (
                        <small className="direction-warning">{issues[issue]}</small>
                      )}
                      {(effects.length > 0 || issue || step.disabled) && (
                        <label>
                          <input
                            type="checkbox"
                            checked={!step.disabled}
                            onChange={(e) =>
                              change({
                                direction: {
                                  ...plan,
                                  steps: plan.steps.map((s, n) =>
                                    n === i ? { ...s, disabled: !e.target.checked } : s,
                                  ),
                                },
                              })
                            }
                          />
                          {effects.join(' · ') || t('Incluir paso', 'Include step')}
                        </label>
                      )}
                    </li>
                  )
                },
              )}
            </ol>
            <p className="direction-note">
              <b>{t('Revisar', 'Review')}</b> {plan.check}
            </p>
          </div>
        ) : (
          <p>
            {t(
              'Descarga el contexto del corte para trabajar con tu agente. Importa su plan JSON para abrir un borrador independiente.',
              'Download clip context for your agent. Import the JSON plan to open a separate draft.',
            )}
          </p>
        )}
        {dirty ? (
          <small>
            {t('Guarda los cambios para intercambiar planes.', 'Save edits to exchange plans.')}
          </small>
        ) : (
          <div className="direction-actions">
            <a href={briefUrl} download>
              <FileDown />
              {t('Contexto', 'Context')}
            </a>
            <button onClick={() => input.current?.click()}>
              <FileUp />
              {t('Importar plan', 'Import plan')}
            </button>
            <input
              ref={input}
              hidden
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) importPlan(file)
                e.target.value = ''
              }}
            />
          </div>
        )}
      </details>
    </section>
  )
}
