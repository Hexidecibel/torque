// Deterministic checks over a submitted plan. The model drafts; this code
// decides what the records say. Every flag here is computed from the sandbox,
// never from the model's prose, and runs twice: when the plan is drafted (so a
// person sees the problems before approving) and again at Apply time against
// whatever the records look like by then.
import type { GuardrailFlag, Permission, Plan, PlanCheck, Role } from '../../shared/schemas'
import { formatCents as money, laborCents } from '../../shared/money'
import type { Sandbox } from '../store'
import { available, inspectionStatus, warrantyCovers, warrantyStatus } from '../domain'

function requiredPermissions(plan: Plan): Permission[] {
  const need: Permission[] = []
  if (plan.workOrder) need.push('create_work_order')
  if (plan.laborLines.length) need.push('add_labor')
  if (plan.partReservations.length) need.push('reserve_parts')
  if (plan.poRequests.length) need.push('request_po')
  return need
}

function permissionCheck(sb: Sandbox, plan: Plan, role: Role) {
  const have = new Set(sb.data.roles[role].permissions)
  const missing = requiredPermissions(plan).filter((p) => !have.has(p))
  return { role, allowed: missing.length === 0, missing }
}

const PERMISSION_LABEL: Record<Permission, string> = {
  create_work_order: 'create work orders',
  add_labor: 'add labor lines',
  reserve_parts: 'reserve parts',
  request_po: 'request purchase orders',
  approve_po: 'approve purchase orders',
}
export const permissionLabel = (p: Permission) => PERMISSION_LABEL[p]

export function checkPlan(sb: Sandbox, plan: Plan, role: Role): PlanCheck {
  const flags: GuardrailFlag[] = []
  const threshold = sb.data.org.poReviewThresholdCents
  const asset = sb.asset(plan.assetId)

  if (!asset) {
    flags.push({
      code: 'UNKNOWN_ASSET',
      severity: 'block',
      message: `The plan names asset "${plan.assetId}", which is not in the records.`,
      short: `Stopped: ${plan.assetId} is not a vehicle on record`,
    })
  }

  // --- inspections: the records decide what is overdue ------------------------
  if (asset) {
    const statuses = inspectionStatus(asset, sb.asOf)
    const overdue = statuses.filter((s) => s.state === 'overdue')
    const claimed = new Set(plan.claims.overdueInspections.map((k) => k.toLowerCase()))
    for (const s of overdue) {
      if (!claimed.has(s.kind)) {
        flags.push({
          code: 'MISSED_OVERDUE_INSPECTION',
          severity: 'warn',
          message: `${s.label} is ${-s.daysUntilDue} days overdue (was due ${s.dueDate}), and the plan does not mention it.`,
          short: `Caught: ${s.label.toLowerCase()} ${-s.daysUntilDue} days overdue, plan missed it`,
          expected: 'overdue',
          claimed: 'not mentioned',
        })
      } else {
        flags.push({
          code: 'OVERDUE_INSPECTION',
          severity: 'info',
          message: `Confirmed from records: ${s.label} is ${-s.daysUntilDue} days overdue (due ${s.dueDate}).`,
          short: `Caught: ${s.label.toLowerCase()} ${-s.daysUntilDue} days overdue`,
        })
      }
    }
    for (const k of claimed) {
      const s = statuses.find((x) => x.kind === k)
      if (!s || s.state !== 'overdue') {
        flags.push({
          code: 'WRONG_INSPECTION_CLAIM',
          severity: 'warn',
          message: s
            ? `The plan says the ${s.label.toLowerCase()} is overdue, but records show it is due ${s.dueDate} (${s.daysUntilDue} days from now).`
            : `The plan says a "${k}" inspection is overdue, but this asset has no such inspection on record.`,
          short: 'Caught: that inspection is not overdue',
          expected: s ? s.state : 'none',
          claimed: 'overdue',
        })
      }
    }
  }

  // --- warranty: date AND mileage AND covered system --------------------------
  if (asset) {
    const ws = warrantyStatus(asset, sb.asOf)
    const system = plan.workOrder?.system ?? plan.warrantyClaim?.system
    const covered = system ? warrantyCovers(asset, sb.asOf, system) : false
    if (plan.claims.warrantyCovered !== covered) {
      flags.push({
        code: 'WARRANTY_CLAIM_MISMATCH',
        severity: 'warn',
        message: covered
          ? `Records show this ${system} repair is covered (${ws.plan}, ${ws.reason.toLowerCase()}), but the plan says it is not.`
          : `The plan says this repair is under warranty, but records say no: ${ws.hasWarranty ? ws.reason : 'no warranty on record'}${ws.active && system ? `; ${system} is not a covered system` : ''}.`,
        short: covered ? 'Caught: this repair is under warranty' : 'Caught: not under warranty',
        expected: covered ? 'covered' : 'not covered',
        claimed: plan.claims.warrantyCovered ? 'covered' : 'not covered',
      })
    }
    if (plan.warrantyClaim && !warrantyCovers(asset, sb.asOf, plan.warrantyClaim.system)) {
      flags.push({
        code: 'INVALID_WARRANTY_CLAIM',
        severity: 'block',
        message: `The plan routes this to a warranty claim, but the ${plan.warrantyClaim.system} system is not covered: ${ws.hasWarranty ? ws.reason : 'no warranty on record'}.`,
        short: 'Stopped: warranty claim for a part not covered',
      })
    }
    if (covered && !plan.warrantyClaim) {
      const inHouse = plan.partReservations
        .concat(plan.poRequests.map((p) => ({ partNo: p.partNo, qty: p.qty })))
        .filter((r) => sb.part(r.partNo)?.system === system)
      if (inHouse.length) {
        flags.push({
          code: 'WARRANTY_NOT_USED',
          severity: 'warn',
          message: `This ${system} repair is under warranty (${ws.plan}), but the plan uses county stock or purchases for it. Consider a warranty claim instead.`,
          short: 'Caught: still under warranty, no claim filed',
        })
      }
    }
  }

  // --- stock math ---------------------------------------------------------------
  let partsCost = 0
  for (const r of plan.partReservations) {
    const part = sb.part(r.partNo)
    if (!part) {
      flags.push({
        code: 'UNKNOWN_PART',
        severity: 'block',
        message: `Part "${r.partNo}" is not in the parts catalog. It may have been made up.`,
        short: `Stopped: part ${r.partNo} does not exist`,
      })
      continue
    }
    partsCost += part.unitCostCents * r.qty
    if (asset && !part.fits.includes(asset.type)) {
      flags.push({
        code: 'PART_DOES_NOT_FIT',
        severity: 'warn',
        message: `${part.partNo} (${part.description}) is not listed as fitting a ${asset.type.replace('_', ' ')}.`,
        short: `Caught: ${part.partNo} does not fit this vehicle`,
      })
    }
    const avail = available(part)
    if (r.qty > avail) {
      flags.push({
        code: 'INSUFFICIENT_STOCK',
        severity: 'block',
        message: `Wants ${r.qty} x ${part.partNo}, but only ${avail} available (${part.qtyOnHand} on hand, ${part.qtyReserved} reserved). Request a PO for the shortfall instead.`,
        short: `Stopped: only ${avail} of ${part.partNo} in stock`,
        expected: String(avail),
        claimed: String(r.qty),
      })
    }
  }

  // --- purchase orders: routing comes from catalog cost, not the estimate -------
  const poRouting: PlanCheck['poRouting'] = []
  let poCost = 0
  for (const po of plan.poRequests) {
    const part = sb.part(po.partNo)
    if (!part) {
      flags.push({
        code: 'UNKNOWN_PART',
        severity: 'block',
        message: `PO for "${po.partNo}", which is not in the parts catalog. It may have been made up.`,
        short: `Stopped: part ${po.partNo} does not exist`,
      })
      continue
    }
    const totalCents = part.unitCostCents * po.qty
    poCost += totalCents
    const route = totalCents > threshold ? 'review' : 'auto_submit'
    poRouting.push({ partNo: part.partNo, qty: po.qty, unitCostCents: part.unitCostCents, totalCents, route })
    if (route === 'review') {
      flags.push({
        code: 'PO_NEEDS_REVIEW',
        severity: 'info',
        message: `PO for ${po.qty} x ${part.partNo} totals ${money(totalCents)}, over the ${money(threshold)} limit. It will go to a manager's review queue, not straight to the vendor.`,
        short: `Held: ${money(totalCents)} order waits for a manager`,
      })
    }
    const est = po.estimatedUnitCostCents
    // Integer compare for "more than 10% off": |est - cost| * 10 > cost.
    if (part.unitCostCents > 0 && Math.abs(est - part.unitCostCents) * 10 > part.unitCostCents) {
      flags.push({
        code: 'PO_COST_MISMATCH',
        severity: 'warn',
        message: `Plan estimates ${money(est)} each for ${part.partNo}; the catalog says ${money(part.unitCostCents)}. The catalog price is used.`,
        short: `Caught: price fixed to ${money(part.unitCostCents)} from the catalog`,
        expected: money(part.unitCostCents),
        claimed: money(est),
      })
    }
    const reserving = plan.partReservations
      .filter((r) => r.partNo.toUpperCase() === part.partNo.toUpperCase())
      .reduce((n, r) => n + r.qty, 0)
    if (available(part) - reserving >= po.qty) {
      flags.push({
        code: 'PO_FOR_IN_STOCK',
        severity: 'warn',
        message: `${part.partNo} has ${available(part)} available. A purchase may not be needed.`,
        short: `Caught: ${available(part)} already in stock`,
      })
    }
  }

  // --- permissions for the role drafting it --------------------------------------
  const permission = permissionCheck(sb, plan, role)
  if (!permission.allowed) {
    flags.push({
      code: 'ROLE_NOT_PERMITTED',
      severity: 'block',
      message: `A ${sb.data.roles[role].label.toLowerCase()} cannot ${permission.missing.map(permissionLabel).join(' or ')}. Someone with that permission must apply this plan.`,
    })
  }

  const hours = plan.laborLines.reduce((n, l) => n + l.hours, 0)
  return {
    flags,
    poRouting,
    permission,
    estimatedCost: { laborCents: laborCents(hours, sb.data.org.laborRateCents), partsCents: partsCost, poCents: poCost },
  }
}
