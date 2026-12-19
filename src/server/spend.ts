// Spend guard and invite keys.
//
// Live runs cost real money, so they need three things to all say yes:
//   1. an invite key (minted by bin/invite, revocable, each with its own cap),
//   2. today's total under the daily cap (TORQUE_DAILY_CAP_USD, default $2),
//   3. this IP under its hourly run limit.
// When any of them says no, the run is served as a REPLAY of a recorded run,
// with a banner saying why. A visitor never sees an error for this.
//
// State lives in state/ (gitignored, outside the served directory): plain
// JSON files, written atomically. Invite keys are stored only as SHA-256
// hashes; bin/invite prints the raw key once.
import { createHash, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { z } from 'zod'
import { InviteFile, SpendFile, type InviteRecord, type ReplayReason } from '../shared/schemas'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const STATE_DIR = process.env.TORQUE_STATE_DIR || path.join(ROOT, 'state')

// Read on every call so tests (and a restart with new env) see the current value.
export const dailyCapUsd = () => Number(process.env.TORQUE_DAILY_CAP_USD ?? '2')
export const perIpRunsPerHour = () => Number(process.env.TORQUE_PER_IP_RUNS ?? '20')
// Local dev: anyone reaching this server may run live (daily cap and per-IP limit still apply).
const openLive = () => process.env.TORQUE_OPEN_LIVE === '1'
const DEFAULT_KEY_CAP_USD = 1

export type { InviteRecord }

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}

// A missing or unreadable state file falls back to empty, but a file that
// parses and does not match its schema is logged: that is a bug, not a fresh box.
function readJson<T extends z.ZodType>(file: string, schema: T, fallback: z.infer<T>): z.infer<T> {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
  const r = schema.safeParse(raw)
  if (r.success) return r.data
  console.error(
    `[state] ${path.basename(file)} does not match its schema: ${r.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')}`,
  )
  return fallback
}

export function writeJsonAtomic(file: string, data: unknown) {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, file)
}

const invitesFile = () => path.join(STATE_DIR, 'invites.json')
const spendFile = () => path.join(STATE_DIR, 'spend.json')

// Re-read invites.json when bin/invite changes it, so minting and revoking
// take effect without a restart.
let inviteCache: { mtimeMs: number; data: InviteFile } | null = null
export function loadInvites(): InviteFile {
  const f = invitesFile()
  if (!existsSync(f)) return { invites: [] }
  const mtimeMs = statSync(f).mtimeMs
  if (!inviteCache || inviteCache.mtimeMs !== mtimeMs) inviteCache = { mtimeMs, data: readJson(f, InviteFile, { invites: [] }) }
  return inviteCache.data
}

export function findInvite(rawKey: string | undefined | null): InviteRecord | null {
  if (!rawKey || rawKey.length > 100 || !/^[A-Za-z0-9_-]+$/.test(rawKey)) return null
  const h = Buffer.from(hashKey(rawKey), 'hex')
  for (const inv of loadInvites().invites) {
    const ih = Buffer.from(inv.hash, 'hex')
    if (ih.length === h.length && timingSafeEqual(ih, h) && !inv.revoked) return inv
  }
  return null
}

const today = () => new Date().toISOString().slice(0, 10)

let spend: SpendFile | null = null
function ledger(): SpendFile {
  if (!spend) spend = readJson(spendFile(), SpendFile, { day: today(), totalUsd: 0, byKey: {}, liveRuns: 0 })
  if (spend.day !== today()) spend = { day: today(), totalUsd: 0, byKey: spend.byKey, liveRuns: 0 }
  return spend
}

export function recordSpend(keyId: string | null, usd: number) {
  const l = ledger()
  l.totalUsd += usd
  if (keyId) l.byKey[keyId] = (l.byKey[keyId] ?? 0) + usd
  writeJsonAtomic(spendFile(), l)
}

export function recordLiveRun() {
  ledger().liveRuns++
}

export function spentToday(): number {
  return ledger().totalUsd
}

export function keySpend(keyId: string): number {
  return ledger().byKey[keyId] ?? 0
}

// Per-IP sliding window of run start times.
const ipRuns = new Map<string, number[]>()
export function ipRunsThisHour(ip: string, now = Date.now()): number {
  const list = (ipRuns.get(ip) ?? []).filter((t) => now - t < 3_600_000)
  ipRuns.set(ip, list)
  return list.length
}
export function noteIpRun(ip: string, now = Date.now()) {
  ipRunsThisHour(ip, now)
  ipRuns.get(ip)!.push(now)
}

export const REPLAY_COPY: Record<ReplayReason, string> = {
  no_invite: "Live mode is invite-only. You're watching recorded runs.",
  tour: 'Guided tour: a recorded run.',
  daily_cap: "Today's live budget is used up. You're watching recorded runs until tomorrow.",
  key_cap: "This invite's live budget is used up. You're watching recorded runs.",
  ip_limit: "You've hit the hourly live-run limit. You're watching recorded runs for now.",
  no_api_key: "Live AI isn't configured on this server. You're watching recorded runs.",
}

export function decideMode(invite: InviteRecord | null, ip: string): { mode: 'live' | 'replay'; reason?: ReplayReason } {
  if (!invite && !openLive()) return { mode: 'replay', reason: 'no_invite' }
  if (!process.env.ANTHROPIC_API_KEY) return { mode: 'replay', reason: 'no_api_key' }
  if (spentToday() >= dailyCapUsd()) return { mode: 'replay', reason: 'daily_cap' }
  if (invite && keySpend(invite.id) >= invite.capUsd) return { mode: 'replay', reason: 'key_cap' }
  if (ipRunsThisHour(ip) >= perIpRunsPerHour()) return { mode: 'replay', reason: 'ip_limit' }
  return { mode: 'live' }
}

// For tests.
export function _resetSpendForTests() {
  spend = { day: today(), totalUsd: 0, byKey: {}, liveRuns: 0 }
  ipRuns.clear()
  inviteCache = null
}

export type InviteCmd =
  | { cmd: 'help' }
  | { cmd: 'list' }
  | { cmd: 'revoke'; who: string }
  | { cmd: 'mint'; label: string; capUsd: number }
  | { cmd: 'error'; message: string }

// bin/invite argument parsing. Strict on purpose: `bin/invite --help` once
// minted a real key labelled "--help", so unknown flags and labels that look
// like flags are errors, never invites.
export function parseInviteArgs(args: string[]): InviteCmd {
  const [first, ...rest] = args
  if (first === undefined || first === '-h' || first === '--help') return { cmd: 'help' }
  if (first === '--list') return rest.length ? { cmd: 'error', message: '--list takes no arguments' } : { cmd: 'list' }
  if (first === '--revoke') {
    const [who, ...extra] = rest
    if (!who || who.startsWith('-') || extra.length) return { cmd: 'error', message: '--revoke takes one label or id' }
    return { cmd: 'revoke', who }
  }
  if (first.startsWith('-')) return { cmd: 'error', message: `unknown option ${first}` }
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$/.test(first))
    return { cmd: 'error', message: `bad label "${first}" (letters, digits, _ . -, max 32)` }
  let capUsd = DEFAULT_KEY_CAP_USD
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '-h' || rest[i] === '--help') return { cmd: 'help' }
    if (rest[i] !== '--cap') return { cmd: 'error', message: `unexpected ${rest[i]}` }
    capUsd = Number(rest[++i])
    if (!(capUsd > 0 && capUsd <= 20)) return { cmd: 'error', message: '--cap must be a number above 0 and at most 20' }
  }
  return { cmd: 'mint', label: first, capUsd }
}
