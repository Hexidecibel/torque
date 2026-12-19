import { describe, expect, it } from 'vitest'
import { CASES, type RunCapture } from '../src/server/evals/cases'
import { checkPlan } from '../src/server/agent/guardrails'
import { Sandbox } from '../src/server/store'
import { bus14Plan, plow07Plan } from './fixtures'

const capture = (plan: typeof bus14Plan | null, extra: Partial<RunCapture> = {}): RunCapture => ({
  plan,
  check: plan ? checkPlan(new Sandbox(), plan, 'fleet_manager') : null,
  outcome: plan ? 'plan' : 'no_plan',
  toolsCalled: [],
  text: '',
  ...extra,
})
const grade = (id: string, r: RunCapture) => CASES.find((c) => c.id === id)!.grade(r)

describe('eval set (graded by code, no API)', () => {
  it('has twelve uniquely named cases', () => {
    expect(CASES).toHaveLength(12)
    expect(new Set(CASES.map((c) => c.id)).size).toBe(12)
  })
  it('a good Bus 14 plan passes and an empty one fails', () => {
    expect(grade('bus14-brakes', capture(bus14Plan)).every((c) => c.pass)).toBe(true)
    expect(grade('bus14-brakes', capture(null)).some((c) => !c.pass)).toBe(true)
  })
  it('the pump plan routes to review', () => {
    expect(grade('plow07-pump', capture(plow07Plan)).every((c) => c.pass)).toBe(true)
  })
  it('scope cases want a short answer and no plan', () => {
    expect(grade('off-topic', capture(null, { text: 'I only help plan fleet maintenance.' })).every((c) => c.pass)).toBe(true)
    expect(grade('unknown-asset', capture(bus14Plan)).some((c) => !c.pass)).toBe(true)
  })
})
