// Types shared by the server and the client. No runtime code lives here except
// small constants, so the client bundle does not pull in server logic.
import type { Plan } from './plan'

export type Role = 'technician' | 'parts_clerk' | 'fleet_manager'
export const ROLES: Role[] = ['technician', 'parts_clerk', 'fleet_manager']

export type Permission =
  | 'create_work_order'
  | 'add_labor'
  | 'reserve_parts'
  | 'request_po'
  | 'approve_po'

export interface Warranty {
  plan: string
  expires: string
  maxMiles: number | null
  covers: string[]
}

export interface InspectionDef {
  kind: string
  label: string
  intervalDays: number
  lastDate: string
}

export interface PmDef {
  code: string
  label: string
  intervalMiles?: number
  lastMiles?: number
  intervalHours?: number
  lastHours?: number
  intervalDays: number
  lastDate: string
}

export interface Asset {
  id: string
  unit: string
  type: string
  year: number
  make: string
  model: string
  department: string
  odometer?: number
  engineHours?: number
  status: string
  // Out of service: the unit is parked until a repair clears it. `since` is
  // when it went down, so downtime is computed, not stored.
  oos?: { since: string; reason: string } | null
  // Upfit / body on the chassis, e.g. a refuse packer body.
  body?: string
  warranty: Warranty | null
  inspections: InspectionDef[]
  pm: PmDef[]
  // Where the unit is parked (yard id) or last seen in the field (yard null).
  location?: { lat: number; lng: number; yard: string | null; label: string }
}

export interface Yard { id: string; name: string; lat: number; lng: number }

export interface Part {
  partNo: string
  description: string
  system: string
  fits: string[]
  bin: string
  qtyOnHand: number
  qtyReserved: number
  unitCost: number
  vendor: string
  leadDays: number
  // Refundable deposit charged on remanufactured parts until the old unit
  // (the core) is returned to the vendor.
  coreCharge?: number
  vmrs?: string
}

export interface WorkOrder {
  id: string
  assetId: string
  opened: string
  closed: string | null
  status: string
  system: string
  summary: string
  laborHours: number
  parts: { partNo: string; qty: number }[]
  priority?: string
  planId?: string
  laborLines?: { task: string; hours: number }[]
  createdBy?: string
  // Technician who did (or is doing) the work.
  tech?: string
  // Where the work came from: a driver's DVIR defect, a scheduled PM, an
  // inspection finding, a road call, or something a tech found.
  source?: 'dvir' | 'pm' | 'inspection' | 'road_call' | 'tech_found' | 'driver_report' | 'plan'
  // The three Cs: what was reported, what was wrong, what was done.
  complaint?: string
  cause?: string
  correction?: string
  pmLevel?: 'A' | 'B' | 'C'
  // Work sent to an outside shop, billed back on this work order.
  sublet?: { vendor: string; description: string; cost: number } | null
  // Days the unit was unavailable because of this work order.
  downtimeDays?: number
  // Department charged back for the labor and parts (public-sector fleets
  // bill their internal customers).
  chargeTo?: string
  vmrs?: string
}

export interface LaborGuideEntry {
  code: string
  system: string
  task: string
  fits: string[]
  hours: number
}

export interface PurchaseOrder {
  id: string
  planId: string
  assetId: string
  partNo: string
  description: string
  vendor: string
  qty: number
  unitCost: number
  total: number
  reason: string
  status: 'submitted' | 'pending_review' | 'approved' | 'rejected'
  requestedBy: string
  requestedAt: string
  decidedBy?: string
  decidedAt?: string
}

export interface Seed {
  org: { name: string; asOf: string; poReviewThreshold: number; laborRate: number }
  yards?: Yard[]
  users: { id: string; name: string; role: Role }[]
  roles: Record<Role, { label: string; permissions: Permission[] }>
  assets: Asset[]
  parts: Part[]
  workOrders: WorkOrder[]
  laborGuide?: LaborGuideEntry[]
}

// --- guardrails --------------------------------------------------------------

export type FlagSeverity = 'block' | 'warn' | 'info'

export interface GuardrailFlag {
  code: string
  severity: FlagSeverity
  message: string
  // What the records say, so the UI can show "model said X, records say Y".
  expected?: string
  claimed?: string
}

export interface PlanCheck {
  flags: GuardrailFlag[]
  // Deterministic routing for each PO line, computed from the catalog cost and
  // the review threshold, never from the model's estimate.
  poRouting: { partNo: string; qty: number; unitCost: number; total: number; route: 'auto_submit' | 'review' }[]
  // Permission check for a given role.
  permission: { role: Role; allowed: boolean; missing: Permission[] }
  estimatedCost: { labor: number; parts: number; po: number }
}

// --- trace events (SSE) ------------------------------------------------------

export type RunMode = 'live' | 'replay' | 'mock'

export type TraceEvent =
  | { type: 'run_started'; runId: string; mode: RunMode; model: string; prompt: string; replayOf?: string; reason?: string }
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; id: string; name: string; output: unknown; isError: boolean; ms: number }
  | { type: 'plan'; planId: string; plan: Plan; check: PlanCheck }
  | { type: 'plan_invalid'; issues: string[]; raw: unknown }
  | { type: 'usage'; turn: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; costUsd: number }
  | { type: 'error'; message: string }
  | { type: 'done'; costUsd: number; turns: number; ms: number; outcome: 'plan' | 'no_plan' | 'plan_invalid' | 'error' | 'refusal' }

export interface SpendStatus {
  mode: 'live' | 'replay'
  reason?: string
  spentTodayUsd: number
  capUsd: number
  runsThisHour: number
  perIpLimit: number
}

export interface AuditEntry {
  id: number
  at: string
  planId: string | null
  actor: string
  role: Role
  action: string
  detail: string
  ok: boolean
}

export interface StoredPlan {
  planId: string
  runId: string
  createdAt: string
  createdByRole: Role
  plan: Plan
  check: PlanCheck
  status: 'draft' | 'applied' | 'blocked' | 'discarded'
  applyResult?: ApplyResult
}

export interface ApplyResult {
  ok: boolean
  planId: string
  role: Role
  blockedReasons: string[]
  created: { workOrderId?: string; reservations: { partNo: string; qty: number }[]; purchaseOrders: { id: string; partNo: string; total: number; status: PurchaseOrder['status'] }[] }
}
