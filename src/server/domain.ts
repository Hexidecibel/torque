// Deterministic fleet rules. Everything here is computed from the records and
// a fixed "as of" date; nothing here asks the model anything.
//
// This is the "where would you NOT use a model" half of the design:
// inspection due dates, warranty eligibility and stock math are arithmetic on
// records, so they are code. The model reads these results through tools and
// drafts a plan; guardrails.ts then re-runs these same functions over the plan
// and flags any claim that disagrees.
import type { Asset, Part } from '../shared/types'

const DAY = 86_400_000

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso + 'T00:00:00Z') - Date.parse(fromIso + 'T00:00:00Z')) / DAY)
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10)
}

export interface InspectionStatus {
  kind: string
  label: string
  lastDate: string
  dueDate: string
  daysUntilDue: number
  state: 'overdue' | 'due_soon' | 'ok'
}

export const DUE_SOON_DAYS = 14

export function inspectionStatus(asset: Asset, asOf: string): InspectionStatus[] {
  return asset.inspections.map((i) => {
    const dueDate = addDays(i.lastDate, i.intervalDays)
    const daysUntilDue = daysBetween(asOf, dueDate)
    const state = daysUntilDue < 0 ? 'overdue' : daysUntilDue <= DUE_SOON_DAYS ? 'due_soon' : 'ok'
    return { kind: i.kind, label: i.label, lastDate: i.lastDate, dueDate, daysUntilDue, state }
  })
}

export function overdueInspectionKinds(asset: Asset, asOf: string): string[] {
  return inspectionStatus(asset, asOf).filter((s) => s.state === 'overdue').map((s) => s.kind)
}

export interface PmStatus {
  code: string
  label: string
  dueDate: string
  daysUntilDue: number
  milesUntilDue?: number
  hoursUntilDue?: number
  state: 'overdue' | 'due_soon' | 'ok'
}

export function pmStatus(asset: Asset, asOf: string): PmStatus[] {
  return asset.pm.map((p) => {
    const dueDate = addDays(p.lastDate, p.intervalDays)
    const daysUntilDue = daysBetween(asOf, dueDate)
    const milesUntilDue =
      p.intervalMiles != null && p.lastMiles != null && asset.odometer != null
        ? p.lastMiles + p.intervalMiles - asset.odometer
        : undefined
    const hoursUntilDue =
      p.intervalHours != null && p.lastHours != null && asset.engineHours != null
        ? p.lastHours + p.intervalHours - asset.engineHours
        : undefined
    const overdue = daysUntilDue < 0 || (milesUntilDue ?? 1) < 0 || (hoursUntilDue ?? 1) < 0
    const soon =
      daysUntilDue <= DUE_SOON_DAYS ||
      (milesUntilDue != null && milesUntilDue <= 500) ||
      (hoursUntilDue != null && hoursUntilDue <= 25)
    return {
      code: p.code, label: p.label, dueDate, daysUntilDue, milesUntilDue, hoursUntilDue,
      state: overdue ? 'overdue' : soon ? 'due_soon' : 'ok',
    }
  })
}

export interface WarrantyStatus {
  hasWarranty: boolean
  plan?: string
  active: boolean
  reason: string
  covers: string[]
}

export function warrantyStatus(asset: Asset, asOf: string): WarrantyStatus {
  const w = asset.warranty
  if (!w) return { hasWarranty: false, active: false, reason: 'No warranty on record', covers: [] }
  if (daysBetween(asOf, w.expires) < 0) {
    return { hasWarranty: true, plan: w.plan, active: false, reason: `Expired by date on ${w.expires}`, covers: w.covers }
  }
  if (w.maxMiles != null && asset.odometer != null && asset.odometer > w.maxMiles) {
    return {
      hasWarranty: true, plan: w.plan, active: false,
      reason: `Expired by mileage: ${asset.odometer.toLocaleString('en-US')} mi is over the ${w.maxMiles.toLocaleString('en-US')} mi limit`,
      covers: w.covers,
    }
  }
  return { hasWarranty: true, plan: w.plan, active: true, reason: `Active until ${w.expires}${w.maxMiles ? ` or ${w.maxMiles.toLocaleString('en-US')} mi` : ''}`, covers: w.covers }
}

export function warrantyCovers(asset: Asset, asOf: string, system: string): boolean {
  const s = warrantyStatus(asset, asOf)
  return s.active && s.covers.includes(system)
}

export function available(part: Part): number {
  return Math.max(0, part.qtyOnHand - part.qtyReserved)
}
