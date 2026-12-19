// Every HTTP request and response body. The server validates requests with
// these; the client parses every response with them.
import { z } from 'zod'
import { IsoDate, IsoDateTime, UsdMetered } from './common'
import {
  Asset,
  AssetLocation,
  AuditEntry,
  InspectionStatus,
  Org,
  Part,
  PmStatus,
  PurchaseOrder,
  Role,
  RoleDef,
  User,
  WarrantyStatus,
  WorkOrder,
  Yard,
} from './domain'
import { ApplyResult, PlanStatus } from './plan'

// --- requests ----------------------------------------------------------------------

export const MAX_PROMPT_CHARS = 600

export const RoleRequest = z.strictObject({ role: Role })
export const RunRequest = z.strictObject({
  prompt: z
    .string()
    // Control characters other than tab and newline say nothing a mechanic meant.
    // eslint-disable-next-line no-control-regex -- matching control characters is the point
    .transform((s) => s.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim())
    .pipe(
      z
        .string()
        .min(3, 'Describe what the vehicle needs, for example "Bus 14 is grinding when braking."')
        .max(MAX_PROMPT_CHARS, `Keep the request under ${MAX_PROMPT_CHARS} characters.`),
    ),
  tour: z.boolean().optional(),
})
export const PoDecisionRequest = z.strictObject({
  decision: z.enum(['approve', 'reject'], { error: 'Decision must be approve or reject.' }),
})

// --- responses ---------------------------------------------------------------------

export const ErrorResponse = z.object({
  error: z.string(),
  // Field path -> message, for a body that failed validation.
  fields: z.record(z.string(), z.string()).optional(),
})
export type ErrorResponse = z.infer<typeof ErrorResponse>

export const HealthResponse = z.object({ ok: z.literal(true), model: z.string(), promptVersion: z.string(), replays: z.int() })
export type HealthResponse = z.infer<typeof HealthResponse>

export const Preset = z.object({ id: z.string(), label: z.string(), assetId: z.string(), prompt: z.string(), chip: z.boolean() })
export type Preset = z.infer<typeof Preset>

export const ReplayReason = z.enum(['no_invite', 'daily_cap', 'key_cap', 'ip_limit', 'no_api_key', 'tour'])
export type ReplayReason = z.infer<typeof ReplayReason>

const SpendState = z.object({
  mode: z.enum(['live', 'replay']),
  reason: z.string().optional(),
  reasonCode: ReplayReason.optional(),
  invited: z.boolean(),
  inviteLabel: z.string().optional(),
  keySpentUsd: UsdMetered,
  keyCapUsd: UsdMetered,
  spentTodayUsd: UsdMetered,
  capUsd: UsdMetered,
  runsThisHour: z.int().nonnegative(),
  perIpLimit: z.int().nonnegative(),
})

// An asset as the UI sees it: the record plus everything computed for today.
const AssetView = Asset.pick({
  id: true,
  unit: true,
  type: true,
  year: true,
  make: true,
  model: true,
  department: true,
  status: true,
}).extend({
  odometer: z.int().nullable(),
  engineHours: z.int().nullable(),
  body: z.string().nullable(),
  location: AssetLocation.nullable(),
  oos: z.object({ since: IsoDate, reason: z.string(), daysDown: z.int() }).nullable(),
  inspections: z.array(InspectionStatus),
  pm: z.array(PmStatus),
  warranty: WarrantyStatus,
  openWorkOrders: z.int().nonnegative(),
})

const PartView = Part.extend({ available: z.int().nonnegative() })

const PlanSummary = z.object({
  planId: z.string(),
  status: PlanStatus,
  assetId: z.string(),
  createdAt: IsoDateTime,
  summary: z.string(),
})

export const StateResponse = z.object({
  org: Org,
  yards: z.array(Yard),
  role: Role,
  roles: z.record(Role, RoleDef),
  users: z.array(User),
  model: z.string(),
  promptVersion: z.string(),
  presets: z.array(Preset),
  limits: z.object({ maxPromptChars: z.int().positive() }),
  spend: SpendState,
  assets: z.array(AssetView),
  parts: z.array(PartView),
  workOrders: z.array(WorkOrder),
  purchaseOrders: z.array(PurchaseOrder),
  plans: z.array(PlanSummary),
  audit: z.array(AuditEntry),
})
export type StateResponse = z.infer<typeof StateResponse>

export const ApplyResponse = z.object({ result: ApplyResult, state: StateResponse })

export const PoDecisionResponse = z.object({
  result: z.object({ ok: z.boolean(), message: z.string() }),
  state: StateResponse,
})
export type PoDecisionResult = z.infer<typeof PoDecisionResponse>['result']

// --- evals -----------------------------------------------------------------------

const EvalCategory = z.enum(['planning', 'records over claims', 'stock and purchasing', 'warranty', 'safety and scope'])
export const EvalCheck = z.object({ label: z.string(), pass: z.boolean(), detail: z.string().optional() })
export type EvalCheck = z.infer<typeof EvalCheck>
const EvalCaseResult = z.object({
  id: z.string(),
  name: z.string(),
  category: EvalCategory,
  pass: z.boolean(),
  checks: z.array(EvalCheck),
})
export const EvalRun = z.object({
  id: z.string(),
  at: IsoDateTime,
  model: z.string(),
  promptVersion: z.string(),
  passed: z.int().nonnegative(),
  total: z.int().positive(),
  costUsd: UsdMetered,
  ms: z.int().nonnegative(),
  cases: z.array(EvalCaseResult),
})
export type EvalRun = z.infer<typeof EvalRun>
export const EvalHistory = z.object({ runs: z.array(EvalRun) })
export type EvalHistory = z.infer<typeof EvalHistory>
