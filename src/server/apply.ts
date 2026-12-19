// The write path. Nothing else in the app changes records.
//
// Apply re-runs every guardrail and the permission check against the role that
// is clicking Apply RIGHT NOW and the stock as it is RIGHT NOW. Checking only at
// plan time would let someone draft as a manager, switch to a technician seat,
// and apply; or let two plans both reserve the last rotor.
import { vmrsCode } from '../shared/vmrs'
import type { ApplyResult, PoDecisionResult, PurchaseOrder, Role } from '../shared/schemas'
import { formatCents } from '../shared/money'
import type { Sandbox } from './store'
import { checkPlan, permissionLabel } from './agent/guardrails'

// Plans go stale with time as well as with writes. Configurable for demos and tests.
const planTtlMinutes = () => Number(process.env.TORQUE_PLAN_TTL_MIN ?? '30')

// "asset:BUS-14" -> "BUS-14", "part:BP-4410" -> "stock of BP-4410".
function describeKey(key: string): string {
  const [kind, id] = key.split(':', 2)
  return kind === 'part' ? `stock of ${id}` : id
}

// Why a plan can no longer be trusted as drafted, or null if it still can.
function staleReason(sb: Sandbox, createdAt: string, basis: Record<string, number>, now: number): string | null {
  const changed = sb.changedSince(basis)
  if (changed.length)
    return `Records changed since this plan was drafted: ${changed.map(describeKey).join(', ')}. Re-plan to use the current records.`
  const ttl = planTtlMinutes()
  if (now - Date.parse(createdAt) > ttl * 60_000) return `This plan is more than ${ttl} minutes old. Re-plan to use the current records.`
  return null
}

export function applyPlan(sb: Sandbox, planId: string, role: Role, now = Date.now()): ApplyResult {
  const stored = sb.plans.get(planId)
  const actor = sb.userFor(role).name
  const empty: ApplyResult['created'] = { reservations: [], purchaseOrders: [] }
  if (!stored) {
    return {
      ok: false,
      planId,
      role,
      blockedReasons: ['That plan is no longer in this session. Try running the agent again.'],
      created: empty,
    }
  }
  if (stored.status === 'applied') {
    return { ok: false, planId, role, blockedReasons: ['This plan was already applied.'], created: empty }
  }

  const check = checkPlan(sb, stored.plan, role)
  const reasons: string[] = []
  // Stale first: when the facts moved, that is the reason that matters.
  const stale = staleReason(sb, stored.createdAt, stored.basis, now)
  if (stale) reasons.push(stale)
  if (!check.permission.allowed) {
    reasons.push(`Your current role (${sb.data.roles[role].label}) cannot ${check.permission.missing.map(permissionLabel).join(' or ')}.`)
  }
  for (const f of check.flags) {
    if (f.severity === 'block' && f.code !== 'ROLE_NOT_PERMITTED') reasons.push(f.message)
  }

  if (reasons.length) {
    sb.log({ planId, actor, role, action: 'apply_blocked', detail: reasons.join(' '), ok: false })
    stored.applyResult = { ok: false, planId, role, blockedReasons: reasons, created: empty, ...(stale ? { replan: true } : {}) }
    return stored.applyResult
  }

  const plan = stored.plan
  const created: ApplyResult['created'] = { reservations: [], purchaseOrders: [] }

  if (plan.workOrder) {
    const asset = sb.asset(plan.assetId)
    const id = sb.nextWorkOrderId()
    sb.addWorkOrder({
      id,
      assetId: plan.assetId.toUpperCase(),
      opened: sb.asOf,
      closed: null,
      status: 'open',
      system: plan.workOrder.system,
      summary: plan.workOrder.title,
      priority: plan.workOrder.priority,
      laborHours: plan.laborLines.reduce((n, l) => n + l.hours, 0),
      laborLines: plan.laborLines,
      parts: plan.partReservations.map((r) => ({ partNo: r.partNo.toUpperCase(), qty: r.qty })),
      planId,
      createdBy: actor,
      source: 'plan',
      complaint: plan.workOrder.notes || plan.summary,
      vmrs: vmrsCode(plan.workOrder.system),
      chargeTo: asset?.department,
    })
    created.workOrderId = id
    sb.log({ planId, actor, role, action: 'work_order_created', detail: `${id}: ${plan.workOrder.title}`, ok: true })
  }

  for (const r of plan.partReservations) {
    const part = sb.part(r.partNo)!
    sb.reservePart(part, r.qty)
    created.reservations.push({ partNo: part.partNo, qty: r.qty })
    sb.log({ planId, actor, role, action: 'parts_reserved', detail: `${r.qty} x ${part.partNo} from bin ${part.bin}`, ok: true })
  }

  for (const route of check.poRouting) {
    const part = sb.part(route.partNo)!
    const req = plan.poRequests.find((p) => p.partNo.toUpperCase() === part.partNo.toUpperCase())!
    const po: PurchaseOrder = {
      id: sb.nextPoId(),
      planId,
      assetId: plan.assetId.toUpperCase(),
      partNo: part.partNo,
      description: part.description,
      vendor: part.vendor,
      qty: route.qty,
      unitCostCents: route.unitCostCents,
      totalCents: route.totalCents,
      reason: req.reason,
      status: route.route === 'review' ? 'pending_review' : 'submitted',
      requestedBy: actor,
      requestedById: sb.userFor(role).id,
      requestedAt: new Date().toISOString(),
    }
    sb.purchaseOrders.push(po)
    created.purchaseOrders.push({ id: po.id, partNo: po.partNo, totalCents: po.totalCents, status: po.status })
    sb.log({
      planId,
      actor,
      role,
      action: po.status === 'pending_review' ? 'po_queued_for_review' : 'po_submitted',
      detail: `${po.id}: ${po.qty} x ${po.partNo}, ${formatCents(po.totalCents)}`,
      ok: true,
    })
  }

  stored.status = 'applied'
  stored.check = check
  stored.applyResult = { ok: true, planId, role, blockedReasons: [], created }
  sb.log({ planId, actor, role, action: 'plan_applied', detail: plan.summary.slice(0, 160), ok: true })
  return stored.applyResult
}

// Separation of duties: the person who applied the plan that raised a PO can
// never decide it, whatever their role. Keyed on the user, not the role.
export const SELF_APPROVAL_MESSAGE = 'You applied this plan; another manager must approve.'

export function decidePo(sb: Sandbox, poId: string, decision: 'approve' | 'reject', role: Role): PoDecisionResult {
  const po = sb.purchaseOrders.find((p) => p.id === poId)
  const user = sb.userFor(role)
  const actor = user.name
  if (!po) return { ok: false, message: 'That purchase order is not in this session.' }
  if (po.status !== 'pending_review') return { ok: false, message: `${po.id} is already ${po.status.replace('_', ' ')}.` }
  if (!sb.data.roles[role].permissions.includes('approve_po')) {
    sb.log({
      planId: po.planId,
      actor,
      role,
      action: 'po_decision_blocked',
      detail: `${po.id}: ${sb.data.roles[role].label} cannot approve purchase orders`,
      ok: false,
    })
    return { ok: false, message: `A ${sb.data.roles[role].label.toLowerCase()} cannot approve purchase orders. Switch to a manager.` }
  }
  if (po.requestedById === user.id) {
    sb.log({
      planId: po.planId,
      actor,
      role,
      action: 'po_decision_blocked',
      detail: `${po.id}: separation of duties, ${actor} applied the plan that raised it`,
      ok: false,
    })
    return { ok: false, message: SELF_APPROVAL_MESSAGE }
  }
  po.status = decision === 'approve' ? 'approved' : 'rejected'
  po.decidedBy = actor
  po.decidedById = user.id
  po.decidedAt = new Date().toISOString()
  sb.log({
    planId: po.planId,
    actor,
    role,
    action: decision === 'approve' ? 'po_approved' : 'po_rejected',
    detail: `${po.id}: ${formatCents(po.totalCents)} to ${po.vendor}`,
    ok: true,
  })
  return { ok: true, message: `${po.id} ${po.status}.` }
}
