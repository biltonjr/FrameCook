import type { Edit } from './model.ts'

export const spokenCaptions = {
  style: 'karaoke',
  wordWindow: 2,
  captionTheme: 'highlight',
} as const

// Caption-only patches. Keep framing, branding, music and word timings on the clip.
export const captionPresets = [
  {
    name: 'Sun',
    highlightColor: '#ffd664',
    captionFont: 'auto',
    captionScale: 100,
    captionMotion: 'still',
  },
  {
    name: 'Tide',
    highlightColor: '#73e4d3',
    captionFont: 'modern',
    captionScale: 98,
    captionMotion: 'still',
  },
  {
    name: 'Ink',
    highlightColor: '#252338',
    captionFont: 'serif',
    captionScale: 96,
    captionMotion: 'still',
  },
  {
    name: 'Byte',
    highlightColor: '#8ccaff',
    captionFont: 'mono',
    captionScale: 94,
    captionMotion: 'keys',
  },
  {
    name: 'Pulse',
    highlightColor: '#c4fa55',
    captionFont: 'bold',
    captionScale: 112,
    captionMotion: 'all',
  },
  {
    name: 'Pop',
    highlightColor: '#ff9bc6',
    captionFont: 'bold',
    captionScale: 108,
    captionMotion: 'keys',
  },
] as const satisfies readonly (Partial<Edit> & { name: string })[]

export function captionPatch({ name: _name, ...values }: (typeof captionPresets)[number]) {
  return { ...spokenCaptions, ...values }
}
