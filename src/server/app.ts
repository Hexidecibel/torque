// HTTP surface. index.ts only starts this; tests drive it with app.request().
import { Hono, type Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import { streamSSE } from 'hono/streaming'
import { getConnInfo } from '@hono/node-server/conninfo'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { ROLES, type Role, type TraceEvent } from '../shared/types'
import { PRESETS } from '../shared/presets'
import { DATA_DIR, getSandbox, newSessionId, resetSandbox, SESSION_TTL_MS, type Sandbox } from './store'
import { applyPlan, decidePo } from './apply'
import { LIMITS, realClient, runAgent, type MessagesClient } from './agent/loop'
import { MODEL, PROMPT_VERSION } from './agent/prompt'
import { inspectionStatus, pmStatus, warrantyStatus, available, daysBetween } from './domain'
import {
  dailyCapUsd, perIpRunsPerHour, REPLAY_COPY, decideMode, findInvite, ipRunsThisHour,
  keySpend, noteIpRun, recordLiveRun, recordSpend, spentToday, type InviteRecord,
} from './spend'
import { loadRecordings, pickRecording, playRecording } from './replay'

type Env = { Variables: { sid: string; sb: Sandbox; invite: InviteRecord | null; ip: string } }

export interface AppOptions {
  client?: () => MessagesClient
  secureCookies?: boolean
  replaySpeed?: number
}

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  // Map tiles, glyphs and sprites come from OpenFreeMap; the MapLibre worker is
  // a same-origin file, so no blob: workers.
  "img-src 'self' data: blob: https://tiles.openfreemap.org",
  "font-src 'self'",
  "connect-src 'self' https://tiles.openfreemap.org",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

const SID = 'tq_sid'
const INV = 'tq_inv'

export function createApp(opts: AppOptions = {}) {
  const app = new Hono<Env>()
  const makeClient = opts.client ?? realClient
  const secure = opts.secureCookies ?? process.env.NODE_ENV === 'production'
  const activeRuns = new Set<string>()
  let liveRunsInFlight = 0

  app.use('*', async (c, next) => {
    await next()
    c.header('Content-Security-Policy', CSP)
    c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
    c.header('X-Frame-Options', 'DENY')
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  })

  // Every error the client can see is one plain sentence. Details go to the
  // journal only, and never with a stack in a response.
  app.onError((err, c) => {
    console.error(`[http] ${c.req.method} ${c.req.path}: ${err.name}: ${err.message.slice(0, 300)}`)
    return c.json({ error: 'Something went wrong on our side. Please try again.' }, 500)
  })
  app.notFound((c) => c.json({ error: 'Not found.' }, 404))

  app.use('/api/*', bodyLimit({ maxSize: 8 * 1024, onError: (c) => c.json({ error: 'That request is too large.' }, 413) }))

  // Session + invite + client IP for every API call.
  app.use('/api/*', async (c, next) => {
    let sid = getCookie(c, SID)
    if (!sid || !/^[A-Za-z0-9_-]{20,40}$/.test(sid)) sid = newSessionId()
    setCookie(c, SID, sid, { httpOnly: true, secure, sameSite: 'Lax', path: '/', maxAge: SESSION_TTL_MS / 1000 })
    c.set('sid', sid)
    c.set('sb', getSandbox(sid))
    c.set('invite', findInvite(getCookie(c, INV)))
    c.set('ip', clientIp(c))
    await next()
  })

  app.get('/api/health', (c) => c.json({ ok: true, model: MODEL, promptVersion: PROMPT_VERSION, replays: loadRecordings().length }))

  app.get('/api/state', (c) => c.json(stateOf(c)))

  app.post('/api/role', async (c) => {
    const body = await safeJson(c)
    const role = body?.role as Role
    if (!ROLES.includes(role)) return c.json({ error: 'Unknown role.' }, 400)
    const sb = c.get('sb')
    if (sb.role !== role) {
      sb.log({ planId: null, actor: sb.userFor(role).name, role, action: 'role_switched', detail: `Acting as ${sb.data.roles[role as Role].label}`, ok: true })
    }
    sb.role = role
    return c.json(stateOf(c))
  })

  app.post('/api/reset', (c) => {
    const sb = resetSandbox(c.get('sid'))
    c.set('sb', sb)
    return c.json(stateOf(c))
  })

  app.post('/api/plans/:id/apply', (c) => {
    const sb = c.get('sb')
    const result = applyPlan(sb, c.req.param('id').slice(0, 40), sb.role)
    return c.json({ result, state: stateOf(c) })
  })

  app.post('/api/plans/:id/discard', (c) => {
    const sb = c.get('sb')
    const p = sb.plans.get(c.req.param('id').slice(0, 40))
    if (p && p.status === 'draft') {
      p.status = 'discarded'
      sb.log({ planId: p.planId, actor: sb.userFor(sb.role).name, role: sb.role, action: 'plan_discarded', detail: 'Discarded without applying', ok: true })
    }
    return c.json(stateOf(c))
  })

  app.post('/api/pos/:id/decision', async (c) => {
    const body = await safeJson(c)
    const decision = body?.decision
    if (decision !== 'approve' && decision !== 'reject') return c.json({ error: 'Decision must be approve or reject.' }, 400)
    const sb = c.get('sb')
    const result = decidePo(sb, c.req.param('id').slice(0, 20), decision, sb.role)
    return c.json({ result, state: stateOf(c) })
  })

  app.get('/api/evals', (c) => {
    try {
      return c.json(JSON.parse(readFileSync(path.join(DATA_DIR, 'evals', 'history.json'), 'utf8')))
    } catch {
      return c.json({ runs: [] })
    }
  })

  app.post('/api/runs', async (c) => {
    const body = await safeJson(c)
    const prompt = typeof body?.prompt === 'string' ? body.prompt.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim() : ''
    if (prompt.length < 3) return c.json({ error: 'Describe what the vehicle needs, for example "Bus 14 is grinding when braking."' }, 400)
    if (prompt.length > LIMITS.maxPromptChars) return c.json({ error: `Keep the request under ${LIMITS.maxPromptChars} characters.` }, 400)

    const sid = c.get('sid')
    if (activeRuns.has(sid)) return c.json({ error: 'A run is already in progress in this tab. Wait for it to finish.' }, 409)

    const sb = c.get('sb')
    const invite = c.get('invite')
    const ip = c.get('ip')
    let decision = decideMode(invite, ip)
    // The guided tour always plays the recorded run: it must cost nothing.
    if (body?.tour === true) decision = { mode: 'replay', reason: 'tour' }
    // Global concurrency guard for live runs; overflow is replayed, not refused.
    if (decision.mode === 'live' && liveRunsInFlight >= 4) decision = { mode: 'replay', reason: 'ip_limit' }
    const role = sb.role

    activeRuns.add(sid)
    return streamSSE(c, async (stream) => {
      const ac = new AbortController()
      stream.onAbort(() => ac.abort())
      const emit = async (e: TraceEvent) => {
        if (ac.signal.aborted) return
        await stream.writeSSE({ event: e.type, data: JSON.stringify(e) })
      }
      try {
        if (decision.mode === 'live') {
          liveRunsInFlight++
          noteIpRun(ip)
          recordLiveRun()
          try {
            const out = await runAgent({ sb, prompt, role, client: makeClient(), emit, signal: ac.signal })
            recordSpend(invite?.id ?? null, out.costUsd)
            console.log(`[run] live ${out.runId} key=${invite?.label ?? '-'} outcome=${out.outcome} turns=${out.turns} cost=$${out.costUsd.toFixed(4)}`)
          } finally {
            liveRunsInFlight--
          }
        } else {
          const rec = pickRecording(prompt)
          if (!rec) {
            await emit({ type: 'error', message: 'No recorded runs are available yet. Please check back soon.' })
            await emit({ type: 'done', costUsd: 0, turns: 0, ms: 0, outcome: 'error' })
          } else {
            await playRecording({ sb, rec, role, reason: decision.reason!, prompt, emit, signal: ac.signal, speed: opts.replaySpeed })
          }
        }
      } catch (err) {
        console.error(`[run] failed: ${err instanceof Error ? `${err.name}: ${err.message.slice(0, 300)}` : 'error'}`)
        await emit({ type: 'error', message: 'Something went wrong while planning. Try again.' })
        await emit({ type: 'done', costUsd: 0, turns: 0, ms: 0, outcome: 'error' })
      } finally {
        activeRuns.delete(sid)
      }
    })
  })

  // Invite link: /?k=<key> sets an httpOnly cookie and redirects to strip the
  // key from the address bar (and so from history, screenshots and Referer).
  app.get('/', async (c, next) => {
    const k = c.req.query('k')
    if (k === undefined) return next()
    const inv = findInvite(k)
    if (inv) setCookie(c, INV, k, { httpOnly: true, secure, sameSite: 'Lax', path: '/', maxAge: 60 * 60 * 24 * 30 })
    return c.redirect('/', 302)
  })

  return app
}

async function safeJson(c: Context): Promise<Record<string, unknown> | null> {
  try {
    const v = await c.req.json()
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

// A reverse proxy appends the real client to X-Forwarded-For; only believe that header
// when the TCP peer is loopback (i.e. the proxy itself).
function clientIp(c: Context): string {
  let peer = '0.0.0.0'
  try {
    peer = getConnInfo(c).remote.address ?? peer
  } catch {
    /* app.request() in tests has no socket */
  }
  const xff = c.req.header('x-forwarded-for')
  if (xff && (peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1' || peer === '0.0.0.0')) {
    const last = xff.split(',').map((s) => s.trim()).filter(Boolean).at(-1)
    if (last) return last.slice(0, 64)
  }
  return peer
}

function stateOf(c: Context<Env>) {
  const sb = c.get('sb')
  const invite = c.get('invite')
  const ip = c.get('ip')
  const decision = decideMode(invite, ip)
  const asOf = sb.asOf
  return {
    org: sb.data.org,
    yards: sb.data.yards ?? [],
    role: sb.role,
    roles: sb.data.roles,
    users: sb.data.users,
    model: MODEL,
    promptVersion: PROMPT_VERSION,
    presets: PRESETS,
    limits: { maxPromptChars: LIMITS.maxPromptChars },
    spend: {
      mode: decision.mode,
      reason: decision.reason ? REPLAY_COPY[decision.reason] : undefined,
      reasonCode: decision.reason,
      invited: !!invite,
      inviteLabel: invite?.label,
      keySpentUsd: invite ? keySpend(invite.id) : 0,
      keyCapUsd: invite?.capUsd ?? 0,
      spentTodayUsd: spentToday(),
      capUsd: dailyCapUsd(),
      runsThisHour: ipRunsThisHour(ip),
      perIpLimit: perIpRunsPerHour(),
    },
    assets: sb.data.assets.map((a) => {
      const insp = inspectionStatus(a, asOf)
      const pm = pmStatus(a, asOf)
      const w = warrantyStatus(a, asOf)
      return {
        id: a.id, unit: a.unit, type: a.type, year: a.year, make: a.make, model: a.model,
        department: a.department, odometer: a.odometer ?? null, engineHours: a.engineHours ?? null, status: a.status,
        body: a.body ?? null,
        location: a.location ?? null,
        oos: a.oos ? { ...a.oos, daysDown: daysBetween(a.oos.since, asOf) } : null,
        inspections: insp, pm, warranty: w,
        openWorkOrders: sb.data.workOrders.filter((x) => x.assetId === a.id && x.closed === null).length,
      }
    }),
    parts: sb.data.parts.map((p) => ({ ...p, available: available(p) })),
    workOrders: [...sb.data.workOrders].sort((a, b) => b.opened.localeCompare(a.opened) || b.id.localeCompare(a.id)),
    purchaseOrders: [...sb.purchaseOrders].reverse(),
    plans: [...sb.plans.values()].reverse().map((p) => ({ planId: p.planId, status: p.status, assetId: p.plan.assetId, createdAt: p.createdAt, summary: p.plan.summary })),
    audit: [...sb.audit].reverse().slice(0, 200),
  }
}

export type AppState = ReturnType<typeof stateOf>
