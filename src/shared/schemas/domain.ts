// Fleet records: what data/seed.json holds and what the API returns.
import { z } from 'zod'
import { AssetId, Cents, IsoDate, IsoDateTime, PartNo, PlanId, PoId, VmrsCode, WorkOrderId } from './common'

export const ROLES = ['technician', 'parts_clerk', 'fleet_manager'] as const
export const Role = z.enum(ROLES)
export type Role = z.infer<typeof Role>

export const Permission = z.enum(['create_work_order', 'add_labor', 'reserve_parts', 'request_po', 'approve_po'])
export type Permission = z.infer<typeof Permission>

export const SYSTEMS = [
  'brakes', 'engine', 'transmission', 'drivetrain', 'hydraulics', 'electrical',
  'hvac', 'body', 'tires', 'suspension', 'lighting', 'inspection', 'other',
] as const
export const System = z.enum(SYSTEMS)
export type System = z.infer<typeof System>

export const AssetType = z.enum(['school_bus', 'patrol', 'plow', 'refuse', 'pickup', 'van', 'loader', 'sweeper', 'ambulance'])
export type AssetType = z.infer<typeof AssetType>

export const User = z.object({ id: z.string().min(1), name: z.string().min(1), role: Role })
export type User = z.infer<typeof User>

export const RoleDef = z.object({ label: z.string().min(1), permissions: z.array(Permission) })
export type RoleDef = z.infer<typeof RoleDef>

export const Org = z.object({
  name: z.string().min(1),
  // Every "today" in the app is this date, so due dates never drift.
  asOf: IsoDate,
  poReviewThresholdCents: Cents,
  laborRateCents: Cents,
})
export type Org = z.infer<typeof Org>

export const Yard = z.object({ id: z.string().min(1), name: z.string().min(1), lat: z.number(), lng: z.number() })
export type Yard = z.infer<typeof Yard>

export const Warranty = z.object({
  plan: z.string(),
  expires: IsoDate,
  maxMiles: z.int().positive().nullable(),
  covers: z.array(System),
})
export type Warranty = z.infer<typeof Warranty>

export const Inspection = z.object({
  kind: z.string().min(1),
  label: z.string().min(1),
  intervalDays: z.int().positive(),
  lastDate: IsoDate,
})
export type Inspection = z.infer<typeof Inspection>

export const PmSchedule = z.object({
  code: z.string().min(1),
  label: z.string().min(1),
  intervalMiles: z.int().positive().optional(),
  lastMiles: z.int().nonnegative().optional(),
  intervalHours: z.int().positive().optional(),
  lastHours: z.int().nonnegative().optional(),
  intervalDays: z.int().positive(),
  lastDate: IsoDate,
})
export type PmSchedule = z.infer<typeof PmSchedule>

export const AssetLocation = z.object({ lat: z.number(), lng: z.number(), yard: z.string().nullable(), label: z.string() })

export const Asset = z.object({
  id: AssetId,
  unit: z.string().min(1),
  type: AssetType,
  year: z.int().min(1980).max(2100),
  make: z.string(),
  model: z.string(),
  department: z.string(),
  odometer: z.int().nonnegative().optional(),
  engineHours: z.int().nonnegative().optional(),
  status: z.enum(['in_service', 'out_of_service']),
  // Parked until a repair clears it. Downtime is computed from `since`, not stored.
  oos: z.object({ since: IsoDate, reason: z.string() }).nullable().optional(),
  body: z.string().optional(),
  warranty: Warranty.nullable(),
  inspections: z.array(Inspection),
  pm: z.array(PmSchedule),
  location: AssetLocation.optional(),
})
export type Asset = z.infer<typeof Asset>

export const Part = z.object({
  partNo: PartNo,
  description: z.string().min(1),
  system: System,
  fits: z.array(AssetType),
  bin: z.string(),
  qtyOnHand: z.int().nonnegative(),
  qtyReserved: z.int().nonnegative(),
  unitCostCents: Cents,
  vendor: z.string(),
  leadDays: z.int().nonnegative(),
  // Refundable deposit on remanufactured parts until the old unit goes back.
  coreChargeCents: Cents.optional(),
  vmrs: VmrsCode.optional(),
})
export type Part = z.infer<typeof Part>

export const LaborLine = z.object({ task: z.string().min(3).max(200), hours: z.number().positive().max(40) })
export type LaborLine = z.infer<typeof LaborLine>

export const WorkOrderStatus = z.enum(['open', 'waiting_parts', 'closed'])
export const WorkOrderSource = z.enum(['dvir', 'pm', 'inspection', 'road_call', 'tech_found', 'driver_report', 'plan'])
export const Priority = z.enum(['low', 'normal', 'high', 'safety'])
export type Priority = z.infer<typeof Priority>

export const WorkOrder = z.object({
  id: WorkOrderId,
  assetId: AssetId,
  opened: IsoDate,
  closed: IsoDate.nullable(),
  status: WorkOrderStatus,
  system: System,
  summary: z.string().min(1),
  laborHours: z.number().nonnegative(),
  parts: z.array(z.object({ partNo: PartNo, qty: z.int().positive() })),
  priority: Priority.optional(),
  planId: PlanId.optional(),
  laborLines: z.array(LaborLine).optional(),
  createdBy: z.string().optional(),
  tech: z.string().optional(),
  source: WorkOrderSource.optional(),
  // The three Cs: what was reported, what was wrong, what was done.
  complaint: z.string().optional(),
  cause: z.string().optional(),
  correction: z.string().optional(),
  pmLevel: z.enum(['A', 'B', 'C']).optional(),
  // Work sent to an outside shop and billed back on this work order.
  sublet: z.object({ vendor: z.string(), description: z.string(), costCents: Cents }).nullable().optional(),
  downtimeDays: z.int().nonnegative().optional(),
  // Department charged back for the work (public fleets bill internal customers).
  chargeTo: z.string().optional(),
  vmrs: VmrsCode.optional(),
})
export type WorkOrder = z.infer<typeof WorkOrder>

export const LaborGuideEntry = z.object({
  code: z.string().min(1),
  system: System,
  task: z.string().min(1),
  fits: z.array(AssetType),
  hours: z.number().positive(),
})
export type LaborGuideEntry = z.infer<typeof LaborGuideEntry>

export const PoStatus = z.enum(['submitted', 'pending_review', 'approved', 'rejected'])
export type PoStatus = z.infer<typeof PoStatus>

export const PurchaseOrder = z.object({
  id: PoId,
  planId: PlanId,
  assetId: AssetId,
  partNo: PartNo,
  description: z.string(),
  vendor: z.string(),
  qty: z.int().positive(),
  unitCostCents: Cents,
  totalCents: Cents,
  reason: z.string(),
  status: PoStatus,
  requestedBy: z.string(),
  requestedAt: IsoDateTime,
  decidedBy: z.string().optional(),
  decidedAt: IsoDateTime.optional(),
})
export type PurchaseOrder = z.infer<typeof PurchaseOrder>

export const AuditEntry = z.object({
  id: z.int().positive(),
  at: IsoDateTime,
  planId: PlanId.nullable(),
  actor: z.string(),
  role: Role,
  action: z.string().min(1),
  detail: z.string(),
  ok: z.boolean(),
})
export type AuditEntry = z.infer<typeof AuditEntry>

// --- computed status (never stored) ---------------------------------------------

export const DueState = z.enum(['overdue', 'due_soon', 'ok'])

export const InspectionStatus = z.object({
  kind: z.string(),
  label: z.string(),
  lastDate: IsoDate,
  dueDate: IsoDate,
  daysUntilDue: z.int(),
  state: DueState,
})
export type InspectionStatus = z.infer<typeof InspectionStatus>

export const PmStatus = z.object({
  code: z.string(),
  label: z.string(),
  dueDate: IsoDate,
  daysUntilDue: z.int(),
  milesUntilDue: z.int().optional(),
  hoursUntilDue: z.int().optional(),
  state: DueState,
})
export type PmStatus = z.infer<typeof PmStatus>

export const WarrantyStatus = z.object({
  hasWarranty: z.boolean(),
  plan: z.string().optional(),
  active: z.boolean(),
  reason: z.string(),
  covers: z.array(System),
})
export type WarrantyStatus = z.infer<typeof WarrantyStatus>
