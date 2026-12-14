import { GraphicsPanel } from './graphics.tsx'
import { defaultLevel, hookSounds, hookSoundTimings } from '../sound.ts'
import { EyeOff, RotateCcw, Type } from 'lucide-react'
import type { Edit } from '../model.ts'
import { hookMotions, hookDefault, hookStyles, hookTop } from '../hooks.ts'
import { clipDuration } from '../segments.ts'
import { SECOND } from '../time.ts'
import type { Translate } from './timeline.tsx'

interface Props {
  clip: Edit
  t: Translate
  change: (patch: Partial<Edit>) => void
  replay: () => void
  elapsed: number
  seek: (frame: number) => void
  children: React.ReactNode
}
export function Opening({ clip, t, change, replay, children, elapsed, seek }: Props) {
  const style = clip.hookStyle ?? 'classic'
  const names = {
    classic: t('Clásico', 'Classic'),
    card: t('Cartela', 'Card'),
    split: t('Dos tiempos', 'Two beats'),
    off: t('Sin título', 'No title'),
  }
  const motions = {
    still: t('Fijo', 'Still'),
    fade: t('Fundido', 'Fade'),
    rise: t('Subir', 'Rise'),
    pop: t('Pulso', 'Pop'),
  }
  const sounds: Record<(typeof hookSounds)[number], string> = {
    off: t('Ninguno', 'None'),
    tap: t('Toque', 'Tap'),
    air: t('Aire', 'Air'),
    whoosh: 'Whoosh',
    riser: 'Riser',
    hit: t('Golpe', 'Hit'),
    pop: 'Pop',
    ding: t('Campana', 'Ding'),
    rewind: 'Rewind',
    boom: 'Boom',
    glitch: 'Glitch',
    chime: t('Brillo', 'Chime'),
  }
  const soundTimings: Record<(typeof hookSoundTimings)[number], string> = {
    auto: t('Auto', 'Auto'),
    open: t('0.0 s · Inicio', '0.0 s · Open'),
    turn: t('Giro', 'Turn'),
    both: t('Ambos', 'Both'),
  }
  const duration = clip.hookDuration ?? hookDefault
  const top = clip.hookTop ?? Math.round(hookTop(clip) / 19.2)
  return (
    <section className="opening">
      <div className="row">
        <Type />
        <h3>{t('Gancho', 'Hook')}</h3>
        <button className="replay" onClick={replay}>
          <RotateCcw />
          {t('Probar inicio', 'Replay opening')}
        </button>
      </div>
      <div
        className="choices hook-choices"
        role="group"
        aria-label={t('Estilo de gancho', 'Hook style')}
      >
        {hookStyles.map((id) => (
          <button
            key={id}
            aria-pressed={style === id}
            className={style === id ? 'chosen' : ''}
            onClick={() => change({ hookStyle: id })}
          >
            <span className={'sample ' + id} aria-hidden="true">
              {id === 'off' ? (
                <EyeOff />
              ) : id === 'split' ? (
                <>
                  A<span>B</span>
                </>
              ) : (
                'Aa'
              )}
            </span>
            {names[id]}
          </button>
        ))}
      </div>
      {style === 'off' ? (
        <small>
          {t(
            'El texto se conserva oculto. El audio sigue igual.',
            'Your draft stays hidden. Audio stays unchanged.',
          )}
        </small>
      ) : (
        <>
          <textarea
            aria-label={t('Cartel inicial', 'Opening title')}
            rows={2}
            maxLength={80}
            value={clip.hook}
            placeholder={t('Añade una frase breve', 'Add a short line')}
            onChange={(e) =>
              change({
                hook: e.target.value,
                ...(clip.graphics?.focus !== undefined
                  ? { graphics: { ...clip.graphics, focus: undefined } }
                  : {}),
              })
            }
          />
          {style === 'split' && (
            <small>
              {t(
                'Usa Enter para separar las frases o deja que se dividan solas.',
                'Press Enter to split the phrases or let them split automatically.',
              )}
            </small>
          )}
          <GraphicsPanel {...{ clip, t, change, elapsed, seek }} />
          {!clip.graphics && (
            <div className="hook-motion">
              <b>{t('Entrada del texto', 'Text entrance')}</b>
              <div
                className="choices"
                role="group"
                aria-label={t('Entrada del texto', 'Text entrance')}
              >
                {hookMotions.map((mode) => {
                  const active = mode === (clip.hookMotion ?? 'still')
                  return (
                    <button
                      key={mode}
                      aria-pressed={active}
                      className={active ? 'chosen' : ''}
                      onClick={() => change({ hookMotion: mode })}
                    >
                      {motions[mode]}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <label>
            {t('Duración', 'Duration')} · {duration / SECOND} s
            <input
              type="range"
              min={0.5}
              max={5}
              step={0.1}
              value={duration / SECOND}
              onChange={(e) =>
                change({ hookDuration: Math.round(Number(e.target.value) * SECOND) })
              }
            />
          </label>
          {duration > clipDuration(clip) && (
            <small>{t('El título termina con el clip.', 'The title ends with the clip.')}</small>
          )}
          <div>
            <div className="row">
              <label htmlFor="hook-top">
                {t('Margen superior', 'Top inset')} ·{' '}
                {clip.hookTop === undefined ? t('Auto', 'Auto') : top + '%'}
              </label>
              <button
                className="auto-top"
                disabled={clip.hookTop === undefined}
                onClick={() => change({ hookTop: undefined })}
              >
                {t('Restablecer', 'Reset')}
              </button>
            </div>
            <input
              id="hook-top"
              type="range"
              min={3}
              max={40}
              value={top}
              onChange={(e) => change({ hookTop: Number(e.target.value) })}
            />
          </div>
          <div className="hook-motion">
            <b>{t('Sonido del gancho', 'Hook sound')}</b>
            <div className="choices" role="group" aria-label={t('Sonido del gancho', 'Hook sound')}>
              {hookSounds.map((mode) => (
                <button
                  key={mode}
                  aria-pressed={mode === (clip.hookSound ?? 'off')}
                  className={mode === (clip.hookSound ?? 'off') ? 'chosen' : ''}
                  onClick={() => change({ hookSound: mode })}
                >
                  {sounds[mode]}
                </button>
              ))}
            </div>
          </div>
          {clip.hookSound && clip.hookSound !== 'off' && (
            <>
              <div className="hook-motion">
                <b>{t('Momento del sonido', 'Sound timing')}</b>
                <div
                  className="choices"
                  role="group"
                  aria-label={t('Momento del sonido', 'Sound timing')}
                >
                  {hookSoundTimings.map((mode) => (
                    <button
                      key={mode}
                      aria-pressed={mode === (clip.hookSoundAt ?? 'auto')}
                      className={mode === (clip.hookSoundAt ?? 'auto') ? 'chosen' : ''}
                      onClick={() => change({ hookSoundAt: mode === 'auto' ? undefined : mode })}
                    >
                      {soundTimings[mode]}
                    </button>
                  ))}
                </div>
              </div>
              <label>
                {t('Nivel del efecto', 'Effect level')} · {clip.hookLevel ?? defaultLevel} dB
                <input
                  type="range"
                  min={-36}
                  max={-18}
                  value={clip.hookLevel ?? defaultLevel}
                  onChange={(e) => change({ hookLevel: +e.target.value })}
                />
              </label>
            </>
          )}
        </>
      )}
      {children}
    </section>
  )
}
