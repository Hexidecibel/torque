// One status per asset for the map and tables, worst first.
import type { State } from './api'

export type Asset = State['assets'][number]
export type FleetStatus = 'oos' | 'insp' | 'pm' | 'ok'
export const STATUS_LABEL: Record<FleetStatus, string> = { oos: 'Out of service', insp: 'Inspection overdue', pm: 'PM due', ok: 'OK' }
export const STATUS_CHIP: Record<FleetStatus, string> = { oos: 'bad', insp: 'orange', pm: 'warn', ok: 'ok' }

export function fleetStatus(a: Asset): FleetStatus {
  if (a.oos) return 'oos'
  if (a.inspections.some((i) => i.state === 'overdue')) return 'insp'
  if (a.pm.some((p) => p.state !== 'ok')) return 'pm'
  return 'ok'
}

export const meter = (a: Asset) =>
  a.odometer != null ? `${a.odometer.toLocaleString('en-US')} mi` : a.engineHours != null ? `${a.engineHours.toLocaleString('en-US')} h` : '—'

// Due items: overdue or due-soon inspections and PM, soonest first.
export function dueItems(a: Asset) {
  const out: { label: string; days: number; overdue: boolean }[] = []
  for (const i of a.inspections) if (i.state !== 'ok') out.push({ label: i.label, days: i.daysUntilDue, overdue: i.state === 'overdue' })
  for (const p of a.pm) if (p.state !== 'ok') out.push({ label: `${p.code} ${p.label}`, days: p.daysUntilDue, overdue: p.state === 'overdue' })
  return out.sort((x, y) => x.days - y.days)
}
