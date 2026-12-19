// The run trace, streamed to the browser as server-sent events. One event per
// SSE message; the SSE `event:` name is the `type`.
import { z } from 'zod'
import { PlanId, RunId, UsdMetered } from './common'
import { PlanCheck, PlanSchema } from './plan'

export const RunMode = z.enum(['live', 'replay', 'mock'])
export type RunMode = z.infer<typeof RunMode>

export const RunOutcome = z.enum(['plan', 'no_plan', 'plan_invalid', 'error', 'refusal'])
export type RunOutcome = z.infer<typeof RunOutcome>

export const TraceEvent = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('run_started'), runId: RunId, mode: RunMode, model: z.string(), prompt: z.string(),
    replayOf: z.string().optional(), reason: z.string().optional(),
  }),
  z.object({ type: z.literal('text'), text: z.string() }),
  // Tool payloads are typed per tool in tools.ts; the trace carries them as-is.
  z.object({ type: z.literal('tool_call'), id: z.string().min(1), name: z.string().min(1), input: z.unknown() }),
  z.object({
    type: z.literal('tool_result'), id: z.string().min(1), name: z.string().min(1), output: z.unknown(),
    isError: z.boolean(), ms: z.int().nonnegative(),
  }),
  z.object({ type: z.literal('plan'), planId: PlanId, plan: PlanSchema, check: PlanCheck }),
  z.object({ type: z.literal('plan_invalid'), issues: z.array(z.string()), raw: z.unknown() }),
  z.object({
    type: z.literal('usage'), turn: z.int().positive(),
    inputTokens: z.int().nonnegative(), outputTokens: z.int().nonnegative(),
    cacheReadTokens: z.int().nonnegative(), cacheWriteTokens: z.int().nonnegative(),
    costUsd: UsdMetered,
  }),
  z.object({ type: z.literal('error'), message: z.string() }),
  z.object({
    type: z.literal('done'), costUsd: UsdMetered, turns: z.int().nonnegative(), ms: z.int().nonnegative(), outcome: RunOutcome,
  }),
])
export type TraceEvent = z.infer<typeof TraceEvent>
export type TraceEventOf<T extends TraceEvent['type']> = Extract<TraceEvent, { type: T }>
