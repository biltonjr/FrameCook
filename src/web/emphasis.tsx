import { keywordZooms } from '../zoom.ts'
import { useMemo } from 'react'
import { type Cue } from '../captions.ts'
import { captionMotions, focused, suggestKeys, wordHits } from '../emphasis.ts'
import type { Edit } from '../model.ts'
import type { Translate } from './timeline.tsx'
import './emphasis.css'

export function Emphasis({
  clip,
  cues,
  t,
  change,
  seek,
}: {
  clip: Edit
  cues: Cue[]
  t: Translate
  change: (patch: Partial<Edit>) => void
  seek: (time: number) => void
}) {
  const labels = {
    still: t('Fijo', 'Still'),
    keys: t('Claves', 'Keywords'),
    all: t('Todas', 'All'),
  }
  const keys = clip.keywords ?? []
  const ideas = useMemo(() => suggestKeys(clip, cues), [clip, cues])
  const words = useMemo(() => wordHits(clip, cues), [clip, cues])
  const choices = useMemo(
    () => [...new Set(words.map((s) => s.key))].filter((w) => !keys.includes(w) && w.length <= 36),
    [words, clip.keywords],
  )
  const hits = useMemo(() => words.filter((h) => focused(clip, h.key)), [clip, words])
  const zooms = useMemo(() => keywordZooms(clip, hits), [clip, hits])
  const mode = clip.captionMotion ?? 'still'
  function toggle(word: string) {
    const on = keys.includes(word)
    const hit = words.find((h) => h.key === word)
    if (!on && hit) seek(hit.at + Math.min(74000, Math.floor((hit.end - hit.at) * 0.3)))
    change({ keywords: on ? keys.filter((w) => w !== word) : [...keys, word] })
  }
  return (
    <div className="emphasis">
      <b>{t('Animar palabras', 'Animate words')}</b>
      <div className="choices">
        {captionMotions.map((m) => (
          <button
            key={m}
            className={m === mode ? 'chosen' : ''}
            aria-pressed={m === mode}
            onClick={() => change({ captionMotion: m })}
          >
            {labels[m]}
          </button>
        ))}
      </div>
      <small>
        {t(
          'Marca palabras para destacarlas en mayúsculas.',
          'Select words to emphasize in capitals.',
        )}
      </small>
      <div className="key-list">
        {[...new Set([...keys, ...ideas])].map((w) => (
          <button
            key={w}
            aria-pressed={keys.includes(w)}
            disabled={!keys.includes(w) && keys.length >= 12}
            onClick={() => toggle(w)}
          >
            {w}
          </button>
        ))}
      </div>
      <select
        aria-label={t('Añadir palabra', 'Add word')}
        value=""
        disabled={keys.length >= 12}
        onChange={(e) => toggle(e.target.value)}
      >
        <option value="" disabled>
          {t('Otra palabra del clip…', 'Other word from clip…')}
        </option>
        {choices.map((w) => (
          <option key={w}>{w}</option>
        ))}
      </select>
      {!!hits.length && (
        <button
          className="key-zooms"
          disabled={!zooms.length}
          onClick={() => {
            change({ zoomBeats: [...(clip.zoomBeats ?? []), ...zooms].sort((a, b) => a.at - b.at) })
            seek(zooms[0].at + 420000)
          }}
        >
          {zooms.length
            ? t('Añadir zooms', 'Add zooms') + ' (' + zooms.length + ')'
            : t('Sin espacio para más zooms', 'No room for more zooms')}
        </button>
      )}
      {keys.length > 0 && (
        <small>
          {hits.length} {t('coincidencias', 'matches')} ·{' '}
          {hits.some((h) => !h.timed)
            ? t('Tiempos estimados', 'Estimated times')
            : t('Marcas de palabra', 'Word times')}
        </small>
      )}
    </div>
  )
}
