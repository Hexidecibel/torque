const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const int = new Intl.NumberFormat('en-US')

export const money = (n: number) => (Number.isInteger(n) && Math.abs(n) >= 100 ? usd0.format(n) : usd2.format(n))
export const money2 = (n: number) => usd2.format(n)
export const count = (n: number) => int.format(n)
export function apiCost(n: number) {
  if (n === 0) return '$0.00'
  if (n < 0.01) return `$${n.toFixed(4)}`
  return `$${n.toFixed(3)}`
}
export function tokens(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n)
}
export function secs(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}
export function date(iso: string) {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
export function shortDate(iso: string) {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
export function time(iso: string) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })
}
export const humanize = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
export const shortId = (id: string) => (id.length > 12 ? `${id.slice(0, 5)}…${id.slice(-4)}` : id)

// Tool data shown in the trace as indented "key: value" lines, not JSON.
export function toReadable(v: unknown, indent = 0): string {
  const pad = '  '.repeat(indent)
  if (v === null || v === undefined) return 'none'
  if (typeof v !== 'object') return String(v)
  if (Array.isArray(v)) {
    if (!v.length) return 'none'
    if (v.every((x) => typeof x !== 'object' || x === null)) return v.join(', ')
    return v.map((x) => `\n${pad}- ${toReadable(x, indent + 1).replace(/^\n\s*/, '')}`).join('')
  }
  const entries = Object.entries(v as Record<string, unknown>)
  if (!entries.length) return 'none'
  return entries
    .map(([k, x]) => {
      const val = toReadable(x, indent + 1)
      return `\n${pad}${humanize(k)}: ${val.startsWith('\n') ? val : val}`
    })
    .join('')
}
