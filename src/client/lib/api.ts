// Client state: the session snapshot from /api/state plus the current run.
import { computed, reactive, ref } from 'vue'
import type { z } from 'zod'
import {
  ApplyResponse,
  ErrorResponse,
  EvalHistory,
  PoDecisionResponse,
  StateResponse,
  TraceEvent,
  type ApplyResult,
  type Plan,
  type PlanCheck,
  type Role,
  type RunMode,
} from '../../shared/schemas'
import { toast } from './toast'

export type State = StateResponse
export const state = ref<State | null>(null)
export const loadError = ref<string | null>(null)
// A prompt another page wants placed in the composer (e.g. an empty state's action).
export const draftPrompt = ref('')
// The console's request box, shared so the tour can type into it.
export const composer = ref('')

class FriendlyError extends Error {}
const friendly = (e: unknown) => (e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.')

// The server and client share these schemas, so a mismatch here means a stale tab or a
// server bug. The user gets a plain message; the details go to the console in dev.
function parseOrWarn<S extends z.ZodType>(schema: S, data: unknown, what: string): z.infer<S> {
  const r = schema.safeParse(data)
  if (r.success) return r.data
  if (import.meta.env.DEV) console.error(`${what} did not match its schema`, r.error.issues, data)
  throw new FriendlyError('The server sent something this page did not expect. Reload and try again.')
}

async function call<S extends z.ZodType>(url: string, schema: S, body?: unknown): Promise<z.infer<S>> {
  let res: Response
  try {
    res = await fetch(
      url,
      body === undefined
        ? { credentials: 'same-origin' }
        : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
    )
  } catch {
    throw new FriendlyError('Could not reach the server. Check your connection and try again.')
  }
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    /* non-JSON error page from a proxy */
  }
  if (!res.ok) {
    const err = ErrorResponse.safeParse(data)
    const msg = err.success ? err.data.error : ''
    throw new FriendlyError(
      msg || (res.status === 429 ? 'Too many requests. Wait a minute and try again.' : 'Something went wrong. Please try again.'),
    )
  }
  return parseOrWarn(schema, data, url)
}

export async function refresh() {
  try {
    state.value = await call('/api/state', StateResponse)
    loadError.value = null
  } catch (e) {
    loadError.value = friendly(e)
  }
}

export async function setRole(role: Role, quiet = false) {
  try {
    state.value = await call('/api/role', StateResponse, { role })
    const user = state.value.users.find((u) => u.role === role)
    if (!quiet) toast('info', `Acting as ${state.value.roles[role].label}`, user?.name)
  } catch (e) {
    toast('bad', 'Failed', friendly(e))
  }
}

export async function resetSandbox(quiet = false) {
  try {
    state.value = await call('/api/reset', StateResponse, {})
    clearRun()
    if (!quiet) toast('info', 'Sandbox reset', 'Records restored to the seed data')
  } catch (e) {
    toast('bad', 'Failed', friendly(e))
  }
}

export const roleLabel = (r: Role) => state.value?.roles[r]?.label ?? r
export const userFor = (r: Role) => state.value?.users.find((u) => u.role === r)
// Mirrors the server's separation-of-duties rule so the buttons can say why up front.
export const SELF_APPROVAL = 'You applied this plan; another manager must approve.'
export const selfApplied = (po: { requestedById: string }) => !!state.value && po.requestedById === userFor(state.value.role)?.id
export const pendingPos = computed(() => state.value?.purchaseOrders.filter((p) => p.status === 'pending_review') ?? [])

// ---------- runs ----------

export type Step =
  | { key: string; kind: 'text'; text: string }
  | { key: string; kind: 'tool'; id: string; name: string; input: unknown; output?: unknown; isError?: boolean; ms?: number; done: boolean }
  | { key: string; kind: 'plan'; flags: number; blocks: number }
  | { key: string; kind: 'invalid'; issues: string[] }
  | { key: string; kind: 'error'; message: string }

export const run = reactive({
  status: 'idle' as 'idle' | 'running' | 'done' | 'error',
  prompt: '',
  mode: null as RunMode | null,
  reason: '',
  model: '',
  steps: [] as Step[],
  plan: null as null | { planId: string; plan: Plan; check: PlanCheck },
  error: '',
  outcome: '' as '' | Extract<TraceEvent, { type: 'done' }>['outcome'],
  cost: 0,
  turns: 0,
  ms: 0,
  tok: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  startedAt: 0,
  planStatus: 'draft' as 'draft' | 'applied' | 'blocked' | 'discarded',
  applyResult: null as ApplyResult | null,
  applying: false,
})
let controller: AbortController | null = null
let stepSeq = 0

export function clearRun() {
  controller?.abort()
  Object.assign(run, {
    status: 'idle',
    prompt: '',
    mode: null,
    reason: '',
    model: '',
    steps: [],
    plan: null,
    error: '',
    outcome: '',
    cost: 0,
    turns: 0,
    ms: 0,
    tok: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    startedAt: 0,
    planStatus: 'draft',
    applyResult: null,
    applying: false,
  })
}

export function stopRun() {
  controller?.abort()
}

function handle(e: TraceEvent) {
  const key = `s${++stepSeq}`
  switch (e.type) {
    case 'run_started':
      run.mode = e.mode
      run.model = e.model
      run.reason = e.reason ?? ''
      break
    case 'text':
      run.steps.push({ key, kind: 'text', text: e.text })
      break
    case 'tool_call':
      if (e.name === 'submit_plan') break
      run.steps.push({ key, kind: 'tool', id: e.id, name: e.name, input: e.input, done: false })
      break
    case 'tool_result': {
      const s = run.steps.find((x) => x.kind === 'tool' && x.id === e.id)
      if (s && s.kind === 'tool') Object.assign(s, { output: e.output, isError: e.isError, ms: e.ms, done: true })
      const aid = e.name === 'get_asset' && !e.isError ? (e.output as { id?: string } | null)?.id : undefined
      if (aid) focusAsset.value = { id: aid, at: Date.now() }
      break
    }
    case 'usage':
      run.turns = e.turn
      run.cost += e.costUsd
      run.tok.input += e.inputTokens
      run.tok.output += e.outputTokens
      run.tok.cacheRead += e.cacheReadTokens
      run.tok.cacheWrite += e.cacheWriteTokens
      break
    case 'plan':
      run.plan = { planId: e.planId, plan: e.plan, check: e.check }
      run.planStatus = 'draft'
      run.steps.push({
        key,
        kind: 'plan',
        flags: e.check.flags.filter((f) => f.severity !== 'info').length,
        blocks: e.check.flags.filter((f) => f.severity === 'block').length,
      })
      break
    case 'plan_invalid':
      run.steps.push({ key, kind: 'invalid', issues: e.issues })
      break
    case 'error':
      run.error = e.message
      run.steps.push({ key, kind: 'error', message: e.message })
      break
    case 'done':
      run.outcome = e.outcome
      run.cost = e.costUsd
      run.turns = e.turns
      run.ms = e.ms
      run.status = e.outcome === 'error' || e.outcome === 'refusal' ? 'error' : 'done'
      break
  }
}

// The asset the agent is reading right now (the map pulses it).
export const focusAsset = ref<{ id: string; at: number } | null>(null)

export async function startRun(prompt: string, opts: { tour?: boolean } = {}) {
  if (run.status === 'running') return
  clearRun()
  run.status = 'running'
  run.prompt = prompt
  run.startedAt = Date.now()
  run.mode = state.value?.spend.mode ?? null
  controller = new AbortController()
  const ctl = controller
  let res: Response
  try {
    res = await fetch('/api/runs', {
      method: 'POST',
      credentials: 'same-origin',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify(opts.tour ? { prompt, tour: true } : { prompt }),
    })
  } catch {
    if (ctl.signal.aborted) return finishAborted()
    return failRun('Could not reach the server. Check your connection and try again.')
  }
  if (!res.ok || !res.body) {
    let msg =
      res.status === 429 ? 'Too many runs from your network. Wait a minute and try again.' : 'The run could not start. Please try again.'
    try {
      const j = ErrorResponse.safeParse(await res.json())
      if (j.success) msg = j.data.error
    } catch {
      // Not JSON (a proxy error page): keep the default message.
    }
    return failRun(msg)
  }

  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      let i: number
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i)
        buf = buf.slice(i + 2)
        const data = block
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trimStart())
          .join('\n')
        if (!data) continue
        let frame: unknown
        try {
          frame = JSON.parse(data)
        } catch {
          frame = undefined
        }
        const ev = TraceEvent.safeParse(frame)
        if (ev.success) handle(ev.data)
        else {
          // One bad frame should not kill the run; say so in the trace instead.
          if (import.meta.env.DEV) console.error('Trace event did not match its schema', ev.error.issues, frame)
          run.steps.push({ key: `s${++stepSeq}`, kind: 'error', message: 'Skipped one step the page could not read.' })
        }
      }
    }
  } catch {
    if (ctl.signal.aborted) return finishAborted()
  }
  if (run.status === 'running') {
    if (ctl.signal.aborted) return finishAborted()
    failRun('The connection dropped before the run finished. Try again.')
  }
  run.ms = run.ms || Date.now() - run.startedAt
  void refresh()
}

function failRun(message: string) {
  run.status = 'error'
  run.error = message
  run.steps.push({ key: `s${++stepSeq}`, kind: 'error', message })
  void refresh()
}
function finishAborted() {
  if (run.status !== 'running') return
  run.status = 'error'
  run.error = 'Run stopped.'
  run.steps.push({ key: `s${++stepSeq}`, kind: 'error', message: 'Stopped · nothing saved' })
  void refresh()
}

export async function applyCurrentPlan() {
  if (!run.plan || run.applying) return
  run.applying = true
  try {
    const r = await call(`/api/plans/${encodeURIComponent(run.plan.planId)}/apply`, ApplyResponse, {})
    state.value = r.state
    run.applyResult = r.result
    if (r.result.ok) {
      run.planStatus = 'applied'
      const c = r.result.created
      const bits = [c.workOrderId, ...c.purchaseOrders.map((p) => p.id)].filter(Boolean)
      const review = c.purchaseOrders.filter((p) => p.status === 'pending_review')
      if (review.length)
        toast('warn', `${review.length} PO${review.length > 1 ? 's' : ''} need review`, review.map((p) => p.id).join(', '), {
          action: { label: 'Open review queue', path: '/review' },
          ms: 6000,
        })
      toast(
        'ok',
        'Plan applied',
        bits.join(' · '),
        c.workOrderId ? { action: { label: `View ${c.workOrderId}`, ref: { kind: 'wo', id: c.workOrderId } } } : {},
      )
    } else {
      run.planStatus = 'blocked'
      toast('bad', 'Blocked at apply', r.result.blockedReasons[0])
    }
  } catch (e) {
    toast('bad', 'Failed', friendly(e))
  } finally {
    run.applying = false
  }
}

export async function discardCurrentPlan() {
  if (!run.plan) return
  try {
    state.value = await call(`/api/plans/${encodeURIComponent(run.plan.planId)}/discard`, StateResponse, {})
    run.planStatus = 'discarded'
    toast('info', 'Plan discarded', 'Nothing was written')
  } catch (e) {
    toast('bad', 'Failed', friendly(e))
  }
}

export async function decidePo(poId: string, decision: 'approve' | 'reject') {
  try {
    const r = await call(`/api/pos/${encodeURIComponent(poId)}/decision`, PoDecisionResponse, { decision })
    state.value = r.state
    if (r.result.ok)
      toast(decision === 'approve' ? 'ok' : 'info', `${poId} ${decision === 'approve' ? 'approved' : 'rejected'}`, undefined, {
        action: { label: `View ${poId}`, ref: { kind: 'po', id: poId } },
      })
    else toast('bad', 'Not allowed', r.result.message)
  } catch (e) {
    toast('bad', 'Failed', friendly(e))
  }
}

export async function loadEvals(): Promise<EvalHistory> {
  return call('/api/evals', EvalHistory)
}
