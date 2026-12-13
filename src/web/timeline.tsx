import { clipBounds, clipSegments } from '../segments.ts'
import { zoomSpans } from '../zoom.ts'
import { useEffect, useState } from 'react'
import { Captions, AudioLines, Scissors } from 'lucide-react'
import { clock, SECOND } from '../time.ts'
import type { Edit, Project } from '../model.ts'

export type Translate = (es: string, en: string) => string

export function Timeline({
  project,
  marks,
  clip,
  at,
  seek,
  t,
}: {
  marks: ReturnType<typeof import('../direction.ts').direct>['marks']
  project: Project
  clip: Edit
  at: number
  seek: (us: number) => void
  t: Translate
}) {
  const [peaks, setPeaks] = useState<number[]>([])
  const segs = clipSegments(clip)
  const bounds = clipBounds(segs)
  const span = Math.max(500000, bounds.end - bounds.start)
  const left = Math.max(0, bounds.start - Math.round(span * 0.12))
  const right = Math.min(project.duration, bounds.end + Math.round(span * 0.12))
  const pct = (n: number) => (100 * (n - left)) / (right - left) + '%'
  useEffect(() => {
    const ctrl = new AbortController()
    setPeaks([])
    const timer = setTimeout(() => {
      fetch('/api/projects/' + project.id + '/waveform?start=' + left + '&end=' + right, {
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : []))
        .then(setPeaks)
        .catch(() => {})
    }, 300)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [project.id, left, right])
  const groups = Array.from({ length: Math.min(peaks.length, 430) }, (_, i) => {
    const per = Math.max(1, peaks.length / 430)
    return Math.max(1, ...peaks.slice(Math.floor(i * per), Math.ceil((i + 1) * per)))
  })
  return (
    <section className="timeline">
      <div className="tracks">
        <Scissors />
        <Captions />
        <AudioLines />
      </div>
      <div className="strip">
        <div className="ruler">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>{clock(left + ((right - left) * i) / 6, right - left < 7 * SECOND)}</span>
          ))}
        </div>
        <div className="track">
          {project.cues
            .filter((c) => c.end > left && c.start < right)
            .map((c) => (
              <span
                key={c.start}
                style={{
                  left: pct(c.start),
                  width: (100 * (c.end - c.start)) / (right - left) + '%',
                }}
              >
                {c.text}
              </span>
            ))}
        </div>
        <div className="sound">
          {groups.map((peak, i) => (
            <i key={i} style={{ height: Math.sqrt(peak) * 9 + '%' }} />
          ))}
        </div>
        {segs.map((s) => (
          <div
            key={s.index}
            className={'region' + (segs.length > 1 ? ' multi' : '')}
            style={{
              left: pct(s.start),
              right: (100 * (right - s.end)) / (right - left) + '%',
            }}
          >
            {segs.length > 1 && <b className="seg-order">{s.index + 1}</b>}
          </div>
        ))}
        {zoomSpans(clip).map((span) => (
          <div
            key={span.at}
            className="zoom-span"
            style={{
              left: pct(span.at),
              width: (100 * (span.end - span.at)) / (right - left) + '%',
            }}
          />
        ))}
        {clip.shots?.map(
          (s) =>
            s.at > left &&
            s.at < right && <div key={s.at} className="marker" style={{ left: pct(s.at) }} />,
        )}
        {marks.map(
          (m, i) =>
            m.at !== undefined &&
            !m.issue &&
            !m.step.disabled && (
              <i className="direction-tick" key={i} style={{ left: pct(m.at) }} />
            ),
        )}
        {at >= left && at <= right && <div className="pointer" style={{ left: pct(at) }} />}
        <input
          type="range"
          className="scrub"
          aria-label={t('Posición en la línea de tiempo', 'Timeline playhead')}
          min={left}
          max={right}
          step={1000}
          value={at}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
    </section>
  )
}
