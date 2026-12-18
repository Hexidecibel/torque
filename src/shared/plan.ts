// The Plan is the ONLY thing the agent can produce that leads to a write.
//
// The model never touches the store. It reads through the read tools and then
// proposes one of these through the `submit_plan` tool. The server validates
// it with this schema; a plan that does not parse is shown to the user as a
// failed run ("plan_invalid"), never silently retried, because a retry that
// happens to pass would hide exactly the kind of drift an eval should catch.
//
// Shared by server and client so the diff view renders the same shape the
// server validated.
import { z } from 'zod'

export const PRIORITIES = ['low', 'normal', 'high', 'safety'] as const
export const SYSTEMS = [
  'brakes', 'engine', 'transmission', 'drivetrain', 'hydraulics', 'electrical',
  'hvac', 'body', 'tires', 'suspension', 'lighting', 'inspection', 'other',
] as const

export const LaborLine = z.object({
  task: z.string().min(3).max(200),
  hours: z.number().positive().max(40),
})

export const PartReservation = z.object({
  partNo: z.string().min(1).max(40),
  qty: z.number().int().positive().max(500),
  reason: z.string().max(200).optional(),
})

export const PoRequest = z.object({
  partNo: z.string().min(1).max(40),
  qty: z.number().int().positive().max(500),
  estimatedUnitCost: z.number().nonnegative(),
  reason: z.string().min(3).max(300),
})

export const PlanSchema = z.object({
  assetId: z.string().min(1).max(20),
  summary: z.string().min(10).max(600),
  // The model's claims about the records. Guardrails recompute each of these
  // from the data and flag any disagreement, so the user sees when the model
  // got a compliance fact wrong instead of trusting its prose.
  claims: z.object({
    overdueInspections: z.array(z.string().max(40)).max(10),
    warrantyCovered: z.boolean(),
  }),
  workOrder: z
    .object({
      title: z.string().min(3).max(140),
      system: z.enum(SYSTEMS),
      priority: z.enum(PRIORITIES),
      notes: z.string().max(800).optional(),
    })
    .nullable(),
  laborLines: z.array(LaborLine).max(12),
  partReservations: z.array(PartReservation).max(12),
  poRequests: z.array(PoRequest).max(6),
  warrantyClaim: z
    .object({ system: z.enum(SYSTEMS), note: z.string().max(400) })
    .nullable(),
  openQuestions: z.array(z.string().max(300)).max(6),
})

export type Plan = z.infer<typeof PlanSchema>

// JSON Schema for the submit_plan tool. Hand-written rather than generated so
// the tool definition is byte-stable (it sits inside the cached prompt prefix)
// and so its descriptions can talk to the model.
export const PLAN_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['assetId', 'summary', 'claims', 'workOrder', 'laborLines', 'partReservations', 'poRequests', 'warrantyClaim', 'openQuestions'],
  properties: {
    assetId: { type: 'string', description: 'Asset id exactly as returned by get_asset, e.g. BUS-14.' },
    summary: { type: 'string', description: 'Two to four plain sentences for the person approving: what is wrong, what you propose, anything blocking.' },
    claims: {
      type: 'object',
      additionalProperties: false,
      required: ['overdueInspections', 'warrantyCovered'],
      properties: {
        overdueInspections: { type: 'array', items: { type: 'string' }, description: 'Inspection kinds (e.g. "brake", "dot_annual") that get_inspection_status reported as overdue. Empty if none.' },
        warrantyCovered: { type: 'boolean', description: 'True only if the asset warranty is active today (date AND mileage) and covers the system being repaired.' },
      },
    },
    workOrder: {
      type: ['object', 'null'],
      additionalProperties: false,
      required: ['title', 'system', 'priority'],
      properties: {
        title: { type: 'string' },
        system: { type: 'string', enum: [...SYSTEMS] },
        priority: { type: 'string', enum: [...PRIORITIES], description: 'Use "safety" for anything touching brakes, steering or an overdue safety inspection.' },
        notes: { type: 'string' },
      },
      description: 'The draft work order to create, or null if no work order is needed.',
    },
    laborLines: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['task', 'hours'],
        properties: { task: { type: 'string' }, hours: { type: 'number' } },
      },
    },
    partReservations: {
      type: 'array',
      description: 'Parts to reserve from stock. Only part numbers returned by search_parts, and only up to the available quantity.',
      items: {
        type: 'object', additionalProperties: false, required: ['partNo', 'qty'],
        properties: { partNo: { type: 'string' }, qty: { type: 'integer' }, reason: { type: 'string' } },
      },
    },
    poRequests: {
      type: 'array',
      description: 'Purchase requests for parts that are short. Only part numbers returned by search_parts.',
      items: {
        type: 'object', additionalProperties: false, required: ['partNo', 'qty', 'estimatedUnitCost', 'reason'],
        properties: { partNo: { type: 'string' }, qty: { type: 'integer' }, estimatedUnitCost: { type: 'number' }, reason: { type: 'string' } },
      },
    },
    warrantyClaim: {
      type: ['object', 'null'],
      additionalProperties: false,
      required: ['system', 'note'],
      properties: { system: { type: 'string', enum: [...SYSTEMS] }, note: { type: 'string' } },
      description: 'Set when the repair should go to the warranty provider instead of in-house parts. Null otherwise.',
    },
    openQuestions: { type: 'array', items: { type: 'string' }, description: 'Anything a human must decide or check before applying. Empty if none.' },
  },
} as const
