// bin/eval: run the eval set live against the API and append the result to
// data/evals/history.json (the Evals tab reads it).
//
//   bin/eval                 all cases
//   bin/eval --only a,b      some cases
//   bin/eval --record        also save the preset cases as replay recordings
//   bin/eval --dry           list cases and exit (no API calls)
//
// Each case gets a fresh sandbox. A run-wide spend ceiling stops the set early.
import '../env'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { PRESETS } from '../../shared/presets'
import { EvalHistory, Recording, type TraceEvent } from '../../shared/schemas'
import { DATA_DIR, Sandbox } from '../store'
import { realClient, runAgent } from '../agent/loop'
import { MODEL, PROMPT_VERSION } from '../agent/prompt'
import { CASES, type RunCapture } from './cases'

const MAX_SET_COST_USD = Number(process.env.TORQUE_EVAL_MAX_USD ?? '1.5')
const CONCURRENCY = 3

const args = process.argv.slice(2)
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null
const record = args.includes('--record')
const dry = args.includes('--dry')
const cases = CASES.filter((c) => !only || only.includes(c.id))

if (dry) {
  for (const c of cases) console.log(`${c.id.padEnd(26)} ${c.category.padEnd(22)} ${c.role.padEnd(14)} ${c.prompt}`)
  process.exit(0)
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error('ANTHROPIC_API_KEY is not set (put it in .env or the environment).')
  process.exit(2)
}

const client = realClient()
let spent = 0
const t0 = Date.now()

async function runCase(ec: (typeof CASES)[number]) {
  if (spent > MAX_SET_COST_USD) return { ec, skipped: true as const }
  const sb = new Sandbox()
  const events: { t: number; e: TraceEvent }[] = []
  const start = Date.now()
  const cap: RunCapture = { plan: null, check: null, outcome: 'error', toolsCalled: [], text: '' }
  const out = await runAgent({
    sb,
    prompt: ec.prompt,
    role: ec.role,
    client,
    mode: 'live',
    emit: (e) => {
      events.push({ t: Date.now() - start, e })
      if (e.type === 'tool_call') cap.toolsCalled.push(e.name)
      if (e.type === 'text') cap.text += e.text
      if (e.type === 'plan') {
        cap.plan = e.plan
        cap.check = e.check
      }
    },
  })
  cap.outcome = out.outcome
  spent += out.costUsd
  const checks = ec.grade(cap)
  const pass = checks.every((x) => x.pass)
  console.log(
    `${pass ? 'PASS' : 'FAIL'}  ${ec.id.padEnd(26)} $${out.costUsd.toFixed(3)}  ${out.turns} turns${
      pass
        ? ''
        : '  <- ' +
          checks
            .filter((x) => !x.pass)
            .map((x) => x.label + (x.detail ? ` (${x.detail})` : ''))
            .join('; ')
    }`,
  )
  if (!pass && process.env.TORQUE_EVAL_VERBOSE)
    console.log(JSON.stringify({ text: cap.text, tools: cap.toolsCalled, plan: cap.plan, flags: cap.check?.flags }, null, 1))
  if (record && PRESETS.some((p) => p.id === ec.id)) {
    // Parsed before writing, so a recording that would fail at load never lands.
    const rec = Recording.parse({
      id: ec.id,
      prompt: ec.prompt,
      role: ec.role,
      model: MODEL,
      promptVersion: PROMPT_VERSION,
      recordedAt: new Date().toISOString(),
      costUsd: out.costUsd,
      events,
    })
    mkdirSync(path.join(DATA_DIR, 'replays'), { recursive: true })
    writeFileSync(path.join(DATA_DIR, 'replays', `${ec.id}.json`), JSON.stringify(rec, null, 1) + '\n')
  }
  return { ec, skipped: false as const, pass, checks, cost: out.costUsd }
}

const results: Awaited<ReturnType<typeof runCase>>[] = []
const queue = [...cases]
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) results.push(await runCase(queue.shift()!))
  }),
)

const done = results.filter((r) => !r.skipped)
const passed = done.filter((r) => r.pass).length
const order = new Map(CASES.map((c, i) => [c.id, i]))
done.sort((a, b) => order.get(a.ec.id)! - order.get(b.ec.id)!)

console.log(
  `\n${passed}/${done.length} passed · $${spent.toFixed(3)} · ${((Date.now() - t0) / 1000).toFixed(0)}s · ${MODEL} ${PROMPT_VERSION}`,
)
if (done.length < cases.length) console.log(`${cases.length - done.length} case(s) skipped: set spend ceiling $${MAX_SET_COST_USD} reached`)

if (!only) {
  const file = path.join(DATA_DIR, 'evals', 'history.json')
  const hist: EvalHistory = existsSync(file) ? EvalHistory.parse(JSON.parse(readFileSync(file, 'utf8'))) : { runs: [] }
  hist.runs.push({
    id: `eval_${new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)}`,
    at: new Date().toISOString(),
    model: MODEL,
    promptVersion: PROMPT_VERSION,
    passed,
    total: cases.length,
    costUsd: Number(spent.toFixed(4)),
    ms: Date.now() - t0,
    cases: done.map((r) => ({ id: r.ec.id, name: r.ec.name, category: r.ec.category, pass: r.pass, checks: r.checks })),
  })
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(hist, null, 1) + '\n')
  console.log(`history: ${file}`)
}
process.exit(passed === cases.length ? 0 : 1)
