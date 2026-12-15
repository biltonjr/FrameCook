import { useEffect, useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import type { PanelImage } from '../panels.ts'
import type { Translate } from './timeline.tsx'

export function PanelPicker({
  panelImage,
  t,
  change,
}: {
  panelImage?: string
  t: Translate
  change: (patch: { panelImage: string }) => void
}) {
  const [panels, setPanels] = useState<PanelImage[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let alive = true
    fetch('/api/panels')
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: PanelImage[]) => {
        if (alive) setPanels(rows)
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])
  async function upload(f: File) {
    setBusy(true)
    setError(false)
    try {
      const data = new FormData()
      data.append('media', f)
      const res = await fetch('/api/panels', { method: 'POST', body: data })
      if (!res.ok) throw Error('FAILED')
      const created: PanelImage = await res.json()
      setPanels((prev) => [created, ...prev.filter((p) => p.id !== created.id)])
      change({ panelImage: created.id })
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const active = panels.find((p) => p.id === panelImage)
  return (
    <div className="split-photo-panel">
      <small>
        {t(
          'Mitad inferior · imagen 1080 × 960 (se recorta al centro)',
          'Lower half · 1080 × 960 image (center-cropped)',
        )}
      </small>
      {!panelImage && (
        <strong className="safe-warn" role="status">
          {t('Elige o sube una imagen inferior.', 'Choose or upload a bottom image.')}
        </strong>
      )}
      {panels.length > 0 && (
        <div
          className="panel-list"
          role="group"
          aria-label={t('Imágenes inferiores', 'Bottom images')}
        >
          {panels.map((p) => (
            <button
              key={p.id}
              type="button"
              className={panelImage === p.id ? 'chosen' : ''}
              aria-pressed={panelImage === p.id}
              title={p.name}
              onClick={() => change({ panelImage: p.id })}
            >
              <img alt="" src={'/api/panels/' + p.id} loading="lazy" />
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      )}
      {!loading && !panels.length && (
        <small className="hint">
          {t(
            'Aún no hay imágenes. Sube una foto relacionada con el clip.',
            'No images yet. Upload a related photo.',
          )}
        </small>
      )}
      <input
        ref={file}
        type="file"
        hidden
        aria-label={t('Archivo de imagen inferior', 'Bottom image file')}
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void upload(f)
        }}
      />
      <button type="button" className="layers-add" disabled={busy} onClick={() => file.current?.click()}>
        <Upload />
        {busy
          ? t('Importando imagen…', 'Importing image…')
          : t('Subir imagen inferior', 'Upload bottom image')}
      </button>
      {active && (
        <small className="hint">
          {t('Seleccionada: ', 'Selected: ')}
          {active.name}
        </small>
      )}
      {error && (
        <small className="safe-warn" role="alert">
          {t(
            'No se pudo importar. Usa PNG, JPG o WebP hasta 25 MB.',
            'Import failed. Use PNG, JPG or WebP up to 25 MB.',
          )}
        </small>
      )}
    </div>
  )
}
