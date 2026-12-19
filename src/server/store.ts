// In-memory sandboxes. No database: every visitor session gets its own deep
// copy of data/seed.json, so one visitor's applied work orders never show up
// for another, and Reset is "throw the copy away and clone again".
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import {
  Seed,
  type AuditEntry,
  type Part,
  type Plan,
  type PurchaseOrder,
  type Role,
  type StoredPlan,
  type WorkOrder,
} from '../shared/schemas'
import { parseOrDie } from './validate'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data')

let seedCache: Seed | null = null

function loadSeed(): Seed {
  if (!seedCache) {
    const file = path.join(DATA_DIR, 'seed.json')
    seedCache = parseOrDie(Seed, JSON.parse(readFileSync(file, 'utf8')), file)
  }
  return seedCache
}

export class Sandbox {
  readonly data: Seed
  role: Role = 'fleet_manager'
  plans = new Map<string, StoredPlan>()
  purchaseOrders: PurchaseOrder[] = []
  audit: AuditEntry[] = []
  private auditSeq = 0
  private woSeq = 26200
  private poSeq = 7100
  // One counter per record a plan can depend on. Every write that changes what
  // a plan read bumps it, so Apply can tell a plan was drafted on old facts.
  private versions = new Map<string, number>()

  constructor(seed: Seed = loadSeed()) {
    this.data = structuredClone(seed)
  }

  get asOf(): string {
    return this.data.org.asOf
  }

  asset(id: string) {
    const needle = normalizeAssetId(id)
    return this.data.assets.find((a) => a.id === needle)
  }

  part(partNo: string): Part | undefined {
    const needle = partNo.trim().toUpperCase()
    return this.data.parts.find((p) => p.partNo.toUpperCase() === needle)
  }

  workOrdersFor(assetId: string): WorkOrder[] {
    return this.data.workOrders.filter((w) => w.assetId === assetId).sort((a, b) => b.opened.localeCompare(a.opened))
  }

  userFor(role: Role) {
    return this.data.users.find((u) => u.role === role)!
  }

  nextWorkOrderId(): string {
    return `WO-${++this.woSeq}`
  }

  nextPoId(): string {
    return `PO-${++this.poSeq}`
  }

  version(key: string): number {
    return this.versions.get(key) ?? 0
  }

  private bump(key: string) {
    this.versions.set(key, this.version(key) + 1)
  }

  // The only two ways records change. Each bumps the version a plan reads.
  addWorkOrder(wo: WorkOrder) {
    this.data.workOrders.push(wo)
    this.bump(assetKey(wo.assetId))
  }

  reservePart(part: Part, qty: number) {
    part.qtyReserved += qty
    this.bump(partKey(part.partNo))
  }

  // What a plan depends on: its asset (record, open work orders, and the
  // inspection state computed from them) and the stock of every part it uses.
  basisFor(plan: Plan): Record<string, number> {
    const keys = [
      assetKey(plan.assetId),
      ...plan.partReservations.map((r) => partKey(r.partNo)),
      ...plan.poRequests.map((r) => partKey(r.partNo)),
    ]
    return Object.fromEntries(keys.map((k) => [k, this.version(k)]))
  }

  // Keys in a plan's basis that moved since it was drafted.
  changedSince(basis: Record<string, number>): string[] {
    return Object.entries(basis)
      .filter(([k, v]) => this.version(k) !== v)
      .map(([k]) => k)
  }

  log(entry: Omit<AuditEntry, 'id' | 'at'>): AuditEntry {
    const e: AuditEntry = { id: ++this.auditSeq, at: new Date().toISOString(), ...entry }
    this.audit.push(e)
    if (this.audit.length > 500) this.audit.shift()
    return e
  }
}

const assetKey = (id: string) => `asset:${normalizeAssetId(id)}`
const partKey = (partNo: string) => `part:${partNo.trim().toUpperCase()}`

// "Bus 14", "bus14", "bus-14" -> "BUS-14". Lets tools forgive the model's
// formatting without ever inventing an asset.
export function normalizeAssetId(raw: string): string {
  const s = raw.trim().toUpperCase().replace(/\s+/g, '-')
  const m = s.match(/^([A-Z]+)-?(\d+)$/)
  if (!m) return s
  const aliases: Record<string, string> = {
    BUS: 'BUS',
    PATROL: 'PATROL',
    PLOW: 'PLOW',
    REFUSE: 'REF',
    REF: 'REF',
    PICKUP: 'PU',
    PU: 'PU',
    VAN: 'VAN',
    LOADER: 'LDR',
    LDR: 'LDR',
    SWEEPER: 'SWP',
    SWP: 'SWP',
    MEDIC: 'AMB',
    AMB: 'AMB',
  }
  const prefix = aliases[m[1]] ?? m[1]
  const num = prefix === 'PU' ? m[2] : m[2].padStart(2, '0')
  return `${prefix}-${num}`
}

// --- sessions ----------------------------------------------------------------

export const SESSION_TTL_MS = 2 * 60 * 60 * 1000
const MAX_SESSIONS = 2000

interface Session {
  sandbox: Sandbox
  lastSeen: number
}
const sessions = new Map<string, Session>()

export function newSessionId(): string {
  return randomBytes(18).toString('base64url')
}

export function getSandbox(sid: string, now = Date.now()): Sandbox {
  sweep(now)
  let s = sessions.get(sid)
  if (!s) {
    if (sessions.size >= MAX_SESSIONS) {
      // Evict the oldest instead of failing: a demo must not error under load.
      const oldest = [...sessions.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen)[0]
      if (oldest) sessions.delete(oldest[0])
    }
    s = { sandbox: new Sandbox(), lastSeen: now }
    sessions.set(sid, s)
  }
  s.lastSeen = now
  return s.sandbox
}

export function resetSandbox(sid: string): Sandbox {
  const sandbox = new Sandbox()
  sessions.set(sid, { sandbox, lastSeen: Date.now() })
  return sandbox
}

function sweep(now: number) {
  for (const [id, s] of sessions) if (now - s.lastSeen > SESSION_TTL_MS) sessions.delete(id)
}
