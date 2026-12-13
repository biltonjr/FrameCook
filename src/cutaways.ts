export interface Cutaway {
  asset: string
  at: number
  duration: number
  offset: number
}
export const maxInserts = 6
export const insertLimit = 8000000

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
