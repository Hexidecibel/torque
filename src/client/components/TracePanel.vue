<script setup lang="ts">
import { computed, ref } from 'vue'
import { run } from '../lib/api'
import { apiCost, secs, tokens, toReadable, humanize } from '../lib/format'
import Icon from './Icon.vue'

const open = ref<Record<string, boolean>>({})
const toggle = (k: string) => (open.value[k] = !open.value[k])

const TOOL_LABEL: Record<string, string> = {
  get_asset: 'Look up asset',
  get_wo_history: 'Work order history',
  get_pm_status: 'Preventive maintenance status',
  get_inspection_status: 'Inspection status',
  search_parts: 'Search parts catalog',
  get_labor_guide: 'Flat-rate labor guide',
}

function argLine(input: unknown): string {
  if (!input || typeof input !== 'object') return ''
  return Object.values(input as Record<string, unknown>).filter((v) => v !== undefined && v !== '').map(String).join(' · ')
}

function resultLine(name: string, out: unknown, isError?: boolean): string {
  if (isError) return (out as { error?: string })?.error ?? 'The tool reported an error.'
  const o = (out ?? {}) as Record<string, unknown>
  switch (name) {
    case 'get_asset':
    {
      const oos = o.outOfService as { daysDown?: number } | null
      const meter = o.odometer ? ` · ${Number(o.odometer).toLocaleString()} mi` : o.engineHours ? ` · ${Number(o.engineHours).toLocaleString()} hrs` : ''
      return [o.year, o.make, o.model].filter(Boolean).join(' ') + meter + (oos ? ` · out of service ${oos.daysDown ?? 0}d` : '')
    }
    case 'get_wo_history': {
      const n = Array.isArray(o.workOrders) ? o.workOrders.length : 0
      return `${n} work order${n === 1 ? '' : 's'}`
    }
    case 'get_inspection_status':
    case 'get_pm_status': {
      const items = (Array.isArray(o.inspections) ? o.inspections : Array.isArray(o.pm) ? o.pm : []) as { state?: string }[]
      const over = items.filter((i) => i.state === 'overdue').length
      const soon = items.filter((i) => i.state === 'due_soon').length
      return over ? `${over} overdue${soon ? `, ${soon} due soon` : ''}` : soon ? `${soon} due soon` : `${items.length} checked, none overdue`
    }
    case 'get_labor_guide': {
      const n = Array.isArray(o.tasks) ? o.tasks.length : 0
      return `${n} flat-rate task${n === 1 ? '' : 's'}`
    }
    case 'search_parts': {
      const n = Array.isArray(o.parts) ? o.parts.length : 0
      return `${n} part${n === 1 ? '' : 's'} found`
    }
  }
  return 'Done'
}

const running = computed(() => run.status === 'running')
const cachedShare = computed(() => {
  const total = run.tok.input + run.tok.cacheRead + run.tok.cacheWrite
  return total ? Math.round((run.tok.cacheRead / total) * 100) : 0
})
</script>

<template>
  <section class="card trace" aria-labelledby="trace-title">
    <div class="card-head">
      <div id="trace-title" class="card-title">
        <span class="live-dot" :class="{ on: running }" aria-hidden="true" />
        Agent trace
        <span v-if="run.mode === 'replay'" class="badge"><Icon name="replay" :size="12" /> Recorded run</span>
        <span v-else-if="run.mode === 'live'" class="badge badge-accent"><Icon name="bolt" :size="12" /> Live</span>
      </div>
      <div class="meter tnum" aria-live="off">
        <span v-if="run.mode === 'replay'" title="Replays do not call the model">$0.00 · replay</span>
        <template v-else>
          <span title="API cost of this run">{{ apiCost(run.cost) }}</span>
          <span class="sep">·</span>
          <span :title="`${run.tok.input} input, ${run.tok.cacheRead} cached, ${run.tok.output} output tokens`">{{ tokens(run.tok.input + run.tok.cacheRead + run.tok.cacheWrite + run.tok.output) }} tok</span>
          <span v-if="cachedShare" class="sep">·</span>
          <span v-if="cachedShare" title="Share of input served from the prompt cache">{{ cachedShare }}% cached</span>
        </template>
      </div>
    </div>

    <ol class="steps">
      <li class="step rise">
        <span class="rail"><span class="node user"><Icon name="user" :size="12" /></span></span>
        <div class="body">
          <div class="label">Request</div>
          <p class="prompt">{{ run.prompt }}</p>
        </div>
      </li>

      <li v-for="s in run.steps" :key="s.key" class="step rise">
        <template v-if="s.kind === 'text'">
          <span class="rail"><span class="node"><Icon name="sparkle" :size="12" /></span></span>
          <div class="body"><p class="say">{{ s.text }}</p></div>
        </template>

        <template v-else-if="s.kind === 'tool'">
          <span class="rail"><span class="node" :class="{ busy: !s.done, err: s.isError }">
            <span v-if="!s.done" class="spinner" />
            <Icon v-else :name="s.isError ? 'x' : 'check'" :size="12" />
          </span></span>
          <div class="body">
            <button
              class="tool" type="button" :aria-expanded="!!open[s.key]" :disabled="!s.done"
              @click="toggle(s.key)"
            >
              <span class="tname">{{ TOOL_LABEL[s.name] ?? humanize(s.name) }}</span>
              <span class="targs mono">{{ argLine(s.input) }}</span>
              <span v-if="s.done" class="tres" :class="{ bad: s.isError }">{{ resultLine(s.name, s.output, s.isError) }}</span>
              <span v-else class="tres muted">reading…</span>
              <span v-if="s.done" class="tms tnum muted">{{ secs(s.ms ?? 0) }}</span>
              <Icon v-if="s.done" name="chevronDown" :size="14" class="chev" :class="{ open: open[s.key] }" />
            </button>
            <div v-if="open[s.key]" class="data rise">
              <div class="data-head eyebrow">Read-only tool · {{ s.name }}</div>
              <pre class="mono">{{ toReadable(s.output).trim() }}</pre>
            </div>
          </div>
        </template>

        <template v-else-if="s.kind === 'plan'">
          <span class="rail"><span class="node ok"><Icon name="doc" :size="12" /></span></span>
          <div class="body">
            <div class="label">Plan submitted and validated</div>
            <p class="say muted">
              Schema check passed.
              <template v-if="s.blocks">{{ s.blocks }} blocking issue{{ s.blocks > 1 ? 's' : '' }} found by the guardrails.</template>
              <template v-else-if="s.flags">{{ s.flags }} thing{{ s.flags > 1 ? 's' : '' }} for you to check.</template>
              <template v-else>Guardrails found nothing to fix.</template>
              Nothing has changed yet.
            </p>
          </div>
        </template>

        <template v-else-if="s.kind === 'invalid'">
          <span class="rail"><span class="node err"><Icon name="alert" :size="12" /></span></span>
          <div class="body">
            <div class="callout bad">
              <div class="ct">The model's plan failed validation</div>
              <p>I show this instead of retrying quietly. Nothing was saved, and there is nothing to apply.</p>
              <ul><li v-for="(i, n) in s.issues" :key="n" class="mono">{{ i }}</li></ul>
            </div>
          </div>
        </template>

        <template v-else-if="s.kind === 'error'">
          <span class="rail"><span class="node err"><Icon name="alert" :size="12" /></span></span>
          <div class="body">
            <div class="callout bad"><div class="ct">{{ s.message }}</div></div>
          </div>
        </template>
      </li>

      <li v-if="running" class="step thinking" aria-live="polite">
        <span class="rail"><span class="node busy"><span class="spinner" /></span></span>
        <div class="body">
          <span class="skel" style="width: 62%; height: 12px" />
          <span class="skel" style="width: 38%; height: 12px; margin-top: 8px" />
          <span class="sr-only">The agent is working</span>
        </div>
      </li>
    </ol>

    <div v-if="run.status !== 'running' && run.outcome" class="foot tnum rise">
      <span v-if="run.outcome === 'plan'"><Icon name="check" :size="13" /> Finished</span>
      <span v-else-if="run.outcome === 'no_plan'"><Icon name="info" :size="13" /> No plan: the agent answered without proposing changes</span>
      <span v-else-if="run.outcome === 'plan_invalid'"><Icon name="alert" :size="13" /> Stopped: invalid plan</span>
      <span v-else-if="run.outcome === 'refusal'"><Icon name="alert" :size="13" /> Declined</span>
      <span v-else><Icon name="alert" :size="13" /> Stopped</span>
      <span class="muted">{{ secs(run.ms) }} · {{ run.turns }} turn{{ run.turns === 1 ? '' : 's' }}<template v-if="run.mode !== 'replay'"> · {{ apiCost(run.cost) }}</template></span>
    </div>
  </section>
</template>

<style scoped>
.trace { overflow: hidden; }
.live-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--border-strong); }
.live-dot.on { background: var(--accent); animation: pulse-ring 1.6s infinite; }
.meter { display: flex; gap: 6px; font-size: 12px; color: var(--muted); }
.meter .sep { opacity: 0.6; }
.steps { list-style: none; margin: 0; padding: 14px 16px 6px; }
.step { display: grid; grid-template-columns: 26px 1fr; gap: 12px; position: relative; padding-bottom: 14px; }
.step::before {
  content: ''; position: absolute; left: 12.5px; top: 26px; bottom: 0; width: 1px; background: var(--border);
}
.step:last-child::before { display: none; }
.rail { display: flex; justify-content: center; }
.node {
  width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center;
  background: var(--surface-2); border: 1px solid var(--border-strong); color: var(--text-2);
}
.node.user { color: var(--text); }
.node.busy { color: var(--accent); border-color: var(--accent-line); background: var(--accent-soft); }
.node.ok { color: var(--accent-strong); border-color: var(--accent-line); background: var(--accent-soft); }
.node.err { color: var(--bad); border-color: rgba(248, 113, 113, 0.4); background: var(--bad-soft); }
.node .spinner { width: 12px; height: 12px; }
.body { min-width: 0; padding-top: 3px; }
.label { font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: 2px; }
.prompt { color: var(--text); font-weight: 500; white-space: pre-wrap; overflow-wrap: anywhere; }
.say { color: var(--text-2); white-space: pre-wrap; overflow-wrap: anywhere; }

.tool {
  width: 100%; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  text-align: left; padding: 6px 10px; margin: -4px 0 0 -10px; width: calc(100% + 10px);
  background: transparent; border: 1px solid transparent; border-radius: 8px; cursor: pointer;
  transition: background var(--t-fast), border-color var(--t-fast);
}
.tool:hover:not(:disabled) { background: var(--surface-2); border-color: var(--border); }
.tool:disabled { cursor: default; }
.tname { font-weight: 600; color: var(--text); }
.targs { color: var(--accent-strong); font-size: 12px; }
.tres { color: var(--text-2); font-size: 13px; }
.tres.bad { color: #fca5a5; }
.tms { margin-left: auto; font-size: 12px; }
.chev { color: var(--muted); transition: transform var(--t-fast); }
.chev.open { transform: rotate(180deg); }
.data { margin-top: 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-elev); overflow: hidden; }
.data-head { padding: 8px 12px; border-bottom: 1px solid var(--border); }
.data pre { margin: 0; padding: 10px 12px; max-height: 260px; overflow: auto; white-space: pre-wrap; color: var(--text-2); font-size: 12px; line-height: 1.55; }

.callout { border-radius: 9px; padding: 12px 14px; border: 1px solid; }
.callout.bad { background: var(--bad-soft); border-color: rgba(248, 113, 113, 0.35); }
.callout .ct { font-weight: 600; color: #fecaca; }
.callout p { color: var(--text-2); margin-top: 4px; }
.callout ul { margin: 8px 0 0; padding-left: 18px; color: var(--text-2); font-size: 12px; }

.thinking .body { display: flex; flex-direction: column; padding-top: 6px; }
.foot {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 10px 16px; border-top: 1px solid var(--border); font-size: 12.5px; color: var(--text-2);
}
.foot > span:first-child { display: inline-flex; align-items: center; gap: 6px; }
</style>
