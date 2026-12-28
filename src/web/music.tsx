import { useState, useRef, useEffect, useMemo, type RefObject } from 'react'
import { Music2, Upload, RotateCcw } from 'lucide-react'
import {
  musicGain,
  speechWindows,
  trackTime,
  mixFor,
  moods,
  maxMusicDuration,
  type Window,
  type Mix,
  type Track,
  type Mood,
} from '../music.ts'
import { recommendation } from '../campaign.ts'
import { voicePresets, type VoicePreset } from '../sound.ts'
import { clipCues, clipDuration, sourceToOutput } from '../segments.ts'
import { SECOND, clock } from '../time.ts'
import type { Edit, Project } from '../model.ts'
import { GainEditor } from './gain-curve.tsx'
import type { Translate } from './timeline.tsx'

export function MusicPanel({
  clip,
  p,
  t,
  change,
  video,
  at,
  muted,
  replay,
}: {
  clip: Edit
  p: Project
  t: Translate
  change: (patch: Partial<Edit>) => void
  video: RefObject<HTMLVideoElement | null>
  at: number
  muted: boolean
  replay: () => void
}) {
  const [tracks, setTracks] = useState<Track[]>([])
  const [mood, setMood] = useState<Mood>('neutral')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [activity, setActivity] = useState<Window[]>([])
  const m = clip.music
  const length = clipDuration(clip)
  const suggested = recommendation(p.campaign, tracks)
  const chosen = tracks.find((v) => v.id === m?.track)
  const names = {
    neutral: t('Neutra', 'Neutral'),
    focus: t('Enfoque', 'Focus'),
    energy: t('Energía', 'Energy'),
    calm: t('Calma', 'Calm'),
  }
  const words = useMemo(
    () => speechWindows(clipCues(clip, p.cues), 0, length),
    [clip, p.cues, length],
  )
  const fetchEnergy = !words.length && !!m?.enabled && !!m.duck && length <= maxMusicDuration
  useEffect(() => {
    setActivity([])
    if (!fetchEnergy) return
    const ctrl = new AbortController()
    fetch('/api/projects/' + p.id + '/activity?start=' + clip.start + '&end=' + clip.end, {
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : []))
      .then(setActivity)
      .catch(() => {})
    return () => ctrl.abort()
  }, [p.id, clip.start, clip.end, fetchEnergy])
  useEffect(() => {
    fetch('/api/music')
      .then((r) => r.json())
      .then(setTracks)
      .catch(() => fail(true))
  }, [])
  const relative = sourceToOutput(clip, at) ?? -1
  const volume = m ? musicGain(m, words.length ? words : activity, relative, length) : 0
  const ready =
    m?.enabled &&
    chosen &&
    !muted &&
    relative >= 0 &&
    relative < length &&
    length <= maxMusicDuration
  // Drive a streaming track from the main video clock, including pauses and scrubbing.
  useEffect(() => {
    const bed = audio.current,
      v = video.current
    if (!bed || !v) return
    let waiting = false,
      frame = 0,
      stopped = false
    const pause = () => {
      cancelAnimationFrame(frame)
      waiting = true
      bed.pause()
    }
    const resume = () => {
      waiting = false
      cancelAnimationFrame(frame)
      tick()
    }
    const tick = () => {
      if (!ready || !m || waiting || v.paused || v.seeking || v.ended) bed.pause()
      else if (bed.readyState >= 1) {
        const elapsed = sourceToOutput(clip, v.currentTime * SECOND) ?? -1
        if (elapsed < 0 || elapsed >= length) bed.pause()
        else {
          const time = trackTime(m, elapsed) / SECOND
          bed.volume = musicGain(m, words.length ? words : activity, elapsed, length)
          if (!bed.seeking && (Math.abs(bed.currentTime - time) > 0.075 || bed.paused))
            bed.currentTime = time
          if (bed.paused && !stopped)
            void bed.play().catch((e) => {
              if (e.name !== 'AbortError') {
                stopped = true
                fail(true)
              }
            })
        }
      }
      if (ready && !waiting && !v.paused && !v.ended) frame = requestAnimationFrame(tick)
    }
    v.addEventListener('waiting', pause)
    v.addEventListener('playing', resume)
    v.addEventListener('pause', pause)
    tick()
    return () => {
      cancelAnimationFrame(frame)
      v.removeEventListener('waiting', pause)
      v.removeEventListener('playing', resume)
      v.removeEventListener('pause', pause)
      bed.pause()
    }
  }, [video, !!ready, m, words, activity, clip.start, length])
  function adjust(fields: Partial<Mix>) {
    if (m) change({ music: { ...m, ...fields } })
  }
  async function upload(f: File) {
    setBusy(true)
    fail(false)
    try {
      const data = new FormData()
      data.append('audio', f)
      data.append('mood', mood)
      const response = await fetch('/api/music', { method: 'POST', body: data })
      if (!response.ok) throw Error()
      const row: Track = await response.json()
      setTracks((list) => [row, ...list.filter((t) => t.id !== row.id)])
    } catch {
      fail(true)
    } finally {
      setBusy(false)
    }
  }
  function slider(
    key: 'start' | 'end' | 'gain' | 'duck' | 'fadeIn' | 'fadeOut',
    name: string,
    min: number,
    max: number,
    db = false,
  ) {
    if (!m) return null
    const value = m[key]
    return (
      <label>
        <span className="row">
          {name}
          <output>{db ? value + ' dB' : Number((value / SECOND).toFixed(2)) + ' s'}</output>
        </span>
        <input
          type="range"
          aria-label={name}
          min={min}
          max={max}
          step={db ? 1 : 'any'}
          value={value}
          onChange={(e) => adjust({ [key]: Math.round(+e.target.value) })}
        />
      </label>
    )
  }
  const voiceLabels: Record<VoicePreset, string> = {
    off: t('Original', 'Original'),
    clean: t('Limpia', 'Clean'),
    punch: t('Potente', 'Punch'),
  }
  const activeVoice: VoicePreset = clip.voice ?? 'off'
  return (
    <section className="music">
      <div className="row">
        <Music2 />
        <h3>{t('Audio y música', 'Audio & music')}</h3>
        {chosen && (
          <button className="audition" title={t('Probar mezcla', 'Preview mix')} onClick={replay}>
            <RotateCcw />
          </button>
        )}
      </div>
      <div className="voice-polish">
        <small>{t('Tratamiento de voz (al exportar)', 'Voice polish (on export)')}</small>
        <div className="choices" role="group" aria-label={t('Tratamiento de voz', 'Voice polish')}>
          {voicePresets.map((mode) => (
            <button
              key={mode}
              className={activeVoice === mode ? 'chosen' : ''}
              aria-pressed={activeVoice === mode}
              onClick={() => change({ voice: mode === 'off' ? undefined : mode })}
            >
              {voiceLabels[mode]}
            </button>
          ))}
        </div>
        {activeVoice !== 'off' && (
          <small>
            {activeVoice === 'punch'
              ? t(
                  'Realce vocal, compresión firme y volumen uniforme (-14 LUFS).',
                  'Vocal presence EQ, tighter compression and -14 LUFS loudness.',
                )
              : t(
                  'Filtro de graves, compresión suave y nivel estable (-14 LUFS).',
                  'High-pass filter, gentle compression and steady -14 LUFS loudness.',
                )}
          </small>
        )}
      </div>
      <audio
        ref={audio}
        src={chosen ? '/api/music/' + chosen.id : undefined}
        preload="metadata"
        onError={() => {
          if (chosen) fail(true)
        }}
      />
      <select
        aria-label={t('Pista musical', 'Music track')}
        value={m?.track ?? ''}
        onChange={(e) => {
          const row = tracks.find((v) => v.id === e.target.value)
          fail(false)
          change({ music: row ? mixFor(row) : undefined })
        }}
      >
        <option value="">{t('Sin pista', 'No track')}</option>
        {tracks.map((row) => (
          <option value={row.id} key={row.id}>
            {row.name} · {names[row.mood]}
          </option>
        ))}
      </select>
      {suggested && suggested.id !== chosen?.id && (
        <button onClick={() => change({ music: mixFor(suggested) })}>
          {t('Sugerencia de campaña', 'Campaign suggestion')} · {suggested.name}
        </button>
      )}
      {m && chosen && (
        <>
          <div className="choices">
            {[false, true].map((enabled) => (
              <button
                key={String(enabled)}
                className={enabled === m.enabled ? 'chosen' : ''}
                aria-pressed={enabled === m.enabled}
                onClick={() => adjust({ enabled })}
              >
                {enabled ? t('Con música', 'Music on') : t('Sin música', 'Music off')}
              </button>
            ))}
          </div>
          <div className="mix-level">
            <span
              style={{
                width: volume ? Math.max(0, 100 + 20 * Math.log10(volume) * 2) + '%' : '0%',
              }}
            />
          </div>
          {slider('gain', t('Volumen musical', 'Music gain'), -48, 0, true)}
          <GainEditor
            points={m.gainCurve}
            elapsed={relative}
            length={length}
            t={t}
            onChange={(gainCurve) => adjust({ gainCurve })}
          />
          {slider('duck', t('Bajar al hablar', 'Voice ducking'), 0, 24, true)}
          <small>
            {words.length
              ? t('Sigue los tiempos de la transcripción.', 'Follows transcript timing.')
              : t('Se estima según el nivel de audio.', 'Estimated from audio level.')}
          </small>
          <div className="bounds">
            {slider('fadeIn', t('Entrada', 'Fade in'), 0, Math.min(length, 10e6))}
            {slider('fadeOut', t('Salida', 'Fade out'), 0, Math.min(length, 10e6))}
          </div>
          <details>
            <summary>
              {t('Recorte y bucle', 'Trim and loop')} · {clock(m.end - m.start)}
            </summary>
            {slider('start', t('Desde', 'From'), 0, m.end - 500000)}
            {slider('end', t('Hasta', 'To'), m.start + 500000, chosen.duration)}
            <small>
              {t(
                'El tramo se repite hasta el final del clip.',
                'The selection repeats until the end of the clip.',
              )}
            </small>
          </details>
          {length > maxMusicDuration && (
            <small role="alert">
              {t(
                'La mezcla admite clips de hasta 5 minutos.',
                'Music accepts clips up to 5 minutes.',
              )}
            </small>
          )}
        </>
      )}
      <details>
        <summary>{t('Importar música', 'Import music')}</summary>
        <small>
          {t(
            'Usa una pista autorizada de hasta 5 min y 100 MiB. Tras importar, elígela en la lista.',
            'Use authorized audio up to 5 min and 100 MiB. Select it from the list after importing.',
          )}
        </small>
        <label>
          {t('Ambiente', 'Mood')}
          <select value={mood} onChange={(e) => setMood(e.target.value as Mood)}>
            {moods.map((v) => (
              <option value={v} key={v}>
                {names[v]}
              </option>
            ))}
          </select>
        </label>
        <input
          hidden
          type="file"
          ref={file}
          accept="audio/*"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void upload(f)
            e.target.value = ''
          }}
        />
        <button className="new" disabled={busy} onClick={() => file.current?.click()}>
          <Upload />
          {busy ? t('Importando…', 'Importing…') : t('Elegir audio', 'Choose audio')}
        </button>
      </details>
      {error && (
        <small role="alert">
          {t(
            'Revisa el archivo, su duración y la conexión local.',
            'Check the file, duration and local connection.',
          )}
        </small>
      )}
    </section>
  )
}
