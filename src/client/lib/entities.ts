// Entity lookups and text linking. Anything with an id in the records can be
// opened; this is where an id becomes a link.
import { state, run } from './api'
import type { ERef, Kind } from './router'
import { VMRS_SYSTEM } from '../../shared/vmrs'

export const KIND_LABEL: Record<Kind, string> = {
  asset: 'Asset',
  wo: 'Work order',
  part: 'Part',
  po: 'Purchase order',
  tech: 'Person',
  vmrs: 'VMRS',
  plan: 'Plan',
  step: 'Trace step',
  flag: 'Guardrail',
}

const up = (s: string) => s.toUpperCase()
export const findAsset = (id: string) => state.value?.assets.find((a) => up(a.id) === up(id) || up(a.unit) === up(id))
export const findWo = (id: string) => state.value?.workOrders.find((w) => up(w.id) === up(id))
export const findPart = (no: string) => state.value?.parts.find((p) => up(p.partNo) === up(no))
export const findPo = (id: string) => state.value?.purchaseOrders.find((p) => up(p.id) === up(id))
export const findPlan = (id: string) => state.value?.plans.find((p) => p.planId === id)
export const findStep = (key: string) => run.steps.find((s) => s.key === key)
export const vmrsLabel = (code: string) => Object.values(VMRS_SYSTEM).find((v) => v.code === code)?.label
export const vmrsSystems = (code: string) =>
  Object.entries(VMRS_SYSTEM)
    .filter(([, v]) => v.code === code)
    .map(([k]) => k)

/** Everyone who shows up in the records: users plus technicians on WOs. */
export function people(): { name: string; role: string | null }[] {
  const s = state.value
  if (!s) return []
  const out = new Map<string, string | null>()
  for (const u of s.users) out.set(u.name, s.roles[u.role].label)
  for (const w of s.workOrders) {
    const t = (w as { tech?: string }).tech
    if (t && !out.has(t)) out.set(t, 'Technician')
  }
  return [...out].map(([name, role]) => ({ name, role }))
}

/** True when the ref points at something that exists right now. */
export function exists(r: ERef): boolean {
  switch (r.kind) {
    case 'asset':
      return !!findAsset(r.id)
    case 'wo':
      return !!findWo(r.id)
    case 'part':
      return !!findPart(r.id)
    case 'po':
      return !!findPo(r.id)
    case 'plan':
      return !!findPlan(r.id) || run.plan?.planId === r.id
    case 'tech':
      return people().some((p) => p.name === r.id)
    case 'vmrs':
      return !!vmrsLabel(r.id)
    case 'step':
      return !!findStep(r.id)
    case 'flag':
      return !!run.plan?.check.flags[Number(r.id)]
  }
}

/** Short title for breadcrumbs. */
export function refTitle(r: ERef): string {
  switch (r.kind) {
    case 'step': {
      const s = findStep(r.id)
      return s?.kind === 'tool' ? s.name : 'Step'
    }
    case 'flag':
      return run.plan?.check.flags[Number(r.id)]?.code.toLowerCase().replace(/_/g, ' ') ?? 'Flag'
    case 'asset':
      return findAsset(r.id)?.id ?? r.id
    case 'vmrs':
      return `VMRS ${r.id}`
    case 'plan':
      return r.id.length > 12 ? `${r.id.slice(0, 10)}…` : r.id
    default:
      return r.id
  }
}

export interface Token {
  text: string
  ref?: ERef
}

/** Split free text into plain runs and entity links (asset ids and unit names,
 *  WO, PO and part numbers, people). Only ids that exist are linked. */
export function linkify(text: string): Token[] {
  const s = state.value
  if (!s || !text) return [{ text }]
  const terms = new Map<string, ERef>()
  for (const a of s.assets) {
    terms.set(up(a.id), { kind: 'asset', id: a.id })
    terms.set(up(a.unit), { kind: 'asset', id: a.id })
  }
  for (const w of s.workOrders) terms.set(up(w.id), { kind: 'wo', id: w.id })
  for (const p of s.purchaseOrders) terms.set(up(p.id), { kind: 'po', id: p.id })
  for (const p of s.parts) terms.set(up(p.partNo), { kind: 'part', id: p.partNo })
  for (const p of people()) terms.set(up(p.name), { kind: 'tech', id: p.name })
  const keys = [...terms.keys()].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!keys.length) return [{ text }]
  const re = new RegExp(`(?<![A-Za-z0-9-])(${keys.join('|')})(?![A-Za-z0-9-])`, 'gi')
  const out: Token[] = []
  let last = 0
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0
    if (i > last) out.push({ text: text.slice(last, i) })
    out.push({ text: m[0], ref: terms.get(up(m[0])) })
    last = i + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}
