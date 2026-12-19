// Runs before every test file: point state and data at throwaway copies so
// tests never touch state/ (live spend, invites) or need recorded replays.
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp = mkdtempSync(path.join(os.tmpdir(), 'torque-test-'))
process.env.TORQUE_STATE_DIR = path.join(tmp, 'state')
process.env.DATA_DIR = path.join(tmp, 'data')
delete process.env.ANTHROPIC_API_KEY
delete process.env.TORQUE_OPEN_LIVE
mkdirSync(path.join(tmp, 'data', 'replays'), { recursive: true })
copyFileSync(path.resolve(import.meta.dirname, '../data/seed.json'), path.join(tmp, 'data', 'seed.json'))

const plan = {
  assetId: 'BUS-14',
  summary: 'Replace the front brake pads on Bus 14 and complete its overdue air brake inspection.',
  claims: { overdueInspections: ['brake'], warrantyCovered: false },
  workOrder: { title: 'Front brake grinding', system: 'brakes', priority: 'safety' },
  laborLines: [{ task: 'Replace front pads', hours: 2 }],
  partReservations: [{ partNo: 'BP-4410', qty: 2 }],
  poRequests: [],
  warrantyClaim: null,
  openQuestions: [],
}
writeFileSync(
  path.join(tmp, 'data', 'replays', 'bus14-brakes.json'),
  JSON.stringify({
    id: 'bus14-brakes',
    prompt: 'recorded',
    role: 'fleet_manager',
    model: 'claude-sonnet-5-5',
    promptVersion: 'test',
    recordedAt: '2026-12-18T00:00:00Z',
    costUsd: 0.03,
    events: [
      { t: 0, e: { type: 'run_started', runId: 'run_000000000001', mode: 'live', model: 'claude-sonnet-5-5', prompt: 'recorded' } },
      { t: 10, e: { type: 'tool_call', id: 't1', name: 'get_asset', input: { asset_id: 'BUS-14' } } },
      {
        t: 20,
        e: { type: 'tool_result', id: 't1', name: 'get_asset', output: { error: 'Trimmed from the test fixture' }, isError: true, ms: 1 },
      },
      { t: 30, e: { type: 'usage', turn: 1, inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.01 } },
      {
        t: 40,
        e: {
          type: 'plan',
          planId: 'plan_000000000001',
          plan,
          check: {
            flags: [],
            poRouting: [],
            permission: { role: 'fleet_manager', allowed: true, missing: [] },
            estimatedCost: { laborCents: 0, partsCents: 0, poCents: 0 },
          },
        },
      },
      { t: 50, e: { type: 'done', costUsd: 0.03, turns: 2, ms: 50, outcome: 'plan' } },
    ],
  }),
)
