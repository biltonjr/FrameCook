import { useState, useMemo } from 'react'
import { Clapperboard } from 'lucide-react'
import { leadChoices, leadPlan } from '../lead.ts'
import { clock, SECOND } from '../time.ts'
import type { Edit } from '../model.ts'
import type { Cue } from '../captions.ts'
import type { Translate } from './timeline.tsx'

export function SpokenOpening({
  t,
  clip,
  cues,
  seek,
  make,
}: {
  t: Translate
  clip: Edit
  cues: Cue[]
  seek: (time: number) => void
  make: (first: number, last: number) => Promise<void>
}) {
  const choices = useMemo(() => leadChoices(clip, cues), [clip, cues])
  const [first, start] = useState<number>()
  const [last, end] = useState<number>()
  const [busy, wait] = useState(false)
  const plan = first !== undefined && last !== undefined && leadPlan(clip, cues, first, last)
  const usable = clip.end - clip.start <= 120 * SECOND && choices.length > 0
  return (
    <details className="spoken">
      <summary>{t('Gancho hablado', 'Spoken opening')}</summary>
      {clip.sourceAudio?.length ? (
        <small>
          {t(
            'Resincroniza el audio de origen antes de crear una copia con otra grabación.',
            'Relink source dialogue before creating a copy with a different recording.',
          )}
        </small>
      ) : usable ? (
        <div>
          <small>
            {t(
              'Mueve una frase o un grupo de hasta 10 s al inicio. Revisa que la idea conserve su sentido.',
              'Move up to 10 s of speech to the front. Check that the meaning stays intact.',
            )}
          </small>
          {[true, false].map((isStart) => (
            <label key={String(isStart)}>
              {isStart ? t('Primera frase', 'First phrase') : t('Última frase', 'Last phrase')}
              <select
                disabled={!isStart && first === undefined}
                value={(isStart ? first : last) ?? ''}
                onChange={(e) => {
                  const value = Number(e.target.value)
                  if (isStart) start(value)
                  end(value)
                  seek(value)
                }}
              >
                <option disabled value="">
                  {t('Elegir frase', 'Select phrase')}
                </option>
                {choices
                  .filter((c) =>
                    isStart
                      ? c.start - clip.start >= 300000
                      : c.start >= (first ?? 0) && c.start - (first ?? 0) <= 10 * SECOND,
                  )
                  .map((c) => (
                    <option key={c.start} value={c.start}>
                      {clock(c.start - clip.start, true)} · {c.text}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          {first !== undefined &&
            (!plan ? (
              <small role="alert">
                {t(
                  'Deja al menos 0,3 s a cada lado y selecciona entre 0,3 y 10 s.',
                  'Leave 0.3 s on both sides and choose 0.3 to 10 s.',
                )}
              </small>
            ) : (
              <p>
                {choices
                  .filter((c) => c.start >= first && c.start <= last!)
                  .map((c) => c.text)
                  .join(' ')}
              </p>
            ))}
          <small>
            {t(
              'Se guardan tus ajustes y se abre una copia editable sin cartel. El original sigue en Proyectos.',
              'Saves your settings and opens an editable copy with the title hidden. The original stays in Projects.',
            )}
          </small>
          <button
            className="new"
            disabled={busy || !plan}
            onClick={async () => {
              if (!plan) return
              wait(true)
              try {
                await make(first!, last!)
              } finally {
                wait(false)
              }
            }}
          >
            <Clapperboard />
            {busy
              ? t('Montando copia…', 'Assembling copy…')
              : t('Crear versión B', 'Create version B')}
          </button>
        </div>
      ) : (
        <small>
          {t(
            'Selecciona un clip de hasta 120 s con transcripción.',
            'Select a transcribed clip up to 120 s long.',
          )}
        </small>
      )}
    </details>
  )
}
