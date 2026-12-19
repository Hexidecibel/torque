// The agent's tools. Six of them READ; none of them write. The sixth,
// submit_plan, does not write either: it hands the plan back to the loop, which
// validates it and stores it as a draft. The only path to a write is a person
// clicking Apply (apply.ts), which re-checks everything.
//
// Input schemas are generated from the zod schemas in shared/schemas/tools.ts,
// and the same zod schemas validate every call before it runs. The SDK's zod
// helpers target the beta tool runner; this loop is hand-written (see loop.ts),
// so it uses z.toJSONSchema directly.
import type Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { ToolInputs, type ReadToolName, type ToolInput, type ToolName, type ToolOutput } from '../../shared/schemas'
import type { Sandbox } from '../store'
import { available, daysBetween, inspectionStatus, pmStatus, warrantyStatus } from '../domain'
import { vmrsCode } from '../../shared/vmrs'

const DESCRIPTIONS: Record<ToolName, string> = {
  get_asset:
    'Look up one asset: unit, type, year/make/model, department, upfit/body, odometer or engine hours (meter), status, out-of-service reason and days down, and its warranty status computed for today (active, expired by date, or expired by mileage, plus covered systems). Call this first for any asset you discuss.',
  get_wo_history:
    'Work order history for an asset, newest first, including any open work orders and the parts used on each. Money is in cents.',
  get_pm_status:
    'Preventive maintenance schedule status for an asset, computed for today: due date, miles or hours until due, and state (ok, due_soon, overdue).',
  get_inspection_status:
    'Safety and compliance inspection status for an asset (brake, annual state, DOT annual), computed for today: last date, due date, days until due, and state (ok, due_soon, overdue). These dates are authoritative.',
  search_parts:
    'Search the parts room. Returns part numbers, description, bin, on-hand, reserved and available quantity, unit cost in cents, core charge in cents (refundable deposit on reman parts), VMRS system code, vendor and lead time. Filter by free text, system and/or the asset type a part fits. Only part numbers returned here exist.',
  get_labor_guide:
    'Flat-rate labor times from the shop labor guide for an asset type: task, standard hours, and guide code, plus the shop rate in cents per hour. Use these hours for labor lines instead of guessing. Filter by system.',
  submit_plan:
    'Submit your proposed plan for human review. This does NOT change any records: a person sees it as a diff and decides whether to apply it. Call exactly once, at the end.',
}

// JSON Schema for the API from a zod schema. Strips the $schema key and the
// MAX_SAFE_INTEGER bound zod puts on every z.int(), which only add tokens.
export function toInputSchema(schema: z.ZodType): Anthropic.Tool.InputSchema {
  const json = z.toJSONSchema(schema, { io: 'input', target: 'draft-2020-12' }) as Record<string, unknown>
  delete json.$schema
  const strip = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(strip)
    if (!node || typeof node !== 'object') return
    const o = node as Record<string, unknown>
    if (o.maximum === Number.MAX_SAFE_INTEGER) delete o.maximum
    if (o.minimum === Number.MIN_SAFE_INTEGER) delete o.minimum
    Object.values(o).forEach(strip)
  }
  strip(json)
  return json as Anthropic.Tool.InputSchema
}

const TOOL_ORDER: ToolName[] = [
  'get_asset',
  'get_wo_history',
  'get_pm_status',
  'get_inspection_status',
  'search_parts',
  'get_labor_guide',
  'submit_plan',
]

export const TOOLS: Anthropic.Tool[] = TOOL_ORDER.map((name, i) => ({
  name,
  description: DESCRIPTIONS[name],
  input_schema: toInputSchema(ToolInputs[name]),
  // Cache breakpoint on the LAST tool caches the whole tool list.
  ...(i === TOOL_ORDER.length - 1 ? { cache_control: { type: 'ephemeral' as const } } : {}),
}))

export class ToolInputError extends Error {}

function parseInput<N extends ToolName>(name: N, raw: unknown): ToolInput<N> {
  const r = ToolInputs[name].safeParse(raw ?? {})
  if (r.success) return r.data as ToolInput<N>
  const msg = r.error.issues
    .slice(0, 4)
    .map((i) => `${i.path.join('.') || 'input'}: ${i.message}`)
    .join('; ')
  throw new ToolInputError(`Invalid input for ${name}. ${msg}`)
}

function requireAsset(sb: Sandbox, id: string) {
  const asset = sb.asset(id)
  if (!asset) {
    throw new ToolInputError(`No asset "${id}". Known asset ids: ${sb.data.assets.map((a) => a.id).join(', ')}.`)
  }
  return asset
}

const isReadTool = (name: string): name is ReadToolName => name in ToolInputs && name !== 'submit_plan'

export function runReadTool(sb: Sandbox, name: string, rawInput: unknown): ToolOutput<ReadToolName> {
  if (!isReadTool(name)) throw new ToolInputError(`Unknown tool "${name}".`)
  switch (name) {
    case 'get_asset': {
      const a = requireAsset(sb, parseInput(name, rawInput).asset_id)
      const out: ToolOutput<'get_asset'> = {
        id: a.id,
        unit: a.unit,
        type: a.type,
        year: a.year,
        make: a.make,
        model: a.model,
        body: a.body ?? null,
        department: a.department,
        meter:
          a.engineHours != null && a.odometer == null ? 'engine hours' : a.engineHours != null ? 'odometer and engine hours' : 'odometer',
        odometer: a.odometer ?? null,
        engineHours: a.engineHours ?? null,
        status: a.status,
        outOfService: a.oos ? { since: a.oos.since, reason: a.oos.reason, daysDown: daysBetween(a.oos.since, sb.asOf) } : null,
        asOf: sb.asOf,
        warranty: warrantyStatus(a, sb.asOf),
      }
      return out
    }
    case 'get_wo_history': {
      const input = parseInput(name, rawInput)
      const a = requireAsset(sb, input.asset_id)
      const limit = input.limit ?? 8
      return { assetId: a.id, workOrders: sb.workOrdersFor(a.id).slice(0, limit) }
    }
    case 'get_pm_status': {
      const a = requireAsset(sb, parseInput(name, rawInput).asset_id)
      return { assetId: a.id, asOf: sb.asOf, odometer: a.odometer ?? null, engineHours: a.engineHours ?? null, pm: pmStatus(a, sb.asOf) }
    }
    case 'get_inspection_status': {
      const a = requireAsset(sb, parseInput(name, rawInput).asset_id)
      return { assetId: a.id, asOf: sb.asOf, inspections: inspectionStatus(a, sb.asOf) }
    }
    case 'search_parts': {
      const input = parseInput(name, rawInput)
      const q = input.query?.toLowerCase()
      const system = input.system?.toLowerCase()
      const fitsId = input.fits_asset_id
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
          partNo: p.partNo,
          description: p.description,
          system: p.system,
          fits: p.fits,
          bin: p.bin,
          qtyOnHand: p.qtyOnHand,
          qtyReserved: p.qtyReserved,
          available: available(p),
          unitCostCents: p.unitCostCents,
          coreChargeCents: p.coreChargeCents ?? 0,
          vmrs: p.vmrs ?? vmrsCode(p.system),
          vendor: p.vendor,
          leadDays: p.leadDays,
        })),
      }
    }
    case 'get_labor_guide': {
      const input = parseInput(name, rawInput)
      const a = requireAsset(sb, input.asset_id)
      const system = input.system?.toLowerCase()
      const rows = sb.data.laborGuide.filter((g) => g.fits.includes(a.type) && (!system || g.system === system))
      return {
        assetId: a.id,
        assetType: a.type,
        shopRateCents: sb.data.org.laborRateCents,
        tasks: rows.map((g) => ({ code: g.code, system: g.system, vmrs: vmrsCode(g.system), task: g.task, hours: g.hours })),
      }
    }
  }
}
