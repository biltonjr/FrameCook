import { useEffect, useRef, useState } from 'react'
import type { Edit, Project } from '../model.ts'
import { audioSegments, clipSegments, type PlacedSegment } from '../segments.ts'
import { clock } from '../time.ts'
import type { RenderedVariant } from './compare.tsx'
import type { Translate } from './timeline.tsx'

// Prepare only the selected pair on request. The server serializes preview renders.
export function useDraftPair(
  p: Project,
  a: RenderedVariant | undefined,
  b: RenderedVariant | undefined,
  t: Translate,
) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    setUrls({})
    fail('')
    wait(false)
    return () => request.current?.abort()
  }, [a?.job, b?.job, p.version])
  function url(item: RenderedVariant) {
    return item.draft ? urls[item.job] : '/api/jobs/' + item.job + '/clip.mp4'
  }
  async function prepare() {
    if (!a || !b || busy) return
    const controller = new AbortController()
    request.current = controller
    wait(true)
    fail('')
    try {
      const prepared: Record<string, string> = {}
      for (const item of [a, b]) {
        if (!item.draft || prepared[item.job]) continue
        const response = await fetch('/api/projects/' + p.id + '/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            version: p.version,
            index: item.index,
            clip: item.clip,
            cues: p.cues,
          }),
        })
        const data = await response.json()
        if (!response.ok || !data.url) throw Error(data.error)
        prepared[item.job] = data.url
      }
      if (!controller.signal.aborted) setUrls(prepared)
    } catch (e) {
      if (!controller.signal.aborted)
        fail(
          e instanceof Error && e.message === 'STALE_DIRECTION'
            ? t(
                'Revisa las marcas de dirección de los borradores.',
                'Check the draft direction marks.',
              )
            : t(
                'No se pudo preparar la comparación. Vuelve a intentar.',
                'Could not prepare comparison. Try again.',
              ),
        )
    } finally {
      if (!controller.signal.aborted) wait(false)
    }
  }
  return { prepare, busy, error, url, ready: !!(a && b && url(a) && url(b)) }
}

export function SourceTimes({ clip, t }: { clip: Edit; t: Translate }) {
  const ranges = (spans: PlacedSegment[]) =>
    spans.map((s) => (
      <div key={s.index}>
        <time>{clock(s.outStart, true)}</time> → {clock(s.start, true)} – {clock(s.end, true)}
      </div>
    ))
  return (
    <details className="source-times">
      <summary>{t('Tiempos de origen', 'Source ranges')}</summary>
      <small>{t('Montaje → Original', 'Output → Source')}</small>
      <b>{t('Imagen', 'Picture')}</b>
      {ranges(clipSegments(clip))}
      <b>Audio</b>
      {ranges(audioSegments(clip))}
    </details>
  )
}
