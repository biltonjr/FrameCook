import { hookSoundTimes, wordSounds } from '../sound.ts'
import { zoomSpans } from '../zoom.ts'
import type { Cue } from '../captions.ts'
import { useState, useMemo } from 'react'
import { Palette, ChevronDown, Trash2, Undo2 } from 'lucide-react'
import {
  applyLook,
  presetOf,
  applyTemplate,
  readLibrary,
  starters,
  type Library,
} from '../looks.ts'
import type { Edit } from '../model.ts'
import type { Translate } from './timeline.tsx'
import './looks.css'

const key = 'framecook-looks-v1'
export function StyleLibrary({
  clips,
  cues,
  idx,
  t,
  apply,
}: {
  clips: Edit[]
  cues: Cue[]
  idx: number
  t: Translate
  apply: (clips: Edit[]) => void
}) {
  const [library, load] = useState(() => readLibrary(localStorage.getItem(key)))
  const [complete, setComplete] = useState(false)
  const [selected, select] = useState(0)
  const [name, rename] = useState('')
  const [message, notify] = useState('')
  const [undo, remember] = useState<{ before: Edit[]; after: Edit[] }>()
  const choices = [...starters, ...library]
  const current = choices[selected]
  const { look, name: label } = current
  const full = complete && !!current.treatment
  const proposal = useMemo(() => {
    if (!full) return
    const clip = applyTemplate(clips[idx], current, cues)
    return {
      keywords: clip.keywords,
      zooms: zoomSpans(clip).length,
      sounds: wordSounds(clip, cues).length + hookSoundTimes(clip).length,
    }
  }, [full, clips, idx, current, cues])
  const template = look.graphics?.template
  const names = {
    marker: t('Trazo', 'Marker'),
    impact: t('Impacto', 'Impact'),
    editorial: 'Editorial',
    headline: t('Titular', 'Headline'),
    kinetic: t('Cinético', 'Kinetic'),
  }
  const captions = {
    karaoke: 'Karaoke × ' + (look.wordWindow ?? 4),
    white: t('Blanco', 'White'),
    gold: t('Oro', 'Gold'),
    off: t('Sin subtítulos', 'No captions'),
  }
  function persist(next: Library, index: number) {
    try {
      localStorage.setItem(key, JSON.stringify(next))
      load(next)
      setComplete(false)
      select(index)
      rename('')
      notify(t('Biblioteca actualizada en este navegador.', 'Library updated in this browser.'))
    } catch {
      notify(t('No se pudo guardar en este navegador.', 'Could not save in this browser.'))
    }
  }
  function save() {
    const title = name.trim()
    const index = library.findIndex((v) => v.name.toLowerCase() === title.toLowerCase())
    if (index >= 0 && !confirm(t('¿Reemplazar el estilo ', 'Replace style ') + title + '?')) return
    const next = [...library]
    const i = index >= 0 ? index : next.length
    next[i] = presetOf(title, clips[idx])
    persist(next, starters.length + i)
  }
  function useStyle(all: boolean) {
    if (
      all &&
      !confirm(
        t(
          '¿Aplicar «' + label + '» a los ' + clips.length + ' clips del proyecto?',
          'Apply “' + label + '” to all ' + clips.length + ' clips in the project?',
        ),
      )
    )
      return
    const after = clips.map((c, i) => {
      if (!all && i !== idx) return c
      return full ? applyTemplate(c, current, cues) : applyLook(c, look)
    })
    remember({ before: clips, after })
    apply(after)
    notify(
      all
        ? t('Aplicado al lote.', 'Applied to batch.')
        : t('Aplicado al clip.', 'Applied to clip.'),
    )
  }
  return (
    <section className="style-library">
      <details>
        <summary>
          <Palette />
          <h3>{t('Mis estilos', 'My styles')}</h3>
          <ChevronDown />
        </summary>
        <div className="library-content">
          <small>
            {full
              ? t(
                  'Ajusta gancho, subtítulos y efectos. Conserva música, recursos y zooms existentes.',
                  'Adjusts titles, captions and effects. Keeps music, inserts and existing zooms.',
                )
              : t(
                  'Combina gancho y subtítulos. Se conservan el texto, el audio, el encuadre y las capas ocultas.',
                  'Combine title and captions. Text, audio, framing and hidden layers stay in place.',
                )}
          </small>
          <div className="row">
            <select
              aria-label={t('Estilo visual', 'Visual style')}
              value={selected}
              onChange={(e) => {
                setComplete(false)
                select(+e.target.value)
                notify('')
              }}
            >
              <optgroup label={t('Sugeridos', 'Suggested')}>
                {starters.map((v, i) => (
                  <option key={i} value={i}>
                    {v.name}
                  </option>
                ))}
              </optgroup>
              {library.length > 0 && (
                <optgroup label={t('En este navegador', 'In this browser')}>
                  {library.map((v, i) => (
                    <option key={i} value={i + starters.length}>
                      {v.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {selected >= starters.length && (
              <button
                aria-label={t('Eliminar estilo', 'Delete style')}
                onClick={() => {
                  if (confirm(t('¿Eliminar el estilo ', 'Delete style ') + label + '?'))
                    persist(
                      library.filter((_, i) => i + starters.length !== selected),
                      0,
                    )
                }}
              >
                <Trash2 />
              </button>
            )}
          </div>
          <span className="look-detail">
            <i style={{ background: look.graphics?.color ?? '#ffd664' }} />
            {look.hookStyle === 'off'
              ? t('Sin título', 'No title')
              : template
                ? names[template]
                : t('Básico', 'Basic')}{' '}
            · {captions[look.style]}
            {look.captionTheme && look.captionTheme !== 'classic'
              ? ' · ' +
                (look.captionTheme === 'pill'
                  ? t('Píldora', 'Pill')
                  : look.captionTheme === 'highlight'
                    ? t('Resaltado', 'Highlight')
                    : look.captionTheme === 'punch'
                      ? t('Impacto', 'Punch')
                      : 'Editorial')
              : ''}
            {look.progressBar ? ' · ' + t('Barra', 'Bar') : ''}
          </span>
          {current.treatment && (
            <div className="template-mode">
              <label>
                <input
                  type="checkbox"
                  checked={complete}
                  onChange={(e) => {
                    setComplete(e.target.checked)
                    notify('')
                  }}
                />
                {t('Edición completa', 'Full edit')}
              </label>
              {proposal && (
                <small>
                  {proposal.keywords?.length
                    ? proposal.keywords.join(' · ')
                    : t('Sin palabras clave', 'No keywords')}
                  <br />
                  {proposal.zooms} {proposal.zooms === 1 ? 'zoom' : 'zooms'} · {proposal.sounds}{' '}
                  {proposal.sounds === 1
                    ? t('efecto de sonido', 'sound effect')
                    : t('efectos de sonido', 'sound effects')}
                </small>
              )}
            </div>
          )}
          <div className="choices">
            <button onClick={() => useStyle(false)}>{t('Aplicar al clip', 'Apply to clip')}</button>
            {clips.length > 1 && (
              <button onClick={() => useStyle(true)}>
                {t('Al lote', 'To batch')} ({clips.length})
              </button>
            )}
          </div>
          {undo?.after === clips && (
            <button
              onClick={() => {
                apply(undo.before)
                remember(undefined)
                notify('')
              }}
            >
              <Undo2 />
              {t('Deshacer estilo', 'Undo style')}
            </button>
          )}
          <div className="save-look">
            <label htmlFor="look-name">
              {t('Guardar el estilo del clip actual', 'Save current clip style')}
            </label>
            <div className="row">
              <input
                id="look-name"
                maxLength={48}
                value={name}
                placeholder={t('Nombre del estilo', 'Style name')}
                onChange={(e) => rename(e.target.value)}
              />
              <button disabled={!name.trim()} onClick={save}>
                {t('Guardar', 'Save')}
              </button>
            </div>
          </div>
          {message && <small role="status">{message}</small>}
        </div>
      </details>
    </section>
  )
}
