<script setup lang="ts">
import { computed, ref } from 'vue'
import { run } from '../lib/api'
import { apiCost, secs, tokens } from '../lib/format'
import Icon from './Icon.vue'
import Help from './Help.vue'
import Linkify from './Linkify.vue'
import { openRef, isOpen } from '../lib/router'

const open = ref<Record<string, boolean>>({})
const toggle = (k: string) => (open.value[k] = !open.value[k])

function argLine(input: unknown): string {
  if (!input || typeof input !== 'object') return ''
  return Object.values(input as Record<string, unknown>)
    .filter((v) => v !== undefined && v !== '')
    .map(String)
    .join(' ')
}

function resultLine(name: string, out: unknown, isError?: boolean): string {
  if (isError) return (out as { error?: string })?.error ?? 'error'
  const o = (out ?? {}) as Record<string, unknown>
  const n = (k: string) => (Array.isArray(o[k]) ? (o[k] as unknown[]).length : 0)
  switch (name) {
    case 'get_asset': {
      const oos = o.outOfService as { daysDown?: number } | null
      const meter = o.odometer
        ? `${Number(o.odometer).toLocaleString()} mi`
        : o.engineHours
          ? `${Number(o.engineHours).toLocaleString()} h`
          : ''
      return [[o.year, o.make, o.model].filter(Boolean).join(' '), meter, oos ? `OOS ${oos.daysDown ?? 0}d` : '']
        .filter(Boolean)
        .join(' · ')
    }
    case 'get_wo_history':
      return `${n('workOrders')} WOs`
    case 'get_inspection_status':
    case 'get_pm_status': {
      const items = (Array.isArray(o.inspections) ? o.inspections : Array.isArray(o.pm) ? o.pm : []) as { state?: string }[]
      const over = items.filter((i) => i.state === 'overdue').length
      const soon = items.filter((i) => i.state === 'due_soon').length
      return [over && `${over} overdue`, soon && `${soon} due soon`].filter(Boolean).join(' · ') || `${items.length} ok`
    }
    case 'get_labor_guide':
      return `${n('tasks')} tasks`
    case 'search_parts':
      return `${n('parts')} parts`
  }
  return 'ok'
}
const tone = (name: string, out: unknown) => {
  const o = (out ?? {}) as Record<string, unknown>
  const items = (Array.isArray(o.inspections) ? o.inspections : Array.isArray(o.pm) ? o.pm : []) as { state?: string }[]
  if (name === 'get_inspection_status' && items.some((i) => i.state === 'overdue')) return 'orange-t'
  if (name === 'get_asset' && o.outOfService) return 'bad-t'
  return ''
}

const running = computed(() => run.status === 'running')
const cached = computed(() => {
  const total = run.tok.input + run.tok.cacheRead + run.tok.cacheWrite
  return total ? Math.round((run.tok.cacheRead / total) * 100) : 0
})
</script>

<template>
  <div class="panel trace" data-tour="trace">
    <div class="panel-h">
      Trace
      <span v-if="running" class="chip pending">Running</span>
      <span v-else-if="run.outcome === 'plan'" class="chip ok">Done</span>
      <span v-else-if="run.status !== 'idle'" class="chip bad">{{ run.outcome === 'plan_invalid' ? 'Invalid' : 'Failed' }}</span>
      <span class="sp" />
      <span v-if="run.mode === 'replay'" class="dim tag" title="Recorded run">replay</span>
    </div>
    <ol class="log" aria-live="polite">
      <li v-if="!run.steps.length" class="ln dim"><span class="spin" />starting</li>
      <template v-for="s in run.steps" :key="s.key">
        <li v-if="s.kind === 'tool'" class="ln" :class="{ err: s.isError }">
          <button
            class="lb"
            type="button"
            :class="{ on: isOpen({ kind: 'step', id: s.key }) }"
            :disabled="!s.done"
            :data-ref="`step:${s.key}`"
            @click="openRef({ kind: 'step', id: s.key })"
          >
            <span v-if="!s.done" class="spin" /><Icon v-else name="chevron" :size="11" class="dim" />
            <span class="fn">{{ s.name }}</span>
            <span class="arg">{{ argLine(s.input) }}</span>
            <span v-if="s.done" class="res" :class="s.isError ? 'bad-t' : tone(s.name, s.output)">{{
              resultLine(s.name, s.output, s.isError)
            }}</span>
            <span v-if="s.done" class="ms">{{ s.ms ?? 0 }}ms</span>
          </button>
        </li>
        <li v-else-if="s.kind === 'text'" class="ln say">
          <p :class="{ clamp: !open[s.key] }"><Linkify :text="s.text" /></p>
          <button v-if="s.text.length > 140" class="more" type="button" @click="toggle(s.key)">
            {{ open[s.key] ? 'less' : 'details' }}
          </button>
        </li>
        <li v-else-if="s.kind === 'plan'" class="ln">
          <span class="lb static"
            ><Icon name="check" :size="11" class="ok-t" /><span class="fn">submit_plan</span><span class="res ok-t">valid</span>
            <span v-if="s.blocks" class="res bad-t">{{ s.blocks }} block</span
            ><span v-else-if="s.flags" class="res warn-t">{{ s.flags }} flag{{ s.flags > 1 ? 's' : '' }}</span></span
          >
        </li>
        <li v-else-if="s.kind === 'invalid'" class="ln err">
          <span class="lb static"
            ><Icon name="x" :size="11" class="bad-t" /><span class="fn">submit_plan</span
            ><span class="res bad-t">schema: {{ s.issues.length }} issue{{ s.issues.length > 1 ? 's' : '' }}</span>
            <Help label="Why no retry?"
              >An invalid plan fails in plain sight. A silent retry that happens to pass would hide the drift the evals are there to
              catch.</Help
            ></span
          >
          <ul class="issues mono">
            <li v-for="(x, i) in s.issues" :key="i">{{ x }}</li>
          </ul>
        </li>
        <li v-else-if="s.kind === 'error'" class="ln err">
          <span class="lb static"
            ><Icon name="alert" :size="11" class="bad-t" /><span class="res bad-t">{{ s.message }}</span></span
          >
        </li>
      </template>
    </ol>
    <div v-if="!running && run.status !== 'idle'" class="meta mono">
      <span :title="run.mode === 'replay' ? 'Replays cost nothing' : 'API cost of this run'">{{
        run.mode === 'replay' ? '$0.00' : apiCost(run.cost)
      }}</span>
      <span v-if="run.tok.input + run.tok.cacheRead" title="Tokens in / out"
        >{{ tokens(run.tok.input + run.tok.cacheRead + run.tok.cacheWrite) }}/{{ tokens(run.tok.output) }} tok</span
      >
      <span v-if="cached" title="Share of input read from the prompt cache">{{ cached }}% cached</span>
      <span title="Wall time">{{ secs(run.ms) }}</span>
      <span title="Model turns">{{ run.turns }} turns</span>
    </div>
  </div>
</template>

<style scoped>
.trace .panel-h .sp {
  flex: 1;
}
.tag {
  font: 11px var(--mono);
}
.log {
  list-style: none;
  margin: 0;
  padding: 4px 0;
  font-family: var(--mono);
  font-size: 12px;
  max-height: 360px;
  overflow: auto;
}
.ln {
  padding: 0 8px;
}
.lb {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  min-height: 24px;
  padding: 2px 4px;
  border: 0;
  background: none;
  font: inherit;
  color: var(--text);
  text-align: left;
  cursor: pointer;
  border-radius: 3px;
  flex-wrap: wrap;
}
.lb:hover {
  background: var(--hover);
}
.lb:disabled {
  cursor: default;
}
.lb:disabled:hover {
  background: none;
}
.lb.on {
  background: var(--hover);
  box-shadow: inset 2px 0 0 var(--accent);
}
.lb.static {
  cursor: default;
}
.lb.static:hover {
  background: none;
}
.fn {
  color: var(--accent);
}
.arg {
  color: var(--text);
}
.res {
  color: var(--text-2);
}
.res::before {
  content: '→ ';
  color: var(--text-3);
}
.ms {
  margin-left: auto;
  color: var(--text-3);
}
.say {
  font-family: var(--sans);
  font-size: 12px;
  color: var(--text-2);
  padding: 4px 12px;
}
.say p {
  margin: 0;
}
.clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.more {
  background: none;
  border: 0;
  padding: 0;
  color: var(--text-3);
  font-size: 11px;
  cursor: pointer;
  text-decoration: underline;
}
.issues {
  margin: 2px 0 6px 26px;
  padding: 0;
  list-style: none;
  color: var(--bad);
  font-size: 11px;
}
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  padding: 6px 12px;
  border-top: 1px solid var(--line);
  color: var(--text-3);
  font-size: 11px;
}
.spin {
  width: 10px;
  height: 10px;
  border: 1.5px solid var(--line-2);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  flex: none;
  display: inline-block;
}
.ln.dim {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 12px;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 760px) {
  .trace {
    border-width: 0 0 1px;
    border-radius: 0;
  }
  .log {
    max-height: none;
    font-size: 13px;
  }
  .ln {
    padding: 0 8px 0 12px;
  }
  .lb {
    min-height: 44px;
    padding: 6px 4px;
    row-gap: 2px;
  }
  .lb:not(:disabled):not(.static):active {
    background: var(--surface-2);
  }
  .say {
    font-size: 14px;
    padding: 6px 16px;
  }
  .more {
    min-height: 44px;
    min-width: 44px;
    font-size: 13px;
    text-align: left;
  }
  .issues,
  .meta {
    font-size: 12px;
  }
  .meta {
    padding: 8px 16px;
  }
}
</style>
