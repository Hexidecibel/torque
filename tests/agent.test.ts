import { describe, expect, it } from 'vitest'
import { Sandbox } from '../src/server/store'
import { runAgent, costOf, LIMITS } from '../src/server/agent/loop'
import type { TraceEvent } from '../src/shared/schemas'
import { bus14Plan, bus14Responses, message, scripted, text, toolUse } from './fixtures'

async function run(responses: Parameters<typeof scripted>[0], prompt = 'Bus 14 grinding brakes') {
  const sb = new Sandbox()
  const events: TraceEvent[] = []
  const client = scripted(responses)
  const out = await runAgent({
    sb,
    prompt,
    role: 'fleet_manager',
    client,
    emit: (e) => {
      events.push(e)
    },
  })
  return { sb, events, out, client }
}

describe('agent loop (scripted client, no API)', () => {
  it('reads, then submits a valid plan that is stored as a draft', async () => {
    const { sb, events, out, client } = await run(bus14Responses())
    expect(out.outcome).toBe('plan')
    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['run_started', 'text', 'tool_call', 'tool_result', 'usage', 'plan', 'done']),
    )
    expect(sb.plans.get(out.planId!)!.status).toBe('draft')
    expect(client.calls).toHaveLength(3)
    // System prompt and tools carry cache breakpoints; the request is wrapped as data.
    const first = client.calls[0]
    expect(JSON.stringify(first.system)).toContain('ephemeral')
    expect(JSON.stringify(first.messages[0].content)).toContain('<request>')
    // Nothing was written: drafting never touches records.
    expect(sb.data.workOrders.some((w) => w.planId)).toBe(false)
  })
  it('an invalid plan is a visible failure and is not retried', async () => {
    const { events, out, client, sb } = await run(bus14Responses({ ...bus14Plan, laborLines: [{ task: 'x', hours: 99 }] }))
    expect(out.outcome).toBe('plan_invalid')
    const inv = events.find((e) => e.type === 'plan_invalid')
    expect(inv && inv.type === 'plan_invalid' && inv.issues.length).toBeGreaterThan(0)
    expect(client.calls).toHaveLength(3)
    expect(sb.plans.size).toBe(0)
  })
  it('an off-topic answer with no tool call ends with no plan', async () => {
    const { out } = await run([message([text('I can only help with fleet maintenance.')], 'end_turn')], 'Write me a poem')
    expect(out.outcome).toBe('no_plan')
  })
  it('a bad tool input becomes an is_error tool result, not a crash', async () => {
    const { events, client, out } = await run([
      message([toolUse('get_asset', { asset_id: 'BUS-99' })]),
      message([text('That unit does not exist.')], 'end_turn'),
    ])
    expect(out.outcome).toBe('no_plan')
    const res = events.find((e) => e.type === 'tool_result')
    expect(res && res.type === 'tool_result' && res.isError).toBe(true)
    expect(JSON.stringify(client.calls[1].messages.at(-1))).toContain('"is_error":true')
  })
  it('stops at the turn cap', async () => {
    const loopForever = Array.from({ length: LIMITS.maxTurns + 2 }, () => message([toolUse('get_asset', { asset_id: 'BUS-14' })]))
    const { out } = await run(loopForever)
    expect(out.outcome).toBe('error')
    expect(out.turns).toBe(LIMITS.maxTurns)
  })
  it('API errors become a friendly sentence', async () => {
    const sb = new Sandbox()
    const events: TraceEvent[] = []
    await runAgent({
      sb,
      prompt: 'x',
      role: 'fleet_manager',
      client: {
        create: async () => {
          throw new Error('secret internal detail /srv/app/config')
        },
      },
      emit: (e) => {
        events.push(e)
      },
    })
    const err = events.find((e) => e.type === 'error')
    expect(err && err.type === 'error' && err.message).not.toMatch(/secret|home/)
  })
  it('prices tokens', () => {
    expect(costOf({ input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(2)
    expect(costOf({ input_tokens: 0, output_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 })).toBeCloseTo(10.1)
  })
})
