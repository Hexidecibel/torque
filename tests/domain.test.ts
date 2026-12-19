import { describe, expect, it } from 'vitest'
import { Sandbox, normalizeAssetId } from '../src/server/store'
import { inspectionStatus, warrantyCovers, warrantyStatus } from '../src/server/domain'
import { runReadTool, ToolInputError } from '../src/server/agent/tools'

describe('domain rules (fixed as-of date 2026-12-21)', () => {
  const sb = new Sandbox()
  it('BUS-14 brake inspection is 26 days overdue', () => {
    const brake = inspectionStatus(sb.asset('BUS-14')!, sb.asOf).find((s) => s.kind === 'brake')!
    expect(brake.state).toBe('overdue')
    expect(brake.dueDate).toBe('2026-11-25')
    expect(brake.daysUntilDue).toBe(-26)
  })
  it('PATROL-22 transmission is under warranty, PATROL-09 is over the mileage limit', () => {
    expect(warrantyCovers(sb.asset('PATROL-22')!, sb.asOf, 'transmission')).toBe(true)
    expect(warrantyCovers(sb.asset('PATROL-22')!, sb.asOf, 'brakes')).toBe(false)
    expect(warrantyCovers(sb.asset('PATROL-09')!, sb.asOf, 'transmission')).toBe(false)
    expect(warrantyStatus(sb.asset('PATROL-09')!, sb.asOf).reason).toMatch(/mileage/i)
  })
  it('normalizes human asset names', () => {
    expect(normalizeAssetId('Bus 14')).toBe('BUS-14')
    expect(normalizeAssetId('refuse 3')).toBe('REF-03')
    expect(normalizeAssetId('plow07')).toBe('PLOW-07')
  })
  it('read tools answer from records and reject unknown assets', () => {
    const a = runReadTool(sb, 'get_asset', { asset_id: 'bus 14' }) as { id: string }
    expect(a.id).toBe('BUS-14')
    expect(() => runReadTool(sb, 'get_asset', { asset_id: 'BUS-99' })).toThrow(ToolInputError)
    expect(() => runReadTool(sb, 'delete_everything', {})).toThrow()
  })
  it('labor guide returns flat-rate times for the asset type only', () => {
    const g = runReadTool(sb, 'get_labor_guide', { asset_id: 'BUS-14', system: 'brakes' }) as {
      tasks: { code: string; hours: number; vmrs: string }[]
    }
    expect(g.tasks.length).toBeGreaterThan(0)
    expect(g.tasks.every((t) => t.vmrs === '013')).toBe(true)
    const patrol = runReadTool(sb, 'get_labor_guide', { asset_id: 'PATROL-22' }) as { tasks: { code: string }[] }
    expect(patrol.tasks.map((t) => t.code)).not.toContain('LG-065-01')
  })
  it('out-of-service units report days down from the as-of date', () => {
    const a = runReadTool(sb, 'get_asset', { asset_id: 'PLOW-07' }) as { outOfService: { daysDown: number } | null; meter: string }
    expect(a.outOfService?.daysDown).toBe(4)
    expect(a.meter).toBe('odometer and engine hours')
  })
})
