import type { hookSounds, HookSoundTiming, VoicePreset, WordSoundMode } from './sound.ts'
import type { hookMotions, hookStyles } from './hooks.ts'
import type { ZoomBeat } from './zoom.ts'
import type { Cue } from './captions.ts'
export interface PlatformPostOverride {
  title?: string
  description?: string
  hashtags?: string
}
export interface Publication {
  title: string
  description: string
  hashtags: string
  platforms?: Partial<Record<import('./layout.ts').Platform, PlatformPostOverride>>
}
export interface CamRect {
  x: number
  y: number
  w: number
  h: number
}
export interface Shot {
  at: number
  x: number
  y?: number
  smooth?: boolean
  layout?: import('./layout.ts').Layout
  splitX?: number
  splitRatio?: number
}
export interface Edit {
  direction?: import('./direction.ts').Direction
  captionMotion?: (typeof import('./emphasis.ts').captionMotions)[number]
  captionTheme?: import('./callouts.ts').CaptionTheme
  captionScale?: number
  captionFont?: import('./callouts.ts').CaptionFont
  highlightColor?: string
  keywordColor?: string
  progressBar?: boolean
  callouts?: import('./callouts.ts').Callout[]
  layers?: import('./layers.ts').Layer[]
  sourceAudio?: import('./audio.ts').SourceAudio[]
  audioClips?: import('./audio.ts').AudioClip[]
  keywords?: string[]
  inserts?: import('./cutaways.ts').Cutaway[]
  wordSound?: WordSoundMode
  wordLevel?: number
  voice?: VoicePreset
  graphics?: import('./graphics.ts').Graphics
  post?: Publication
  music?: import('./music.ts').Mix
  title: string
  start: number
  end: number
  segments?: import('./segments.ts').Segment[]
  x: number
  y?: number
  layout?: import('./layout.ts').Layout
  splitX?: number
  splitRatio?: number
  camRect?: CamRect
  safePlatform?: import('./layout.ts').Platform
  wordWindow?: 1 | 2 | 4
  overlay?: string
  overlayDeclaration?: import('./campaign.ts').OverlayDeclaration
  brandOverlay?: string
  panelImage?: string
  captionBand?: boolean
  zoom?: number
  zoomBeats?: ZoomBeat[]
  holdAt?: number
  shots?: Shot[]
  style: 'gold' | 'white' | 'karaoke' | 'off'
  position: number
  hook: string
  hookSound?: (typeof hookSounds)[number]
  hookSoundAt?: HookSoundTiming
  hookLevel?: number
  hookMotion?: (typeof hookMotions)[number]
  hookStyle?: (typeof hookStyles)[number]
  hookDuration?: number
  hookTop?: number
}
export interface Project {
  montage?: import('./montage.ts').Montage
  derivedFrom?: { project: string; version: number; uncertain?: number[] }
  campaign?: import('./campaign.ts').Campaign | null
  origin?: {
    project: string
    version: number
    index: number
    parts: { start: number; end: number }[]
  }
  container?: 'webm' | 'mp4'
  id: string
  version: number
  name: string
  duration: number
  width: number
  height: number
  cues: Cue[]
  clips: Edit[]
}
export interface Job {
  id: string
  project: string
  version: number
  index: number
  label: string
  status: 'waiting' | 'running' | 'done' | 'failed'
  progress: number
  error?: string
  renderVersion?: number
  encoder?: string
  motion?: 'animating' | 'cached' | 'rendered'
  metrics?: {
    elapsedMs: number
    diskBytes: number
    syncDeltaMs?: number
    cachedSegments?: number
    totalSegments?: number
    peakRssKiB?: number
  }
}
export type Summary = Pick<Project, 'id' | 'name' | 'version' | 'duration'>

export function shotAt(clip: Edit, time: number) {
  return clip.shots?.findLast((s) => s.at <= time)
}

export function layoutAt(clip: Edit, time: number): import('./layout.ts').Layout {
  const shot = clip.shots?.findLast((s) => s.at <= time && s.layout !== undefined)
  return shot?.layout ?? clip.layout ?? 'fill'
}

export function splitXAt(clip: Edit, time: number): number {
  const shot = clip.shots?.findLast((s) => s.at <= time && s.splitX !== undefined)
  return shot?.splitX ?? clip.splitX ?? 75
}

export function splitRatioAt(clip: Edit, time: number): number {
  const shot = clip.shots?.findLast((s) => s.at <= time && s.splitRatio !== undefined)
  return shot?.splitRatio ?? clip.splitRatio ?? 50
}

// A smooth keyframe interpolates from the preceding anchor. Camera cuts snap.
export function panSegments(clip: Edit) {
  const points = [
    { at: clip.start, x: shotAt(clip, clip.start)?.x ?? clip.x },
    ...(clip.shots ?? []).filter((s) => s.at > clip.start && s.at < clip.end),
  ]
  return points.map((point, i) => {
    const next = points[i + 1]
    return { ...point, until: next?.at ?? clip.end, to: next?.smooth ? next.x : point.x }
  })
}
export function panAt(clip: Edit, time: number) {
  if (time < clip.start) return shotAt(clip, time)?.x ?? clip.x
  const s = panSegments(clip).findLast((s) => s.at <= time)!
  return s.x + (s.to - s.x) * Math.min(1, (time - s.at) / (s.until - s.at))
}

export function panYSegments(clip: Edit) {
  const fallback = clip.y ?? 50
  const startY = shotAt(clip, clip.start)?.y ?? fallback
  const points = [{ at: clip.start, y: startY, smooth: false }]
  let lastY = startY
  for (const s of clip.shots ?? []) {
    if (s.at <= clip.start || s.at >= clip.end) continue
    const y = s.y ?? lastY
    points.push({ at: s.at, y, smooth: !!s.smooth })
    lastY = y
  }
  return points.map((point, i) => {
    const next = points[i + 1]
    return { ...point, until: next?.at ?? clip.end, to: next?.smooth ? next.y : point.y }
  })
}
export function panYAt(clip: Edit, time: number) {
  if (time < clip.start) return shotAt(clip, time)?.y ?? clip.y ?? 50
  const s = panYSegments(clip).findLast((s) => s.at <= time)!
  return s.y + (s.to - s.y) * Math.min(1, (time - s.at) / (s.until - s.at))
}
