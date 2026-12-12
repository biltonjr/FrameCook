export const SECOND = 1_000_000

export function clock(us: number, precise = false) {
  const ms = Math.max(0, Math.round(us / 1000))
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
  return (
    (ms >= 3600000 ? pad(ms / 3600000) + ':' : '') +
    pad((ms / 60000) % 60) +
    ':' +
    pad((ms / 1000) % 60) +
    (precise ? '.' + String(ms % 1000).padStart(3, '0') : '')
  )
}
