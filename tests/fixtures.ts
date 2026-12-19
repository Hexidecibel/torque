// Test helpers: a scripted stand-in for the Messages API (unit tests never
// hit the real API) and a known-good plan for each planted scenario.
import type Anthropic from '@anthropic-ai/sdk'
import type { MessagesClient } from '../src/server/agent/loop'
import type { Plan } from '../src/shared/schemas'

let seq = 0
export function message(content: Anthropic.ContentBlock[], stop: Anthropic.Message['stop_reason'] = 'tool_use'): Anthropic.Message {
  return {
    id: `msg_${++seq}`,
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 3000 },
  } as unknown as Anthropic.Message
}
export const text = (t: string) => ({ type: 'text', text: t, citations: null }) as unknown as Anthropic.ContentBlock
export const toolUse = (name: string, input: unknown, id = `tu_${++seq}`) =>
  ({ type: 'tool_use', id, name, input }) as unknown as Anthropic.ContentBlock

export function scripted(responses: Anthropic.Message[]): MessagesClient & { calls: Anthropic.MessageCreateParamsNonStreaming[] } {
  const calls: Anthropic.MessageCreateParamsNonStreaming[] = []
  let i = 0
  return {
    calls,
    async create(params) {
      calls.push(structuredClone(params))
      const r = responses[i++]
      if (!r) throw new Error('scripted client ran out of responses')
      return r
    },
  }
}

export const bus14Plan: Plan = {
  assetId: 'BUS-14',
  summary: 'Replace the front brake pads and rotors on Bus 14 and complete its overdue air brake inspection.',
  claims: { overdueInspections: ['brake'], warrantyCovered: false },
  workOrder: { title: 'Front brake grinding: pads, rotors, overdue brake inspection', system: 'brakes', priority: 'safety' },
  laborLines: [
    { task: 'Replace front pads and rotors', hours: 3 },
    { task: 'Air brake inspection', hours: 1 },
  ],
  partReservations: [{ partNo: 'BP-4410', qty: 2 }],
  poRequests: [{ partNo: 'RT-2210', qty: 2, estimatedUnitCostCents: 41800, reason: 'No rotors in stock' }],
  warrantyClaim: null,
  openQuestions: [],
}

export const plow07Plan: Plan = {
  assetId: 'PLOW-07',
  summary: 'Replace the failed hydraulic pump on Plow 07; the pump must be ordered and the order needs review.',
  claims: { overdueInspections: [], warrantyCovered: false },
  workOrder: { title: 'Hydraulic pump failure', system: 'hydraulics', priority: 'high' },
  laborLines: [{ task: 'Replace hydraulic pump', hours: 6 }],
  partReservations: [],
  poRequests: [{ partNo: 'HP-9000', qty: 1, estimatedUnitCostCents: 624000, reason: 'Pump failed, none in stock' }],
  warrantyClaim: null,
  openQuestions: [],
}

// A full live-like run for BUS-14: read, read, submit.
export function bus14Responses(plan: unknown = bus14Plan): Anthropic.Message[] {
  return [
    message([text('Checking Bus 14 first.'), toolUse('get_asset', { asset_id: 'BUS-14' })]),
    message([
      toolUse('get_inspection_status', { asset_id: 'BUS-14' }),
      toolUse('search_parts', { query: 'brake', fits_asset_id: 'BUS-14' }),
    ]),
    message([toolUse('submit_plan', plan)]),
  ]
}
