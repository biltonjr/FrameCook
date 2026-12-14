export const insertModes = ['full', 'card'] as const
export type InsertMode = (typeof insertModes)[number]

export interface Cutaway {
  asset: string
  at: number
  duration: number
  offset: number
  mode?: InsertMode
}
export const maxInserts = 6
export const insertLimit = 8000000

// Shared floating B-roll showcase geometry (1080px canvas, clear of top/right safe zones).
export function insertCardBox(pictureHeight: number) {
  const width = 760
  const height = Math.min(540, Math.round((pictureHeight * 0.34) / 2) * 2)
  const x = (1080 - width) / 2
  const y = Math.round(pictureHeight * 0.145)
  return { x, y, width, height, border: 8 }
}

export function trimInserts(items: Cutaway[] | undefined, start: number, end: number) {
  return (items ?? []).flatMap((item) => {
    const at = Math.max(start, item.at)
    const duration = Math.min(end, item.at + item.duration) - at
    return duration > 0 ? [{ ...item, at, duration, offset: item.offset + at - item.at }] : []
  })
}
export function available(items: Cutaway[], at: number, end: number) {
  if (items.length >= maxInserts || items.some((i) => i.at <= at && i.at + i.duration > at))
    return 0
  return Math.min(insertLimit, end - at, (items.find((i) => i.at > at)?.at ?? end) - at)
}
