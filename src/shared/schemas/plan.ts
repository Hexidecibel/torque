// The Plan is the ONLY thing the agent can produce that leads to a write.
//
// The model never touches the store. It reads through the read tools and then
// proposes one of these through the `submit_plan` tool. The server validates
// it with this schema; a plan that does not parse is shown to the user as a
// failed run ("plan_invalid"), never silently retried, because a retry that
// happens to pass would hide exactly the kind of drift an eval should catch.
//
// Ids in a plan are checked against the records by the guardrails, not by
// shape here: a made-up part number should reach the person as a visible
// UNKNOWN_PART flag, not disappear into a parse error.
import { z } from 'zod'
import { Cents, IsoDateTime, PlanId, PoId, RunId, WorkOrderId } from './common'
import { LaborLine, Permission, PoStatus, Priority, Role, System } from './domain'

const ModelId = z.string().min(1).max(40)

const PartReservation = z.object({
  partNo: ModelId,
  qty: z.int().positive().max(500),
  reason: z.string().max(200).optional(),
})

const PoRequest = z.object({
  partNo: ModelId,
  qty: z.int().positive().max(500),
  estimatedUnitCostCents: Cents.describe('Your estimate per unit in cents. Routing always uses the catalog price.'),
  reason: z.string().min(3).max(300),
})

export const PlanSchema = z.object({
  assetId: ModelId.describe('Asset id exactly as returned by get_asset, e.g. BUS-14.'),
  summary: z
    .string()
    .min(10)
    .max(600)
    .describe('Two to four plain sentences for the person approving: what is wrong, what you propose, anything blocking.'),
  // The model's claims about the records. Guardrails recompute each of these
  // from the data and flag any disagreement.
  claims: z.object({
    overdueInspections: z
      .array(z.string().max(40))
      .max(10)
      .describe('Inspection kinds (e.g. "brake", "dot_annual") that get_inspection_status reported as overdue. Empty if none.'),
    warrantyCovered: z
      .boolean()
      .describe('True only if the asset warranty is active today (date AND mileage) and covers the system being repaired.'),
  }),
  workOrder: z
    .object({
      title: z.string().min(3).max(140),
      system: System,
      priority: Priority.describe('Use "safety" for anything touching brakes, steering or an overdue safety inspection.'),
      notes: z.string().max(800).optional(),
    })
    .nullable()
    .describe('The draft work order to create, or null if no work order is needed.'),
  laborLines: z.array(LaborLine).max(12),
  partReservations: z
    .array(PartReservation)
    .max(12)
    .describe('Parts to reserve from stock. Only part numbers returned by search_parts, and only up to the available quantity.'),
  poRequests: z.array(PoRequest).max(6).describe('Purchase requests for parts that are short. Only part numbers returned by search_parts.'),
  warrantyClaim: z
    .object({ system: System, note: z.string().max(400) })
    .nullable()
    .describe('Set when the repair should go to the warranty provider instead of in-house parts. Null otherwise.'),
  openQuestions: z.array(z.string().max(300)).max(6).describe('Anything a human must decide or check before applying. Empty if none.'),
})
export type Plan = z.infer<typeof PlanSchema>

// --- what the guardrails say about a plan ------------------------------------------

const FlagSeverity = z.enum(['block', 'warn', 'info'])

export const GuardrailFlag = z.object({
  code: z.string().regex(/^[A-Z_]+$/),
  severity: FlagSeverity,
  message: z.string(),
  // A few words for the plan view, "Caught: ..." style. The message stays the full story.
  short: z.string().optional(),
  // What the records say vs what the plan said, so the UI can show both.
  expected: z.string().optional(),
  claimed: z.string().optional(),
})
export type GuardrailFlag = z.infer<typeof GuardrailFlag>

const PoRoute = z.object({
  partNo: z.string(),
  qty: z.int().positive(),
  unitCostCents: Cents,
  totalCents: Cents,
  // From the catalog cost and the review threshold, never the model's estimate.
  route: z.enum(['auto_submit', 'review']),
})

export const PlanCheck = z.object({
  flags: z.array(GuardrailFlag),
  poRouting: z.array(PoRoute),
  permission: z.object({ role: Role, allowed: z.boolean(), missing: z.array(Permission) }),
  estimatedCost: z.object({ laborCents: Cents, partsCents: Cents, poCents: Cents }),
})
export type PlanCheck = z.infer<typeof PlanCheck>

export const ApplyResult = z.object({
  ok: z.boolean(),
  planId: z.string(),
  role: Role,
  blockedReasons: z.array(z.string()),
  // True when the plan is stale or expired: the fix is a fresh plan, not a different seat.
  replan: z.boolean().optional(),
  created: z.object({
    workOrderId: WorkOrderId.optional(),
    reservations: z.array(z.object({ partNo: z.string(), qty: z.int().positive() })),
    purchaseOrders: z.array(z.object({ id: PoId, partNo: z.string(), totalCents: Cents, status: PoStatus })),
  }),
})
export type ApplyResult = z.infer<typeof ApplyResult>

export const PlanStatus = z.enum(['draft', 'applied', 'blocked', 'discarded'])

export const StoredPlan = z.object({
  planId: PlanId,
  runId: z.union([RunId, z.literal('replay')]),
  createdAt: IsoDateTime,
  createdByRole: Role,
  plan: PlanSchema,
  check: PlanCheck,
  status: PlanStatus,
  applyResult: ApplyResult.optional(),
  // Record versions the plan was drafted against ("asset:BUS-14" -> 3). Apply
  // refuses if any of them moved since.
  basis: z.record(z.string(), z.int().nonnegative()),
})
export type StoredPlan = z.infer<typeof StoredPlan>
