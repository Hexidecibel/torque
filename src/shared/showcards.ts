// The run as plain-language cards: one short line per thing the agent looked up,
// built only from the real tool calls and their results. Nothing here is written
// by the model, so a card can't claim more than the records said.

export interface ShowStep {
  key: string
  kind: string
  name?: string
  input?: unknown
  output?: unknown
  isError?: boolean
  done?: boolean
  flags?: number
  blocks?: number
  message?: string
}

type CardTone = '' | 'caught' | 'ok' | 'warn' | 'bad'
export interface ShowCard {
  key: string
  icon: string
  text: string
  tone: CardTone
  /** Short word in a chip, e.g. "Caught". */
  tag?: string
  busy?: boolean
  /** The trace step it came from, for the drill-in. */
  step?: string
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : [])
const num = (v: unknown) => (typeof v === 'number' ? v : null)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

const BUSY: Record<string, string> = {
  get_asset: 'Pulling up the unit',
  get_wo_history: 'Reading repair history',
  get_inspection_status: 'Checking inspections',
  get_pm_status: 'Checking scheduled maintenance',
  search_parts: 'Checking parts on hand',
  get_labor_guide: 'Opening the labor guide',
  submit_plan: 'Writing the plan',
}

/** "Air disc brake pad set, front axle" -> "Air disc brake pad set" */
const partName = (d: string) => d.split(',')[0].trim()
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Unit icon for an asset type. */
export function unitIcon(type: string | undefined): string {
  if (type === 'school_bus' || type === 'van') return 'bus'
  if (type === 'patrol' || type === 'pickup' || type === 'ambulance') return 'car'
  return 'truck'
}

function toolCards(s: ShowStep): ShowCard[] {
  const o = obj(s.output)
  const base = { step: s.key }
  const k = (n: number) => `${s.key}.${n}`
  if (!s.done) return [{ key: k(0), icon: 'search', text: BUSY[s.name ?? ''] ?? 'Looking it up', tone: '', busy: true, ...base }]
  if (s.isError) return [{ key: k(0), icon: 'alert', text: `Lookup failed: ${str(o.error) || s.name}`, tone: 'bad', ...base }]
  switch (s.name) {
    case 'get_asset': {
      const unit = str(o.unit) || str(o.id)
      const odo = num(o.odometer)
      const hrs = num(o.engineHours)
      const meter = odo != null ? `${odo.toLocaleString('en-US')} mi` : hrs != null ? `${hrs.toLocaleString('en-US')} h` : ''
      const out: ShowCard[] = [
        { key: k(0), icon: unitIcon(str(o.type)), text: [`Pulled up ${unit}`, meter].filter(Boolean).join(' · '), tone: '', ...base },
      ]
      const oos = obj(o.outOfService)
      if (o.outOfService)
        out.push({ key: k(1), icon: 'alert', text: `Out of service ${num(oos.daysDown) ?? 0} days`, tone: 'bad', ...base })
      const w = obj(o.warranty)
      if (w.active === true) out.push({ key: k(2), icon: 'shieldCheck', text: 'Under warranty', tone: 'caught', tag: 'Caught', ...base })
      else if (w.hasWarranty === true) out.push({ key: k(2), icon: 'shield', text: 'Warranty expired', tone: '', ...base })
      return out
    }
    case 'get_wo_history': {
      const wos = arr(o.workOrders)
      return [{ key: k(0), icon: 'clipboard', text: `Read ${plural(wos.length, 'past work order')}`, tone: '', ...base }]
    }
    case 'get_inspection_status': {
      const over = arr(o.inspections).filter((i) => i.state === 'overdue')
      if (!over.length) return [{ key: k(0), icon: 'check', text: 'Inspections up to date', tone: 'ok', ...base }]
      return over.map((i, n) => ({
        key: k(n),
        icon: 'alert',
        text: `${str(i.label)} ${-(num(i.daysUntilDue) ?? 0)} days overdue`,
        tone: 'caught' as const,
        tag: 'Caught',
        ...base,
      }))
    }
    case 'get_pm_status': {
      const pm = arr(o.pm)
      const over = pm.filter((p) => p.state === 'overdue')
      if (over.length)
        return over.map((p, n) => ({
          key: k(n),
          icon: 'clock',
          text: `${str(p.code)} ${str(p.label)} overdue`,
          tone: 'caught' as const,
          tag: 'Caught',
          ...base,
        }))
      const soon = pm.find((p) => p.state === 'due_soon')
      if (soon) return [{ key: k(0), icon: 'clock', text: `${str(soon.code)} service due soon`, tone: '', ...base }]
      return [{ key: k(0), icon: 'check', text: 'Maintenance on schedule', tone: 'ok', ...base }]
    }
    case 'search_parts': {
      const parts = arr(o.parts)
      if (!parts.length) return [{ key: k(0), icon: 'package', text: 'No matching parts in the shop', tone: 'warn', ...base }]
      const out: ShowCard[] = []
      const have = parts.filter((p) => (num(p.available) ?? 0) > 0)
      const none = parts.find((p) => (num(p.available) ?? 0) <= 0)
      if (have.length) {
        const name = partName(str(have[0].description))
        const text = have.length > 1 ? `${name} + ${have.length - 1} more in stock` : `${name} in stock · bin ${str(have[0].bin)}`
        out.push({ key: k(0), icon: 'package', text, tone: '', ...base })
      }
      if (none) out.push({ key: k(1), icon: 'cart', text: `${partName(str(none.description))} out of stock`, tone: 'warn', ...base })
      return out
    }
    case 'get_labor_guide': {
      const tasks = arr(o.tasks)
      return [{ key: k(0), icon: 'clock', text: `Looked up ${plural(tasks.length, 'labor time')}`, tone: '', ...base }]
    }
  }
  return [{ key: k(0), icon: 'search', text: 'Looked it up', tone: '', ...base }]
}

export function toCards(steps: ShowStep[]): ShowCard[] {
  const out: ShowCard[] = []
  for (const s of steps) {
    if (s.kind === 'tool') out.push(...toolCards(s))
    else if (s.kind === 'plan')
      out.push(
        s.blocks
          ? { key: s.key, icon: 'x', text: `Plan drafted · ${plural(s.blocks, 'problem')} to fix`, tone: 'bad', step: s.key }
          : { key: s.key, icon: 'shieldCheck', text: 'Plan drafted and checked', tone: 'ok', step: s.key },
      )
    else if (s.kind === 'invalid') out.push({ key: s.key, icon: 'x', text: 'Plan failed the format check', tone: 'bad', step: s.key })
    else if (s.kind === 'error') out.push({ key: s.key, icon: 'alert', text: s.message ?? 'Something went wrong', tone: 'bad' })
  }
  // De-duplicate repeated lookups (the same line twice reads as a stutter).
  const seen = new Set<string>()
  return out.filter((c) => (c.busy || !seen.has(c.text) ? (seen.add(c.text), true) : false))
}
