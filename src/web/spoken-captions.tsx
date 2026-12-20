import { useMemo } from 'react'
import type { Edit } from '../model.ts'
import type { Cue } from '../captions.ts'
import { captionCheck } from '../caption-check.ts'
import { captionPatch, captionPresets } from '../caption-presets.ts'
import { readableOn } from '../graphics.ts'
import { clock } from '../time.ts'
import type { Translate } from './timeline.tsx'

export function captionSettings(c: Edit) {
  const {
    style,
    position,
    wordWindow,
    captionBand,
    captionMotion,
    captionScale,
    captionTheme,
    captionFont,
    highlightColor,
    keywordColor,
  } = c
  return {
    style,
    position,
    wordWindow,
    captionBand,
    captionMotion,
    captionScale,
    captionTheme,
    captionFont,
    highlightColor,
    keywordColor,
  }
}

type Props = { clip: Edit; track: Cue[]; change: (patch: Partial<Edit>) => void; t: Translate }
export function SpokenCaptions({ clip, track, change, t }: Props) {
  const check = useMemo(() => captionCheck(clip, track), [clip, track])
  const fast = check?.warnings.find((w) => w.code === 'FAST_CAPTION')
  const activation = t('Dos palabras · Fondo en la activa', 'Two words · Active background')
  return (
    <div className="caption-theme-row">
      <small>{activation}</small>
      <div className="choices spoken-presets" role="group" aria-label={activation}>
        {captionPresets.map((p) => {
          const patch = captionPatch(p)
          const active = Object.entries(patch).every(
            ([key, value]) => clip[key as keyof Edit] === value,
          )
          return (
            <button
              key={p.name}
              className={active ? 'chosen' : ''}
              aria-pressed={active}
              onClick={() => change(patch)}
            >
              <span style={{ color: readableOn(p.highlightColor), background: p.highlightColor }}>
                {p.name}
              </span>
            </button>
          )
        })}
      </div>
      {check && clip.style !== 'karaoke' && (
        <small className="safe-warn">
          {t('Frases completas, hasta', 'Full phrases, up to')} {check.maxVisibleWords}{' '}
          {t(
            'palabras. Para resaltar cada palabra, elige un estilo de arriba.',
            'words. Choose a preset above to highlight each word.',
          )}
        </small>
      )}
      {check?.warnings.some((w) => w.code === 'ESTIMATED_ONSETS') && (
        <small className="safe-warn">
          {t(
            'Tiempos estimados. Escucha y ajusta cada entrada.',
            'Estimated timing. Listen and adjust word starts.',
          )}
        </small>
      )}
      {fast && (
        <small className="safe-warn">
          {clock(fast.start, true)} · {fast.peak}{' '}
          {t('caracteres/s. Comprueba el ritmo.', 'characters/s. Check the pace.')}
        </small>
      )}
    </div>
  )
}
