import { useEffect, useRef, useState } from 'react'
import { Film, Trash2 } from 'lucide-react'
import {
  available,
  insertCardBox,
  insertModes,
  type Cutaway,
  type InsertMode,
} from '../cutaways.ts'
import { clock, SECOND } from '../time.ts'
import type { Edit } from '../model.ts'
import type { Translate } from './timeline.tsx'
import './cutaways.css'

const url = (asset: string) => '/api/cutaways/' + asset

export function InsertPreview({
  item,
  at,
  playing,
  captionBand,
}: {
  item: Cutaway
  at: number
  playing: boolean
  captionBand?: boolean
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const time = (item.offset + at - item.at) / SECOND
  useEffect(() => {
    const el = ref.current!
    if (!playing) el.pause()
    if (!playing || Math.abs(el.currentTime - time) > 0.08) el.currentTime = time
    if (playing && el.paused && !el.ended) void el.play().catch(() => {})
  }, [time, playing])
  if (item.mode === 'card') {
    const picH = captionBand ? 1296 : 1920
    const box = insertCardBox(picH)
    const progress = Math.max(0, Math.min(1, (at - item.at) / 160000))
    const slidePx = 36 * (1 - progress) * (1 - progress)
    return (
      <video
        className="insert-preview insert-card"
        muted
        playsInline
        ref={ref}
        src={url(item.asset)}
        style={{
          left: ((box.x - box.border) / 1080) * 100 + '%',
          top: ((box.y - box.border + slidePx) / picH) * 100 + '%',
          width: ((box.width + box.border * 2) / 1080) * 100 + '%',
          height: ((box.height + box.border * 2) / picH) * 100 + '%',
        }}
      />
    )
  }
  return <video className="insert-preview" muted playsInline ref={ref} src={url(item.asset)} />
}

export function Inserts({
  clip,
  at,
  seek,
  t,
  change,
}: {
  clip: Edit
  at: number
  seek: (time: number) => void
  t: Translate
  change: (fields: Partial<Edit>) => void
}) {
  const items = clip.inserts ?? []
  const [media, choose] = useState<{ asset: string; duration: number }>()
  const [state, set] = useState<'idle' | 'busy' | 'failed'>('idle')
  const [length, size] = useState(2)
  const [offset, shift] = useState(0)
  const [mode, setMode] = useState<InsertMode>('full')
  const space = at < clip.start ? 0 : available(items, at, clip.end)
  const duration = Math.min(Math.round(length * SECOND), space, (media?.duration ?? 0) - offset)
  async function upload(file: File) {
    set('busy')
    choose(undefined)
    const body = new FormData()
    body.append('media', file)
    try {
      const res = await fetch('/api/cutaways', { method: 'POST', body })
      if (!res.ok) throw Error()
      choose(await res.json())
      shift(0)
      set('idle')
    } catch {
      set('failed')
    }
  }
  return (
    <section className="inserts">
      <div className="row">
        <Film />
        <h3>{t('Imágenes y B-roll', 'Images and B-roll')}</h3>
        <small>{items.length}/6</small>
      </div>
      <small>
        {t(
          'JPG, PNG, MP4 o WebM · primeros 8 s sin audio. Recorte central.',
          'JPG, PNG, MP4 or WebM · first 8 s muted. Center crop.',
        )}
      </small>
      <input
        aria-label={t('Archivo de apoyo', 'B-roll file')}
        type="file"
        disabled={state === 'busy'}
        accept="image/jpeg,image/png,video/mp4,video/webm"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) {
            seek(at)
            void upload(file)
          }
          e.target.value = ''
        }}
      />
      {state !== 'idle' && (
        <small role="status">
          {state === 'busy'
            ? t('Preparando…', 'Preparing…')
            : t('No se pudo importar. Hasta 100 MB.', 'Import failed. Limit 100 MB.')}
        </small>
      )}
      {media && (
        <>
          <video muted controls playsInline src={url(media.asset)} />
          <label>
            {t('Desde el segundo', 'Source offset')} · {offset / SECOND} s
            <input
              type="range"
              min={0}
              max={media.duration - 300000}
              step={50000}
              value={offset}
              onChange={(e) => {
                shift(+e.target.value)
                const video = e.target.closest('section')!.querySelector('video')!
                video.pause()
                video.currentTime = +e.target.value / SECOND
              }}
            />
          </label>
          <label>
            {t('Duración', 'Duration')} · {(Math.max(0, duration) / SECOND).toFixed(2)} s
            <input
              type="range"
              min=".3"
              max="8"
              step=".05"
              value={length}
              onChange={(e) => size(+e.target.value)}
            />
          </label>
          <div className="choices" role="group" aria-label={t('Modo de apoyo', 'Insert mode')}>
            {insertModes.map((m) => (
              <button
                key={m}
                className={mode === m ? 'chosen' : ''}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {m === 'full'
                  ? t('Pantalla completa', 'Full screen')
                  : t('Tarjeta flotante', 'Floating card')}
              </button>
            ))}
          </div>
          <button
            disabled={duration < 300000}
            className="insert-add"
            onClick={() => {
              change({
                inserts: [
                  ...items,
                  {
                    asset: media.asset,
                    at,
                    duration,
                    offset,
                    ...(mode === 'card' ? { mode: 'card' as const } : {}),
                  },
                ].sort((a, b) => a.at - b.at),
              })
              seek(at)
            }}
          >
            {duration < 300000
              ? t('Sin espacio en este punto', 'No room at this point')
              : t('Insertar aquí', 'Insert here') + ' · ' + clock(at - clip.start, true)}
          </button>
        </>
      )}
      {items.map((item) => (
        <div className="row" key={item.at}>
          <button
            disabled={item.at >= clip.end || item.at + item.duration <= clip.start}
            onClick={() => seek(Math.max(clip.start, item.at))}
          >
            {item.at >= clip.end || item.at + item.duration <= clip.start
              ? t('Fuera del corte', 'Outside trim')
              : clock(item.at - clip.start, true)}{' '}
            · {(item.duration / SECOND).toFixed(2)} s
          </button>
          <button
            title={t(
              'Alternar pantalla completa o tarjeta flotante',
              'Toggle full screen or floating card',
            )}
            onClick={() =>
              change({
                inserts: items.map((i) =>
                  i === item ? { ...i, mode: i.mode === 'card' ? undefined : 'card' } : i,
                ),
              })
            }
          >
            {item.mode === 'card' ? t('Tarjeta', 'Card') : t('Full', 'Full')}
          </button>
          <button
            aria-label={t('Quitar recurso', 'Remove insert')}
            onClick={() => change({ inserts: items.filter((i) => i !== item) })}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </section>
  )
}
