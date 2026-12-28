import { useEffect, useRef, useState } from 'react'
import { AudioWaveform, Plus, Trash2, Upload, Volume2, VolumeX } from 'lucide-react'
import { maxAudioClips, type AudioAsset, type AudioClip } from '../audio.ts'
import type { Edit } from '../model.ts'
import { sourceToOutput } from '../segments.ts'
import { clock, SECOND } from '../time.ts'
import { GainEditor } from './gain-curve.tsx'
import type { Translate } from './timeline.tsx'

export function AudioClipsPanel({
  clip,
  outAt,
  totalDuration,
  t,
  change,
  seekOutput,
}: {
  clip: Edit
  outAt: number
  totalDuration: number
  t: Translate
  change: (patch: Partial<Edit>) => void
  seekOutput: (outUs: number) => void
}) {
  const [assets, setAssets] = useState<AudioAsset[]>([])
  const [selected, setSelected] = useState('')
  const [gain, setGain] = useState(-6)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const items = clip.audioClips ?? []

  useEffect(() => {
    fetch('/api/audio')
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: AudioAsset[]) => {
        setAssets(rows)
        if (rows[0]) setSelected((prev) => prev || rows[0].id)
      })
      .catch(() => {})
  }, [])

  async function upload(f: File) {
    setBusy(true)
    fail(false)
    try {
      const data = new FormData()
      data.append('audio', f)
      const res = await fetch('/api/audio', { method: 'POST', body: data })
      if (!res.ok) throw Error('FAILED')
      const created: AudioAsset = await res.json()
      setAssets((list) => [created, ...list.filter((a) => a.id !== created.id)])
      setSelected(created.id)
    } catch {
      fail(true)
    } finally {
      setBusy(false)
    }
  }

  function add() {
    const asset = assets.find((a) => a.id === selected)
    if (!asset || items.length >= maxAudioClips) return
    let n = items.length + 1
    while (items.some((c) => c.id === `sfx_${n}`)) n++
    const at = Math.max(0, Math.min(totalDuration - 50_000, Math.round(outAt)))
    const next: AudioClip = {
      id: `sfx_${n}`,
      asset: asset.id,
      anchor: 'output',
      at,
      offset: 0,
      duration: Math.min(asset.duration, Math.max(50_000, totalDuration - at)),
      gain,
    }
    change({ audioClips: [...items, next] })
  }

  return (
    <section className="audioclips-panel">
      <details>
        <summary>
          <AudioWaveform />
          {t('Audio personalizado', 'Custom audio')}
          {items.length > 0 && <small> ({items.length})</small>}
        </summary>
        <small className="hint">
          {t(
            'Importa efectos o locuciones locales y colócalos en el punto exacto del cabezal.',
            'Import local SFX or voiceovers and place them at the current playhead.',
          )}
        </small>
        <input
          ref={file}
          type="file"
          hidden
          accept="audio/*"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void upload(f)
          }}
        />
        <button
          type="button"
          className="layers-add"
          disabled={busy}
          onClick={() => file.current?.click()}
        >
          <Upload />
          {busy ? t('Importando…', 'Importing…') : t('Importar audio', 'Import audio')}
        </button>
        {error && (
          <small role="alert">
            {t('No se pudo importar el archivo de audio.', 'Could not import audio file.')}
          </small>
        )}
        {!!assets.length && (
          <>
            <select
              aria-label={t('Archivo de audio', 'Audio asset')}
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({(a.duration / SECOND).toFixed(2)} s)
                </option>
              ))}
            </select>
            <label>
              {t('Volumen', 'Gain')} · {gain} dB
              <input
                type="range"
                min={-30}
                max={3}
                step={1}
                value={gain}
                onChange={(e) => setGain(+e.target.value)}
              />
            </label>
            <button
              type="button"
              className="layers-add"
              disabled={!selected || items.length >= maxAudioClips}
              onClick={add}
            >
              <Plus />
              {t('Colocar aquí', 'Place here')}
            </button>
          </>
        )}
        {!!items.length && (
          <div className="layer-list">
            {items.map((item, i) => {
              const name = assets.find((a) => a.id === item.asset)?.name ?? item.id
              const out = item.anchor === 'source' ? sourceToOutput(clip, item.at) : item.at
              return (
                <div key={item.id}>
                  <div className={'layer-row' + (item.muted ? ' hidden-layer' : '')}>
                    <button
                      type="button"
                      className="layer-jump"
                      onClick={() => seekOutput(out ?? 0)}
                    >
                      <time>{clock(out ?? item.at, true)}</time>
                      <span>{name}</span>
                      <small>{item.gain ?? -6} dB</small>
                    </button>
                    <button
                      type="button"
                      aria-label={
                        (item.muted ? t('Activar', 'Unmute') : t('Silenciar', 'Mute')) +
                        ' ' +
                        item.id
                      }
                      onClick={() =>
                        change({
                          audioClips: items.map((c, idx) =>
                            idx === i ? { ...c, muted: !c.muted } : c,
                          ),
                        })
                      }
                    >
                      {item.muted ? <VolumeX /> : <Volume2 />}
                    </button>
                    <button
                      type="button"
                      aria-label={t('Quitar audio', 'Remove audio') + ' ' + item.id}
                      onClick={() => {
                        const next = items.filter((_, idx) => idx !== i)
                        change({ audioClips: next.length ? next : undefined })
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                  <GainEditor
                    points={item.gainCurve}
                    t={t}
                    elapsed={out === undefined ? -1 : outAt - out}
                    length={
                      out === undefined
                        ? item.duration
                        : Math.min(item.duration, Math.max(0, totalDuration - out))
                    }
                    onChange={(gainCurve) =>
                      change({
                        audioClips: items.map((c, k) => (i === k ? { ...c, gainCurve } : c)),
                      })
                    }
                  />
                </div>
              )
            })}
          </div>
        )}
      </details>
    </section>
  )
}
