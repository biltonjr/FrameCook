import { z } from 'zod'

export const panelId = z.string().regex(/^[a-f0-9]{64}$/)
export const panelWidth = 1080
export const panelHeight = 960
export const panelFileLimit = 25_000_000

export interface PanelImage {
  id: string
  name: string
  width: number
  height: number
}
