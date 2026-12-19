// The zod schemas are the contract between seed data, recordings, the model,
// the server and the client. These tests hold each of those to it.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createApp } from '../src/server/app'
import { Sandbox } from '../src/server/store'
import { runAgent } from '../src/server/agent/loop'
import { TOOLS, toInputSchema } from '../src/server/agent/tools'
import { checkPlan } from '../src/server/agent/guardrails'
import { applyPlan } from '../src/server/apply'
import { formatCents, laborCents } from '../src/shared/money'
import {
  Asset,
  PurchaseOrder,
  Recording,
  Seed,
  StateResponse,
  ToolInputs,
  TraceEvent,
  WorkOrder,
  PlanSchema,
  PlanCheck,
  Part,
  type ToolName,
} from '../src/shared/schemas'
import { bus14Plan, bus14Responses, message, plow07Plan, scripted, toolUse } from './fixtures'

const REPO = path.resolve(import.meta.dirname, '..')
const seedRaw = JSON.parse(readFileSync(path.join(REPO, 'data/seed.json'), 'utf8'))
const replayDir = path.join(REPO, 'data/replays')

describe('data files', () => {
  it('every seed record parses', () => {
    const r = Seed.safeParse(seedRaw)
    expect(r.error?.issues ?? []).toEqual([])
  })
  it('every recorded replay parses, tool outputs included', () => {
    const files = readdirSync(replayDir).filter((f) => f.endsWith('.json'))
    expect(files.length).toBeGreaterThan(0)
    for (const f of files) {
      const r = Recording.safeParse(JSON.parse(readFileSync(path.join(replayDir, f), 'utf8')))
      expect({ f, issues: r.error?.issues ?? [] }).toEqual({ f, issues: [] })
    }
  })
  it('a seed with a float price is rejected', () => {
    const bad = structuredClone(seedRaw)
    bad.parts[0].unitCostCents = 12.5
    expect(Seed.safeParse(bad).success).toBe(false)
  })
})

describe('round trips', () => {
  // What the server sends is JSON; what the client parses must come back equal.
  const trip = (schema: { parse: (x: unknown) => unknown }, v: unknown) => schema.parse(JSON.parse(JSON.stringify(v)))
  const seed = Seed.parse(seedRaw)
  it.each([
    ['asset', Asset, seed.assets[0]],
    ['part', Part, seed.parts[0]],
    ['work order', WorkOrder, seed.workOrders.find((w) => w.sublet) ?? seed.workOrders[0]],
    ['plan', PlanSchema, bus14Plan],
  ] as const)('%s', (_name, schema, value) => {
    expect(trip(schema, value)).toEqual(value)
  })
  it('plan check and purchase order from a real sandbox', () => {
    const sb = new Sandbox()
    const check = checkPlan(sb, plow07Plan, 'fleet_manager')
    expect(trip(PlanCheck, check)).toEqual(check)
    sb.plans.set('plan_000000000002', {
      planId: 'plan_000000000002',
      runId: 'run_000000000002',
      createdAt: new Date().toISOString(),
      createdByRole: 'fleet_manager',
      plan: plow07Plan,
      check,
      status: 'draft',
      basis: sb.basisFor(plow07Plan),
    })
    expect(applyPlan(sb, 'plan_000000000002', 'fleet_manager').ok).toBe(true)
    expect(sb.purchaseOrders.length).toBeGreaterThan(0)
    for (const po of sb.purchaseOrders) expect(trip(PurchaseOrder, po)).toEqual(po)
  })
  it('the /api/state snapshot', async () => {
    const app = createApp({ client: () => scripted([]) })
    const body = await (await app.request('/api/state')).json()
    expect(StateResponse.safeParse(body).error?.issues ?? []).toEqual([])
  })
})

describe('money is integer cents', () => {
  it('formats cents as dollars', () => {
    expect(formatCents(500000)).toBe('$5,000')
    expect(formatCents(41850)).toBe('$418.50')
    expect(formatCents(99)).toBe('$0.99')
  })
  it('labor rounds once, after multiplying', () => {
    expect(laborCents(1.3, 9600)).toBe(12480)
    expect(Number.isInteger(laborCents(0.1, 9999))).toBe(true)
  })
})

describe('tool schemas', () => {
  it('input_schema is generated from the zod schema for every tool', () => {
    for (const t of TOOLS) expect(t.input_schema).toEqual(toInputSchema(ToolInputs[t.name as ToolName]))
    expect(TOOLS.map((t) => t.name).sort()).toEqual(Object.keys(ToolInputs).sort())
  })
  it('the request sends exactly those tools', async () => {
    const client = scripted(bus14Responses())
    await runAgent({ sb: new Sandbox(), prompt: 'Bus 14 grinding brakes', role: 'fleet_manager', client, emit: () => {} })
    const sent = (client.calls[0].tools as typeof TOOLS).map((t) => ({ name: t.name, schema: t.input_schema }))
    expect(sent).toEqual(TOOLS.map((t) => ({ name: t.name, schema: t.input_schema })))
  })
  it('a bad tool argument is a visible error in the trace, not a crash', async () => {
    const client = scripted([
      message([toolUse('get_wo_history', { asset_id: 'BUS-14', limit: 'lots' })]),
      message([toolUse('submit_plan', bus14Plan)]),
    ])
    const events: TraceEvent[] = []
    const out = await runAgent({
      sb: new Sandbox(),
      prompt: 'Bus 14 grinding brakes',
      role: 'fleet_manager',
      client,
      emit: (e) => {
        events.push(e)
      },
    })
    const res = events.find((e) => e.type === 'tool_result')
    expect(res).toMatchObject({ isError: true, output: { error: expect.stringContaining('Invalid input for get_wo_history') } })
    expect(out.outcome).toBe('plan')
    for (const e of events) expect(TraceEvent.safeParse(e).success).toBe(true)
  })
})

describe('request bodies', () => {
  const app = createApp({ client: () => scripted([]) })
  async function postRaw(url: string, body: string) {
    const sid = (await app.request('/api/state')).headers.getSetCookie()[0].split(';')[0]
    return app.request(url, { method: 'POST', headers: { 'content-type': 'application/json', cookie: sid }, body })
  }
  it.each([
    ['/api/role', '{"role":"janitor"}', 'role'],
    ['/api/role', 'not json', 'role'],
    ['/api/runs', '{"prompt":"x"}', 'prompt'],
    ['/api/runs', '{"prompt":"Bus 14 brakes","extra":1}', '_'],
    ['/api/pos/PO-1/decision', '{"decision":"maybe"}', 'decision'],
  ])('%s %s -> 400 with field errors', async (url, body, field) => {
    const res = await postRaw(url, body)
    expect(res.status).toBe(400)
    const j = await res.json()
    expect(typeof j.error).toBe('string')
    expect(j.fields).toHaveProperty(field)
    expect(JSON.stringify(j)).not.toMatch(/at .*\.ts|ZodError|stack/)
  })
})
