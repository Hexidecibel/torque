// The agent's tools. Six of them READ; none of them write. The sixth,
// submit_plan, does not write either: it hands the plan back to the loop, which
// validates it and stores it as a draft. The only path to a write is a person
// clicking Apply (apply.ts), which re-checks everything.
import type Anthropic from '@anthropic-ai/sdk'
import { PLAN_JSON_SCHEMA } from '../../shared/plan'
import type { Sandbox } from '../store'
import { available, daysBetween, inspectionStatus, pmStatus, warrantyStatus } from '../domain'
import { vmrsCode } from '../../shared/vmrs'

export const READ_TOOL_NAMES = ['get_asset', 'get_wo_history', 'get_pm_status', 'search_parts', 'get_inspection_status', 'get_labor_guide'] as const
export type ReadToolName = (typeof READ_TOOL_NAMES)[number]

const assetIdProp = { asset_id: { type: 'string', description: 'Asset id such as BUS-14, PLOW-07 or PATROL-22. "Bus 14" style names also work.' } }

export const TOOLS: Anthropic.Tool[] = [
  {
    name: 'get_asset',
    description: 'Look up one asset: unit, type, year/make/model, department, upfit/body, odometer or engine hours (meter), status, out-of-service reason and days down, and its warranty status computed for today (active, expired by date, or expired by mileage, plus covered systems). Call this first for any asset you discuss.',
    input_schema: { type: 'object', additionalProperties: false, required: ['asset_id'], properties: assetIdProp },
  },
  {
    name: 'get_wo_history',
    description: 'Work order history for an asset, newest first, including any open work orders and the parts used on each.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['asset_id'],
      properties: { ...assetIdProp, limit: { type: 'integer', description: 'Max rows, default 8.' } },
    },
  },
  {
    name: 'get_pm_status',
    description: 'Preventive maintenance schedule status for an asset, computed for today: due date, miles or hours until due, and state (ok, due_soon, overdue).',
    input_schema: { type: 'object', additionalProperties: false, required: ['asset_id'], properties: assetIdProp },
  },
  {
    name: 'get_inspection_status',
    description: 'Safety and compliance inspection status for an asset (brake, annual state, DOT annual), computed for today: last date, due date, days until due, and state (ok, due_soon, overdue). These dates are authoritative.',
    input_schema: { type: 'object', additionalProperties: false, required: ['asset_id'], properties: assetIdProp },
  },
  {
    name: 'search_parts',
    description: 'Search the parts room. Returns part numbers, description, bin, on-hand, reserved and available quantity, unit cost, core charge (refundable deposit on reman parts), VMRS system code, vendor and lead time. Filter by free text, system and/or the asset type a part fits. Only part numbers returned here exist.',
    input_schema: {
      type: 'object', additionalProperties: false,
      properties: {
        query: { type: 'string', description: 'Words to match in the description or part number, e.g. "brake rotor".' },
        system: { type: 'string', description: 'brakes, engine, transmission, hydraulics, electrical, body, tires, lighting.' },
        fits_asset_id: { type: 'string', description: 'Only parts that fit this asset type.' },
      },
    },
  },
  {
    name: 'get_labor_guide',
    description: 'Flat-rate labor times from the shop labor guide for an asset type: task, standard hours, and guide code. Use these hours for labor lines instead of guessing. Filter by system.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['asset_id'],
      properties: { ...assetIdProp, system: { type: 'string', description: 'brakes, engine, transmission, hydraulics, electrical.' } },
    },
  },
  {
    name: 'submit_plan',
    description: 'Submit your proposed plan for human review. This does NOT change any records: a person sees it as a diff and decides whether to apply it. Call exactly once, at the end.',
    input_schema: PLAN_JSON_SCHEMA as unknown as Anthropic.Tool.InputSchema,
    // Cache breakpoint on the LAST tool caches the whole tool list.
    cache_control: { type: 'ephemeral' },
  },
]

export class ToolInputError extends Error {}

function str(input: Record<string, unknown>, key: string, required = true): string | undefined {
  const v = input[key]
  if (v == null || v === '') {
    if (required) throw new ToolInputError(`Missing "${key}".`)
    return undefined
  }
  if (typeof v !== 'string' || v.length > 120) throw new ToolInputError(`"${key}" must be a short string.`)
  return v
}

function requireAsset(sb: Sandbox, input: Record<string, unknown>) {
  const id = str(input, 'asset_id')!
  const asset = sb.asset(id)
  if (!asset) {
    throw new ToolInputError(`No asset "${id}". Known asset ids: ${sb.data.assets.map((a) => a.id).join(', ')}.`)
  }
  return asset
}

export function runReadTool(sb: Sandbox, name: string, rawInput: unknown): unknown {
  const input = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Record<string, unknown>
  switch (name) {
    case 'get_asset': {
      const a = requireAsset(sb, input)
      return {
        id: a.id, unit: a.unit, type: a.type, year: a.year, make: a.make, model: a.model,
        body: a.body ?? null, department: a.department,
        meter: a.engineHours != null && a.odometer == null ? 'engine hours' : a.engineHours != null ? 'odometer and engine hours' : 'odometer',
        odometer: a.odometer ?? null, engineHours: a.engineHours ?? null,
        status: a.status,
        outOfService: a.oos ? { since: a.oos.since, reason: a.oos.reason, daysDown: daysBetween(a.oos.since, sb.asOf) } : null,
        asOf: sb.asOf, warranty: warrantyStatus(a, sb.asOf),
      }
    }
    case 'get_wo_history': {
      const a = requireAsset(sb, input)
      const limit = Math.min(Math.max(Number(input.limit) || 8, 1), 20)
      return { assetId: a.id, workOrders: sb.workOrdersFor(a.id).slice(0, limit) }
    }
    case 'get_pm_status': {
      const a = requireAsset(sb, input)
      return { assetId: a.id, asOf: sb.asOf, odometer: a.odometer ?? null, engineHours: a.engineHours ?? null, pm: pmStatus(a, sb.asOf) }
    }
    case 'get_inspection_status': {
      const a = requireAsset(sb, input)
      return { assetId: a.id, asOf: sb.asOf, inspections: inspectionStatus(a, sb.asOf) }
    }
    case 'search_parts': {
      const q = str(input, 'query', false)?.toLowerCase()
      const system = str(input, 'system', false)?.toLowerCase()
      const fitsId = str(input, 'fits_asset_id', false)
      const fitsType = fitsId ? sb.asset(fitsId)?.type : undefined
      if (fitsId && !fitsType) throw new ToolInputError(`No asset "${fitsId}".`)
      const words = q ? q.split(/\s+/).filter(Boolean) : []
      const rows = sb.data.parts.filter((p) => {
        if (system && p.system !== system) return false
        if (fitsType && !p.fits.includes(fitsType)) return false
        if (words.length) {
          const hay = `${p.partNo} ${p.description}`.toLowerCase()
          if (!words.some((w) => hay.includes(w.replace(/s$/, '')))) return false
        }
        return true
      })
      return {
        count: rows.length,
        parts: rows.slice(0, 15).map((p) => ({
          partNo: p.partNo, description: p.description, system: p.system, fits: p.fits, bin: p.bin,
          qtyOnHand: p.qtyOnHand, qtyReserved: p.qtyReserved, available: available(p),
          unitCost: p.unitCost, coreCharge: p.coreCharge ?? 0, vmrs: p.vmrs ?? vmrsCode(p.system),
          vendor: p.vendor, leadDays: p.leadDays,
        })),
      }
    }
    case 'get_labor_guide': {
      const a = requireAsset(sb, input)
      const system = str(input, 'system', false)?.toLowerCase()
      const rows = (sb.data.laborGuide ?? []).filter((g) => g.fits.includes(a.type) && (!system || g.system === system))
      return {
        assetId: a.id, assetType: a.type, shopRate: sb.data.org.laborRate,
        tasks: rows.map((g) => ({ code: g.code, system: g.system, vmrs: vmrsCode(g.system), task: g.task, hours: g.hours })),
      }
    }
    default:
      throw new ToolInputError(`Unknown tool "${name}".`)
  }
}
