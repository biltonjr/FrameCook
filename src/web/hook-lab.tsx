import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { designs, type Design } from '../graphics.ts'
import { buildHookVariants, hookVariantSpec } from '../hooklab.ts'
import { hookSounds } from '../sound.ts'
import { SourceRange, type RangeFields, readSeconds } from './source-audio.tsx'
import type { CompareProps } from './compare.tsx'

export function HookLab({ p, index, t, api, onCreated }: CompareProps) {
  const [opening, setOpening] = useState('')
  const [picture, setPicture] = useState({ start: '', end: '' })
  const [audio, setAudio] = useState({ start: '', end: '' })
  const [labIdx, setLabIdx] = useState(index)
  const [labHook, setLabHook] = useState('')
  const [labTemplate, setLabTemplate] = useState<Design | ''>('')
  const [labBadge, setLabBadge] = useState('')
  const [labSound, setLabSound] = useState<(typeof hookSounds)[number] | ''>('')
  const [labRender, setLabRender] = useState(false)
  const [labBusy, setLabBusy] = useState(false)
  const [labNote, setLabNote] = useState('')
  const base = p.clips[labIdx]
  const graphics = {
    ...(labTemplate ? { template: labTemplate } : {}),
    ...(labBadge.trim() ? { badge: labBadge.trim() } : {}),
  }
  const range = (f: RangeFields) => ({ start: readSeconds(f.start), end: readSeconds(f.end) })
  const variant = {
    ...(opening === 'audio' || opening === 'both' ? { openingAudio: range(audio) } : {}),
    ...(opening === 'picture' || opening === 'both' ? { openingPicture: range(picture) } : {}),
    ...(opening === 'both' ? { creative: true } : {}),
    ...(Object.keys(graphics).length ? { graphics } : {}),
    ...(labHook.trim() ? { hook: labHook.trim() } : {}),
    ...(labSound ? { hookSound: labSound } : {}),
  }
  const problems = {
    INVALID_RANGE: t(
      'Revisa los tiempos de origen y la duración. La imagen no puede repetir el tramo que sigue.',
      'Check source times and duration. Picture cannot overlap the remaining footage.',
    ),
    TOO_MANY_CLIPS: t('Has alcanzado el límite de clips.', 'Clip limit reached.'),
    IDENTICAL_VARIANT: t(
      'Estos ajustes son idénticos al original.',
      'These settings match the original.',
    ),
    MULTIPLE_VARIABLES: t(
      'Cambia solo el gancho o solo el sonido.',
      'Change only the hook or only the sound.',
    ),
    INACTIVE_HOOK: t(
      'Activa el cartel inicial para probar esta variante.',
      'Enable the opening title to test this variant.',
    ),
  }

  function problem() {
    if (!base || !Object.keys(variant).length) return
    const parsed = hookVariantSpec.safeParse(variant)
    if (!parsed.success) return problems.INVALID_RANGE
    try {
      buildHookVariants(p, labIdx, [parsed.data])
    } catch (error) {
      const key = error instanceof Error ? error.message : ''
      return Object.hasOwn(problems, key)
        ? problems[key as keyof typeof problems]
        : problems.INVALID_RANGE
    }
  }
  const issue = problem()

  async function createVariant() {
    if (issue || !base || !Object.keys(variant).length) return
    setLabBusy(true)
    setLabNote('')
    try {
      const result = await api('projects/' + p.id + '/hook-lab', 'POST', {
        version: p.version,
        index: labIdx,
        variants: [variant],
        render: labRender,
      })
      setOpening('')
      setLabHook('')
      setLabTemplate('')
      setLabBadge('')
      setLabSound('')
      setLabNote(
        t('Variante creada', 'Variant created') +
          ' (#' +
          (result.createdIndices[0] + 1) +
          ')' +
          (labRender ? ' · ' + t('En cola', 'Queued') : ''),
      )
      onCreated?.(result.project, result.createdIndices[0])
    } catch {
      setLabNote(t('No se pudo crear la variante.', 'Could not create variant.'))
    } finally {
      setLabBusy(false)
    }
  }

  return (
    <div className="hook-lab">
      <div className="row">
        <Sparkles />
        <b>{t('Hook Lab · Nueva variante', 'Hook Lab · New variant')}</b>
      </div>
      <div className="hook-lab-grid">
        <label>
          {t('Clip base', 'Base clip')}
          <select value={labIdx} onChange={(e) => setLabIdx(+e.target.value)}>
            {p.clips.map((c, ci) => (
              <option key={ci} value={ci}>
                #{ci + 1} · {c.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Gancho alternativo', 'Alternative hook')}
          <input
            maxLength={80}
            placeholder={t('Ej. ¿Por qué nadie habla de esto?', 'e.g. Why nobody talks about this')}
            value={labHook}
            onChange={(e) => setLabHook(e.target.value)}
          />
        </label>
        <label>
          {t('Plantilla del gancho', 'Hook template')}
          <select
            value={labTemplate}
            onChange={(e) => setLabTemplate(e.target.value as Design | '')}
          >
            <option value="">{t('Igual al base', 'Same as base')}</option>
            {designs.map((design) => (
              <option key={design} value={design}>
                {design}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Etiqueta del gancho', 'Hook badge')}
          <input
            maxLength={32}
            placeholder={t('Igual al base', 'Same as base')}
            value={labBadge}
            onChange={(e) => setLabBadge(e.target.value)}
          />
        </label>
        <label>
          {t('Sonido del gancho', 'Hook sound')}
          <select
            value={labSound}
            onChange={(e) => setLabSound(e.target.value as (typeof hookSounds)[number] | '')}
          >
            <option value="">{t('Igual al base', 'Same as base')}</option>
            {hookSounds.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Reemplazar al inicio', 'Replace at start')}
          <select value={opening} onChange={(e) => setOpening(e.target.value)}>
            <option value="">{t('Conservar montaje', 'Keep edit')}</option>
            <option value="audio">{t('Audio del original', 'Source dialogue')}</option>
            <option value="picture">
              {t('Plano con su audio vinculado', 'Shot with linked audio')}
            </option>
            <option value="both">
              {t('Imagen y voz · alternativa creativa', 'Picture and voice · creative alternative')}
            </option>
          </select>
        </label>
      </div>
      {opening && (
        <div className="lab-ranges">
          {(opening === 'picture' || opening === 'both') && (
            <section>
              <b>{t('Imagen de origen', 'Source picture')}</b>
              <SourceRange value={picture} onChange={setPicture} t={t} />
            </section>
          )}
          {(opening === 'audio' || opening === 'both') && (
            <section>
              <b>{t('Audio de origen', 'Source audio')}</b>
              <SourceRange value={audio} onChange={setAudio} t={t} />
            </section>
          )}
          <small>
            {opening === 'both'
              ? t(
                  'Alternativa creativa. Evalúa la combinación sin atribuir el resultado a una sola variable.',
                  'Creative alternative. Evaluate the combination without attributing the result to one variable.',
                )
              : t(
                  'El tramo comienza en el segundo cero y conserva la duración del montaje.',
                  'The range starts at output zero and preserves the edit length.',
                )}
          </small>
        </div>
      )}
      <div className="row hook-lab-actions">
        <label className="lab-check">
          <input
            type="checkbox"
            checked={labRender}
            onChange={(e) => setLabRender(e.target.checked)}
          />
          {t('Exportar al crear', 'Queue render')}
        </label>
        <button
          type="button"
          className="primary lab-create"
          disabled={labBusy || !!issue || !base || !Object.keys(variant).length}
          onClick={() => void createVariant()}
        >
          {labBusy
            ? t('Creando…', 'Creating…')
            : opening === 'both'
              ? t('Crear alternativa', 'Create alternative')
              : t('Crear variante A/B', 'Create A/B variant')}
        </button>
      </div>
      {issue && (
        <small className="compare-warn" role="alert">
          {issue}
        </small>
      )}
      {!issue && labNote && (
        <small className="lab-note" role="status">
          {labNote}
        </small>
      )}
    </div>
  )
}
