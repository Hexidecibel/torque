// Replay mode: re-stream a recorded live run.
//
// Recordings (data/replays/*.json, made by bin/record-replays) hold the trace
// events with their original timing. On playback the PLAN is not trusted from
// the file: guardrails are re-run against this visitor's sandbox and role, and
// the plan is stored as a fresh draft, so Apply, role checks and the review
// queue behave exactly as they do live.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { PRESETS } from '../shared/presets'
import { Recording, type ReplayReason, type Role, type TraceEvent } from '../shared/schemas'
import { DATA_DIR, normalizeAssetId, type Sandbox } from './store'
import { checkPlan } from './agent/guardrails'
import { newId } from './agent/loop'
import { REPLAY_COPY } from './spend'
import { parseOrDie } from './validate'

export type { Recording }

let cache: Recording[] | null = null
export function loadRecordings(): Recording[] {
  if (cache) return cache
  const dir = path.join(DATA_DIR, 'replays')
  let files: string[]
  try {
    files = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
  } catch {
    files = []
  }
  cache = files.map((f) => {
    const file = path.join(dir, f)
    return parseOrDie(Recording, JSON.parse(readFileSync(file, 'utf8')), file)
  })
  return cache
}

// Which recording answers this prompt: an exact preset, else the first preset
// whose asset the prompt names, else the first recording.
export function pickRecording(prompt: string, recordings = loadRecordings()): Recording | null {
  if (!recordings.length) return null
  const byId = new Map(recordings.map((r) => [r.id, r]))
  const exact = PRESETS.find((p) => p.prompt.trim() === prompt.trim())
  if (exact && byId.has(exact.id)) return byId.get(exact.id)!
  const tokens =
    prompt.toUpperCase().match(/\b(BUS|PATROL|PLOW|REF(?:USE)?|PU|PICKUP|VAN|LDR|LOADER|SWP|SWEEPER|AMB|MEDIC)[\s-]?(\d{1,3})\b/g) ?? []
  for (const tok of tokens) {
    const id = normalizeAssetId(tok)
    const preset = PRESETS.find((p) => p.assetId === id && byId.has(p.id))
    if (preset) return byId.get(preset.id)!
  }
  return byId.get(PRESETS[0].id) ?? recordings[0]
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve()
    const t = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        resolve()
      },
      { once: true },
    )
  })

export async function playRecording(o: {
  sb: Sandbox
  rec: Recording
  role: Role
  reason: ReplayReason
  prompt: string
  emit: (e: TraceEvent) => void | Promise<void>
  signal?: AbortSignal
  speed?: number
}): Promise<{ planId?: string }> {
  const speed = o.speed ?? 1
  // Recorded runs take 20-40s live; replays are compressed to stay watchable.
  const total = o.rec.events.at(-1)?.t ?? 0
  const scale = total > 9000 ? 9000 / total : 1
  let last = 0
  let planId: string | undefined
  for (const { t, e } of o.rec.events) {
    if (o.signal?.aborted) break
    const wait = Math.min(1600, Math.max(0, (t - last) * scale)) / speed
    last = t
    if (wait > 0) await sleep(wait, o.signal)
    if (e.type === 'run_started') {
      await o.emit({ ...e, runId: newId('run'), mode: 'replay', replayOf: o.rec.prompt, reason: REPLAY_COPY[o.reason] })
    } else if (e.type === 'plan') {
      const plan = e.plan
      const check = checkPlan(o.sb, plan, o.role)
      planId = newId('plan')
      o.sb.plans.set(planId, {
        planId,
        runId: 'replay',
        createdAt: new Date().toISOString(),
        createdByRole: o.role,
        plan,
        check,
        status: 'draft',
        basis: o.sb.basisFor(plan),
      })
      o.sb.log({
        planId,
        actor: o.sb.userFor(o.role).name,
        role: o.role,
        action: 'plan_drafted',
        detail: `(recorded run) ${plan.summary.slice(0, 140)}`,
        ok: true,
      })
      await o.emit({ type: 'plan', planId, plan, check })
    } else if (e.type === 'done') {
      // A replay costs nothing; show that rather than the recorded cost.
      await o.emit({ ...e, costUsd: 0 })
    } else if (e.type === 'usage') {
      await o.emit({ ...e, costUsd: 0 })
    } else {
      await o.emit(e)
    }
  }
  return { planId }
}
