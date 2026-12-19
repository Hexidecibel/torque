// The agent's tools: input and output of each, as zod. The Anthropic tool
// definitions (server/agent/tools.ts) are generated from these, so the schema
// the model sees and the schema the server validates against are one object.
import { z } from 'zod'
import { AssetId, Cents, IsoDate, PartNo, VmrsCode } from './common'
import { AssetType, InspectionStatus, PmStatus, System, WarrantyStatus, WorkOrder } from './domain'
import { PlanSchema } from './plan'

// Forgiving on purpose: "Bus 14" and "bus-14" resolve to BUS-14 in the store.
const assetRef = z.string().trim().min(1).max(40).describe('Asset id such as BUS-14, PLOW-07 or PATROL-22. "Bus 14" style names also work.')

export const ToolInputs = {
  get_asset: z.strictObject({ asset_id: assetRef }),
  get_wo_history: z.strictObject({ asset_id: assetRef, limit: z.int().min(1).max(20).optional().describe('Max rows, default 8.') }),
  get_pm_status: z.strictObject({ asset_id: assetRef }),
  get_inspection_status: z.strictObject({ asset_id: assetRef }),
  search_parts: z.strictObject({
    query: z.string().max(120).optional().describe('Words to match in the description or part number, e.g. "brake rotor".'),
    system: z.string().max(40).optional().describe('brakes, engine, transmission, hydraulics, electrical, body, tires, lighting.'),
    fits_asset_id: assetRef.optional().describe('Only parts that fit this asset type.'),
  }),
  get_labor_guide: z.strictObject({
    asset_id: assetRef,
    system: z.string().max(40).optional().describe('brakes, engine, transmission, hydraulics, electrical.'),
  }),
  submit_plan: PlanSchema,
} as const

export type ToolName = keyof typeof ToolInputs
export const READ_TOOL_NAMES = [
  'get_asset',
  'get_wo_history',
  'get_pm_status',
  'search_parts',
  'get_inspection_status',
  'get_labor_guide',
] as const
export type ReadToolName = (typeof READ_TOOL_NAMES)[number]
export type ToolInput<N extends ToolName> = z.infer<(typeof ToolInputs)[N]>

export const ToolOutputs = {
  get_asset: z.object({
    id: AssetId,
    unit: z.string(),
    type: AssetType,
    year: z.int(),
    make: z.string(),
    model: z.string(),
    body: z.string().nullable(),
    department: z.string(),
    meter: z.enum(['odometer', 'engine hours', 'odometer and engine hours']),
    odometer: z.int().nullable(),
    engineHours: z.int().nullable(),
    status: z.string(),
    outOfService: z.object({ since: IsoDate, reason: z.string(), daysDown: z.int() }).nullable(),
    asOf: IsoDate,
    warranty: WarrantyStatus,
  }),
  get_wo_history: z.object({ assetId: AssetId, workOrders: z.array(WorkOrder) }),
  get_pm_status: z.object({
    assetId: AssetId,
    asOf: IsoDate,
    odometer: z.int().nullable(),
    engineHours: z.int().nullable(),
    pm: z.array(PmStatus),
  }),
  get_inspection_status: z.object({ assetId: AssetId, asOf: IsoDate, inspections: z.array(InspectionStatus) }),
  search_parts: z.object({
    count: z.int().nonnegative(),
    parts: z.array(
      z.object({
        partNo: PartNo,
        description: z.string(),
        system: System,
        fits: z.array(AssetType),
        bin: z.string(),
        qtyOnHand: z.int(),
        qtyReserved: z.int(),
        available: z.int(),
        unitCostCents: Cents,
        coreChargeCents: Cents,
        vmrs: VmrsCode,
        vendor: z.string(),
        leadDays: z.int(),
      }),
    ),
  }),
  get_labor_guide: z.object({
    assetId: AssetId,
    assetType: AssetType,
    shopRateCents: Cents,
    tasks: z.array(z.object({ code: z.string(), system: System, vmrs: VmrsCode, task: z.string(), hours: z.number() })),
  }),
} as const satisfies Record<ReadToolName, z.ZodType>

export type ToolOutput<N extends ReadToolName> = z.infer<(typeof ToolOutputs)[N]>

// What a failed tool call returns to the model (and shows in the trace).
export const ToolError = z.object({ error: z.string() })
