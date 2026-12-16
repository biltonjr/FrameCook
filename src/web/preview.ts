import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { hasActiveAudioClips } from '../audio.ts'
import { hasVisibleLayers } from '../layers.ts'
import type { Edit, Project } from '../model.ts'
import type { Translate } from './timeline.tsx'

export function needsComposition(clip: Edit) {
  return !!(
    clip.sourceAudio?.length ||
    clip.segments?.length ||
    clip.shots?.length ||
    clip.graphics ||
    clip.inserts?.length ||
    clip.callouts?.length ||
    hasVisibleLayers(clip) ||
    hasActiveAudioClips(clip) ||
    clip.holdAt !== undefined ||
    clip.direction ||
    clip.overlay ||
    clip.brandOverlay
  )
}

export function usePreview(p: Project, index: number, dirty: boolean, t: Translate) {
  const clip = p.clips[index]
  const snapshot = useMemo(
    () => ({ version: p.version, index, clip, cues: p.cues }),
    [p.version, index, clip, p.cues],
  )
  const [choice, choose] = useState<boolean>()
  const [url, setUrl] = useState<string>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)

  function clear() {
    request.current?.abort()
    request.current = null
    setLoading(false)
    setUrl(undefined)
    setError('')
  }
  useLayoutEffect(() => {
    clear()
    return () => request.current?.abort()
  }, [snapshot])
  useLayoutEffect(() => choose(undefined), [index])

  async function prepare() {
    clear()
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setLoading(true)
    try {
      const path = '/api/projects/' + p.id
      const response = await fetch(path + '/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
        signal,
      })
      if (response.status === 404) {
        // A still-running older service can serve a saved, matching render.
        if (!dirty) {
          const batch = await (await fetch(path + '/batch', { signal })).json()
          const job = batch.version === p.version && batch.rows[index]?.job
          if (job && !signal.aborted) {
            setUrl('/api/jobs/' + job + '/clip.mp4')
            return
          }
        }
        throw Error('RESTART')
      }
      const result = await response.json()
      if (!response.ok || !result.url) throw Error(result.error)
      if (!signal.aborted) setUrl(result.url)
    } catch (e) {
      if (signal.aborted) return
      const code = e instanceof Error ? e.message : ''
      setError(
        code === 'RESTART'
          ? t(
              'Reinicia el servidor de Studio para activar la vista final.',
              'Restart the Studio server to enable final preview.',
            )
          : code === 'PREVIEW_BUSY'
            ? t(
                'Otra vista se está preparando. Vuelve a intentar.',
                'Another preview is being prepared. Try again.',
              )
            : code === 'STALE_DIRECTION'
              ? t('Revisa las marcas de dirección.', 'Review the direction marks.')
              : code === 'MISSING_PANEL_IMAGE'
                ? t(
                    'Elige o sube una imagen inferior para este clip.',
                    'Choose or upload a bottom image for this clip.',
                  )
                : clip.sourceAudio?.length
                  ? t(
                      'No se pudo preparar el audio de origen. Verifica que la grabación tenga sonido.',
                      'Could not prepare source dialogue. Check that the recording has audio.',
                    )
                  : t(
                      'No se pudo preparar la vista final. Reintenta o elige Rápida.',
                      'Final preview failed. Retry or select Quick.',
                    ),
      )
    } finally {
      if (!signal.aborted) {
        setLoading(false)
        request.current = null
      }
    }
  }
  return {
    enabled: !!clip.sourceAudio?.length || (choice ?? needsComposition(clip)),
    choose,
    prepare,
    clear,
    loading,
    error,
    url,
  }
}
