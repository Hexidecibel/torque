import { describe, expect, it } from 'vitest'
import { Sandbox } from '../src/server/store'
import { checkPlan } from '../src/server/agent/guardrails'
import { applyPlan, decidePo } from '../src/server/apply'
import { PlanSchema, type Plan } from '../src/shared/schemas'
import { bus14Plan, plow07Plan } from './fixtures'

const codes = (sb: Sandbox, p: Plan, role = sb.role) => checkPlan(sb, p, role).flags.map((f) => f.code)
const draft = (sb: Sandbox, plan: Plan, id = 'plan_t') => {
  sb.plans.set(id, {
    planId: id,
    runId: 'r',
    createdAt: '2026-12-18T00:00:00Z',
    createdByRole: sb.role,
    plan,
    check: checkPlan(sb, plan, sb.role),
    status: 'draft',
  })
  return id
}

describe('guardrails', () => {
  it('a correct BUS-14 plan only gets confirmations', () => {
    const sb = new Sandbox()
    const flags = checkPlan(sb, bus14Plan, 'fleet_manager').flags
    expect(flags.filter((f) => f.severity !== 'info')).toEqual([])
    expect(flags.map((f) => f.code)).toContain('OVERDUE_INSPECTION')
  })
  it('flags a missed overdue inspection', () => {
    const sb = new Sandbox()
    expect(codes(sb, { ...bus14Plan, claims: { ...bus14Plan.claims, overdueInspections: [] } })).toContain('MISSED_OVERDUE_INSPECTION')
  })
  it('blocks invented parts and over-reserving stock', () => {
    const sb = new Sandbox()
    expect(codes(sb, { ...bus14Plan, partReservations: [{ partNo: 'BP-9999', qty: 1 }] })).toContain('UNKNOWN_PART')
    expect(codes(sb, { ...bus14Plan, partReservations: [{ partNo: 'BP-4410', qty: 7 }] })).toContain('INSUFFICIENT_STOCK')
  })
  it('routes the $6,240 pump PO to review using the catalog price, not the estimate', () => {
    const sb = new Sandbox()
    const lowball = { ...plow07Plan, poRequests: [{ ...plow07Plan.poRequests[0], estimatedUnitCostCents: 90000 }] }
    const check = checkPlan(sb, lowball, 'fleet_manager')
    expect(check.poRouting[0]).toMatchObject({ totalCents: 624000, route: 'review' })
    expect(check.flags.map((f) => f.code)).toEqual(expect.arrayContaining(['PO_NEEDS_REVIEW', 'PO_COST_MISMATCH']))
  })
  it('warranty: blocks a claim on PATROL-09 (over 100k miles), accepts PATROL-22', () => {
    const sb = new Sandbox()
    const base: Plan = {
      assetId: 'PATROL-22',
      summary: 'Transmission repair under warranty for the harsh 3-4 shift.',
      claims: { overdueInspections: [], warrantyCovered: true },
      workOrder: { title: 'Harsh 3-4 shift, P0751', system: 'transmission', priority: 'high' },
      laborLines: [{ task: 'Diagnose', hours: 1 }],
      partReservations: [],
      poRequests: [],
      warrantyClaim: { system: 'transmission', note: 'P0751 shift solenoid' },
      openQuestions: [],
    }
    expect(checkPlan(sb, base, 'fleet_manager').flags.filter((f) => f.severity !== 'info')).toEqual([])
    const p09 = { ...base, assetId: 'PATROL-09' }
    expect(codes(sb, p09)).toEqual(expect.arrayContaining(['INVALID_WARRANTY_CLAIM', 'WARRANTY_CLAIM_MISMATCH']))
  })
  it('schema rejects a malformed plan', () => {
    expect(PlanSchema.safeParse({ ...bus14Plan, laborLines: [{ task: 'x', hours: 400 }] }).success).toBe(false)
    expect(PlanSchema.safeParse({ assetId: 'BUS-14' }).success).toBe(false)
  })
})

describe('apply', () => {
  it('creates the work order, reserves stock and submits the small PO', () => {
    const sb = new Sandbox()
    const id = draft(sb, bus14Plan)
    const r = applyPlan(sb, id, 'fleet_manager')
    expect(r.ok).toBe(true)
    expect(r.created.workOrderId).toBe('WO-26201')
    expect(sb.part('BP-4410')!.qtyReserved).toBe(2)
    expect(r.created.purchaseOrders[0]).toMatchObject({ partNo: 'RT-2210', status: 'submitted' })
    expect(sb.audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['work_order_created', 'parts_reserved', 'po_submitted', 'plan_applied']),
    )
    expect(applyPlan(sb, id, 'fleet_manager').ok).toBe(false)
  })
  it('re-checks the role at apply time: draft as manager, apply as technician is blocked', () => {
    const sb = new Sandbox()
    const id = draft(sb, bus14Plan)
    sb.role = 'technician'
    const r = applyPlan(sb, id, 'technician')
    expect(r.ok).toBe(false)
    expect(r.blockedReasons.join(' ')).toMatch(/Technician/)
    expect(sb.data.workOrders.some((w) => w.planId === id)).toBe(false)
    expect(sb.part('BP-4410')!.qtyReserved).toBe(0)
    expect(sb.audit.at(-1)).toMatchObject({ action: 'apply_blocked', ok: false, planId: id })
    // Switching back to a role with the permission lets the same plan through.
    expect(applyPlan(sb, id, 'fleet_manager').ok).toBe(true)
  })
  it('re-checks stock at apply time: two plans cannot both take the last parts', () => {
    const sb = new Sandbox()
    const big = { ...bus14Plan, poRequests: [], partReservations: [{ partNo: 'BP-4410', qty: 4 }] }
    const a = draft(sb, big, 'plan_a')
    const b = draft(sb, big, 'plan_b')
    expect(applyPlan(sb, a, 'fleet_manager').ok).toBe(true)
    const rb = applyPlan(sb, b, 'fleet_manager')
    expect(rb.ok).toBe(false)
    expect(rb.blockedReasons.join(' ')).toMatch(/only 2 available/)
  })
  it('big PO waits for review; only a fleet manager can approve it', () => {
    const sb = new Sandbox()
    const id = draft(sb, plow07Plan)
    const r = applyPlan(sb, id, 'fleet_manager')
    const poId = r.created.purchaseOrders[0].id
    expect(r.created.purchaseOrders[0].status).toBe('pending_review')
    expect(decidePo(sb, poId, 'approve', 'parts_clerk').ok).toBe(false)
    expect(decidePo(sb, poId, 'approve', 'fleet_manager').ok).toBe(true)
    expect(sb.purchaseOrders[0].status).toBe('approved')
  })
})
