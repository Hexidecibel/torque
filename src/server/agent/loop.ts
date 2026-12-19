// The agent loop. A manual loop rather than an SDK tool runner, because the
// interesting part of this app is what happens BETWEEN model turns: each tool
// call is streamed to the browser, the plan is validated by code, and the loop
// stops at the plan instead of acting on it.
import Anthropic from '@anthropic-ai/sdk'
import { randomBytes } from 'node:crypto'
import { MAX_PROMPT_CHARS, PlanSchema, type RunMode, type RunOutcome as Outcome, type Role, type TraceEvent } from '../../shared/schemas'
import type { Sandbox } from '../store'
import { TOOLS, ToolInputError, runReadTool } from './tools'
import { MODEL, SYSTEM_PROMPT, wrapRequest } from './prompt'
import { checkPlan } from './guardrails'

export const LIMITS = {
  maxPromptChars: MAX_PROMPT_CHARS,
  maxTurns: 8,
  maxTokens: 8000,
  maxToolResultChars: 6000,
  // Hard per-run ceiling, on top of the daily and per-key caps in spend.ts.
  maxRunCostUsd: 0.4,
}

// Sonnet 5.5 list prices, USD per million tokens (5-minute cache writes).
const PRICES = { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 }

export function costOf(u: {
  input_tokens: number
  output_tokens: number
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
}): number {
  return (
    (u.input_tokens * PRICES.input +
      u.output_tokens * PRICES.output +
      (u.cache_creation_input_tokens ?? 0) * PRICES.cacheWrite +
      (u.cache_read_input_tokens ?? 0) * PRICES.cacheRead) /
    1_000_000
  )
}

// The narrow slice of the SDK the loop uses, so tests can pass a fake.
export interface MessagesClient {
  create(params: Anthropic.MessageCreateParamsNonStreaming, opts?: { signal?: AbortSignal }): Promise<Anthropic.Message>
}

export function realClient(): MessagesClient {
  const client = new Anthropic({ maxRetries: 2, timeout: 90_000 })
  return { create: (params, opts) => client.messages.create(params, { signal: opts?.signal }) }
}

export interface RunOptions {
  sb: Sandbox
  prompt: string
  role: Role
  client: MessagesClient
  emit: (e: TraceEvent) => void | Promise<void>
  signal?: AbortSignal
  mode?: Exclude<RunMode, 'replay'>
}

export interface RunOutcome {
  runId: string
  costUsd: number
  turns: number
  outcome: Outcome
  planId?: string
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString('hex')}`
}

function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + '\n[truncated]' : s
}

// What the browser may see when the API fails: a sentence, never a stack,
// a request id or a key fragment.
function friendlyApiError(err: unknown): string {
  if (err instanceof Anthropic.RateLimitError) return 'The AI service is busy right now. Try again in a minute.'
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)
    return 'Live AI is unavailable at the moment. Recorded runs still work.'
  if (err instanceof Anthropic.APIConnectionTimeoutError) return 'The AI service took too long to answer. Try again.'
  if (err instanceof Anthropic.APIConnectionError) return 'Could not reach the AI service. Try again shortly.'
  if (err instanceof Anthropic.APIError && (err.status ?? 0) >= 500) return 'The AI service had a temporary problem. Try again.'
  if (err instanceof Anthropic.APIUserAbortError) return 'The run was stopped.'
  return 'Something went wrong while planning. Try again.'
}

export async function runAgent(o: RunOptions): Promise<RunOutcome> {
  const runId = newId('run')
  const started = Date.now()
  let cost = 0
  let turns = 0
  const prompt = o.prompt.slice(0, LIMITS.maxPromptChars)
  await o.emit({ type: 'run_started', runId, mode: o.mode ?? 'live', model: MODEL, prompt })

  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: wrapRequest(prompt, o.sb.data.roles[o.role].label) }]

  const finish = async (outcome: RunOutcome['outcome'], planId?: string): Promise<RunOutcome> => {
    await o.emit({ type: 'done', costUsd: cost, turns, ms: Date.now() - started, outcome })
    return { runId, costUsd: cost, turns, outcome, planId }
  }

  while (turns < LIMITS.maxTurns) {
    if (cost >= LIMITS.maxRunCostUsd) {
      await o.emit({ type: 'error', message: 'This run hit its cost limit before finishing. Try a more specific request.' })
      return finish('error')
    }
    turns++
    let response: Anthropic.Message
    try {
      response = await o.client.create(
        {
          model: MODEL,
          max_tokens: LIMITS.maxTokens,
          // System prompt and tools are both cached (breakpoints on the system
          // block and on the last tool), so turns 2+ and later runs read the
          // ~3k-token prefix at the cache price.
          system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
          tools: TOOLS,
          tool_choice: { type: 'auto' },
          output_config: { effort: 'medium' },
          messages,
        },
        { signal: o.signal },
      )
    } catch (err) {
      console.error(
        `[agent] ${runId} turn ${turns}: ${err instanceof Error ? err.name : 'error'}: ${err instanceof Error ? err.message.slice(0, 300) : ''}`,
      )
      await o.emit({ type: 'error', message: friendlyApiError(err) })
      return finish('error')
    }

    const turnCost = costOf(response.usage)
    cost += turnCost
    await o.emit({
      type: 'usage',
      turn: turns,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
      costUsd: turnCost,
    })

    for (const block of response.content) {
      if (block.type === 'text' && block.text.trim()) await o.emit({ type: 'text', text: block.text.trim().slice(0, 2000) })
    }

    if (response.stop_reason === 'refusal') {
      await o.emit({ type: 'error', message: 'The model declined this request. Try describing a maintenance need for a specific unit.' })
      return finish('refusal')
    }

    const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use')

    if (response.stop_reason === 'max_tokens') {
      await o.emit({ type: 'error', message: 'The plan ran too long to finish. Try a narrower request.' })
      return finish('error')
    }

    // The plan ends the run. Even if the model also asked for more reads in
    // the same turn, the plan is the deliverable; nothing after it matters.
    const submit = toolUses.find((t) => t.name === 'submit_plan')
    if (submit) {
      await o.emit({ type: 'tool_call', id: submit.id, name: submit.name, input: summarizePlanCall(submit.input) })
      const parsed = PlanSchema.safeParse(submit.input)
      if (!parsed.success) {
        // A visible failure, never a silent retry.
        const issues = parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || '(plan)'}: ${i.message}`)
        await o.emit({ type: 'plan_invalid', issues, raw: submit.input })
        return finish('plan_invalid')
      }
      const plan = parsed.data
      const check = checkPlan(o.sb, plan, o.role)
      const planId = newId('plan')
      o.sb.plans.set(planId, {
        planId,
        runId,
        createdAt: new Date().toISOString(),
        createdByRole: o.role,
        plan,
        check,
        status: 'draft',
        basis: o.sb.basisFor(plan),
      })
      const actor = o.sb.userFor(o.role).name
      o.sb.log({ planId, actor, role: o.role, action: 'plan_drafted', detail: plan.summary.slice(0, 160), ok: true })
      const blocking = check.flags.filter((f) => f.severity !== 'info')
      if (blocking.length) {
        o.sb.log({ planId, actor, role: o.role, action: 'guardrails_flagged', detail: blocking.map((f) => f.code).join(', '), ok: false })
      }
      await o.emit({ type: 'plan', planId, plan, check })
      return finish('plan', planId)
    }

    if (response.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: response.content })
      continue
    }

    if (toolUses.length === 0) {
      // Answered in text without a plan (ambiguous or off-topic request).
      return finish('no_plan')
    }

    // Whole content back, so any thinking blocks stay attached to their turn.
    messages.push({ role: 'assistant', content: response.content })
    const results: Anthropic.ToolResultBlockParam[] = []
    for (const tu of toolUses) {
      await o.emit({ type: 'tool_call', id: tu.id, name: tu.name, input: tu.input })
      const t0 = Date.now()
      let output: unknown
      let isError = false
      try {
        output = runReadTool(o.sb, tu.name, tu.input)
      } catch (err) {
        isError = true
        output = { error: err instanceof ToolInputError ? err.message : 'Tool failed.' }
      }
      await o.emit({ type: 'tool_result', id: tu.id, name: tu.name, output, isError, ms: Date.now() - t0 })
      results.push({
        type: 'tool_result',
        tool_use_id: tu.id,
        content: clip(JSON.stringify(output), LIMITS.maxToolResultChars),
        ...(isError ? { is_error: true } : {}),
      })
    }
    messages.push({ role: 'user', content: results })
  }

  await o.emit({
    type: 'error',
    message: `The agent used all ${LIMITS.maxTurns} steps without finishing a plan. Try a more specific request.`,
  })
  return finish('error')
}

function summarizePlanCall(input: unknown): unknown {
  const p = (input ?? {}) as Record<string, unknown>
  return { assetId: p.assetId, summary: typeof p.summary === 'string' ? p.summary.slice(0, 200) : undefined }
}
