import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { toCards, type ShowStep } from '../src/shared/showcards'

// Rebuild the client's step list from a recorded run, the way the page does.
function stepsOf(file: string): ShowStep[] {
  const rec = JSON.parse(readFileSync(`data/replays/${file}.json`, 'utf8')) as { events: { e: Record<string, unknown> }[] }
  const out: ShowStep[] = []
  let n = 0
  for (const { e } of rec.events) {
    if (e.type === 'tool_call' && e.name !== 'submit_plan')
      out.push({ key: `s${++n}`, kind: 'tool', name: e.name as string, input: e.input, done: false, id: e.id } as ShowStep)
    else if (e.type === 'tool_result') {
      const s = out.find((x) => (x as { id?: unknown }).id === e.id)
      if (s) Object.assign(s, { output: e.output, isError: e.isError, done: true })
    } else if (e.type === 'plan') out.push({ key: `s${++n}`, kind: 'plan', flags: 1, blocks: 0 })
  }
  return out
}

describe('show cards', () => {
  it('turns the Bus 14 run into short plain lines from the records', () => {
    const cards = toCards(stepsOf('bus14-brakes'))
    const texts = cards.map((c) => c.text)
    expect(texts[0]).toBe('Pulled up Bus 14 · 88,412 mi')
    expect(texts).toContain('Warranty expired')
    expect(texts).toContain('Brake inspection (air) 26 days overdue')
    expect(texts).toContain('Air disc brake pad set + 2 more in stock')
    expect(texts).toContain('Brake rotor out of stock')
    expect(texts.at(-1)).toBe('Plan drafted and checked')
    const caught = cards.filter((c) => c.tag === 'Caught').map((c) => c.text)
    expect(caught).toEqual(['Brake inspection (air) 26 days overdue'])
    for (const t of texts) expect(t.length).toBeLessThanOrEqual(60)
  })

  it('every recorded run gives one line per lookup at most a few words long', () => {
    for (const f of ['plow07-pump', 'patrol22-trans', 'patrol09-trans', 'ref03-packer']) {
      const cards = toCards(stepsOf(f))
      expect(cards.length).toBeGreaterThan(3)
      for (const c of cards) {
        expect(c.busy).toBeFalsy()
        expect(c.text.length).toBeLessThanOrEqual(60)
      }
    }
  })

  it('shows a busy line while a lookup runs, and failures in plain words', () => {
    const cards = toCards([
      { key: 'a', kind: 'tool', name: 'get_pm_status', done: false },
      { key: 'b', kind: 'tool', name: 'get_asset', done: true, isError: true, output: { error: 'No asset "BUS-99".' } },
    ])
    expect(cards[0]).toMatchObject({ busy: true, text: 'Checking scheduled maintenance' })
    expect(cards[1]).toMatchObject({ tone: 'bad', text: 'Lookup failed: No asset "BUS-99".' })
  })
})
