import { formatCents } from '../../shared/money'

// Every amount on the wire is integer cents.
export const money = formatCents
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
export const humanize = (s: string) =>
  s
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`)
    .replace(/\bpo\b/g, 'PO')
    .replace(/^\w/, (c) => c.toUpperCase())

// Meter readings, one formatter everywhere. The data keeps `odometer` (miles)
// and `engineHours`; the UI says Odometer / Engine hours, "88,412 mi", "2,310 h".
type MeterKind = 'odometer' | 'engineHours'
const METER_LABEL: Record<MeterKind, string> = { odometer: 'Odometer', engineHours: 'Engine hours' }
const METER_UNIT: Record<MeterKind, string> = { odometer: 'mi', engineHours: 'h' }
export const meterValue = (kind: MeterKind, n: number) => `${Math.round(n).toLocaleString('en-US')} ${METER_UNIT[kind]}`
export function meterReadings(a: { odometer?: number | null; engineHours?: number | null }) {
  return (['odometer', 'engineHours'] as const).flatMap((kind) => {
    const n = a[kind]
    return n == null ? [] : [{ kind, label: METER_LABEL[kind], text: meterValue(kind, Number(n)) }]
  })
}
// Tool-data fields that hold a meter number, by unit.
const METER_FIELDS: Record<string, MeterKind> = {
  odometer: 'odometer',
  maxMiles: 'odometer',
  intervalMiles: 'odometer',
  lastMiles: 'odometer',
  milesUntilDue: 'odometer',
  engineHours: 'engineHours',
  intervalHours: 'engineHours',
  lastHours: 'engineHours',
  hoursUntilDue: 'engineHours',
}
export function meterField(key: string, v: unknown): string | undefined {
  const kind = METER_FIELDS[key]
  return kind && typeof v === 'number' ? meterValue(kind, v) : undefined
}
// get_asset's `meter` names which meters exist; the labelled readings say it already.
export const HIDDEN_FIELDS = new Set(['meter'])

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
    .filter(([k]) => !HIDDEN_FIELDS.has(k))
    .map(([k, x]) => {
      const val = meterField(k, x) ?? toReadable(x, indent + 1)
      return `\n${pad}${humanize(k)}: ${val}`
    })
    .join('')
}
