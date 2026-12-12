import type { Cue } from './captions.ts'
export interface Edit {
  title: string
  start: number
  end: number
  x: number
  zoom?: number
  holdAt?: number
  shots?: { at: number; x: number }[]
  style: 'gold' | 'white' | 'karaoke' | 'off'
  position: number
  hook: string
}
export interface Project {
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
  encoder?: string
}
export type Summary = Pick<Project, 'id' | 'name' | 'version' | 'duration'>

export function shotAt(clip: Edit, time: number) {
  return clip.shots?.findLast((s) => s.at <= time)
}
