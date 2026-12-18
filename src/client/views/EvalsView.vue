<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { loadEvals } from '../lib/api'
import { apiCost, date, secs, humanize } from '../lib/format'
import Icon from '../components/Icon.vue'
import EmptyState from '../components/EmptyState.vue'

interface Check { label: string; pass: boolean; detail?: string }
interface Case { id: string; name: string; category: string; pass: boolean; checks: Check[] }
interface EvalRun { id: string; at: string; model: string; promptVersion: string; passed: number; total: number; costUsd: number; ms: number; cases: Case[] }

const runs = ref<EvalRun[] | null>(null)
const error = ref('')
const selected = ref<string | null>(null)
const open = ref<Record<string, boolean>>({})

async function load() {
  error.value = ''
  runs.value = null
  try {
    const r = await loadEvals<{ runs: EvalRun[] }>()
    runs.value = r.runs ?? []
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Could not load eval history.'
  }
}
onMounted(load)

const newestFirst = computed(() => [...(runs.value ?? [])].reverse())
const current = computed(() => newestFirst.value.find((r) => r.id === selected.value) ?? newestFirst.value[0])
const pct = (r: EvalRun) => (r.total ? Math.round((r.passed / r.total) * 100) : 0)
const byCategory = computed(() => {
  const m = new Map<string, Case[]>()
  for (const c of current.value?.cases ?? []) {
    if (!m.has(c.category)) m.set(c.category, [])
    m.get(c.category)!.push(c)
  }
  return [...m.entries()]
})
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">Evals</h2>
        <p class="page-sub">
          Fixed scenarios run against the live model with <span class="mono">bin/eval</span>. Each one is graded by code against the
          seeded records, not by another model, and every run is kept with its model and prompt version so a change shows up as a diff in the score.
        </p>
      </div>
      <button class="btn btn-sm" type="button" @click="load"><Icon name="reset" :size="13" /> Refresh</button>
    </div>

    <div v-if="error" class="card">
      <EmptyState icon="alert" title="Could not load eval history" :body="error">
        <button class="btn btn-primary" type="button" @click="load">Try again</button>
      </EmptyState>
    </div>

    <div v-else-if="runs === null" aria-busy="true">
      <div class="kpis">
        <span v-for="i in 4" :key="i" class="skel" style="height: 78px; border-radius: 12px" />
      </div>
      <span class="skel" style="height: 320px; border-radius: 12px; margin-top: 16px" />
    </div>

    <div v-else-if="!runs.length" class="card">
      <EmptyState icon="flask" title="No eval runs recorded yet" body="Run bin/eval on the server to grade the current prompt and model. Results land here with their history." />
    </div>

    <template v-else-if="current">
      <div class="kpis">
        <div class="card kpi">
          <div class="eyebrow">Score</div>
          <div class="kv tnum" :class="pct(current) >= 90 ? 'ok' : pct(current) >= 70 ? 'warn' : 'bad'">{{ current.passed }}/{{ current.total }}</div>
          <div class="ks muted">{{ pct(current) }}% of scenarios pass</div>
        </div>
        <div class="card kpi"><div class="eyebrow">Model</div><div class="kv sm mono">{{ current.model }}</div><div class="ks muted">prompt {{ current.promptVersion }}</div></div>
        <div class="card kpi"><div class="eyebrow">Run cost</div><div class="kv tnum">{{ apiCost(current.costUsd) }}</div><div class="ks muted">{{ secs(current.ms) }} total</div></div>
        <div class="card kpi"><div class="eyebrow">Run</div><div class="kv sm tnum">{{ date(current.at) }}</div><div class="ks muted mono">{{ current.id }}</div></div>
      </div>

      <div class="cols">
        <div class="card">
          <div class="card-head"><div class="card-title"><Icon name="flask" :size="15" /> Scenarios</div></div>
          <div v-for="[cat, cases] in byCategory" :key="cat" class="cat">
            <div class="eyebrow ch">{{ humanize(cat) }}</div>
            <div v-for="c in cases" :key="c.id" class="case">
              <button class="crow" type="button" :aria-expanded="!!open[c.id]" @click="open[c.id] = !open[c.id]">
                <span class="cm" :class="c.pass ? 'ok' : 'bad'"><Icon :name="c.pass ? 'check' : 'x'" :size="12" /></span>
                <span class="cn">{{ c.name }}</span>
                <span class="muted tnum cc">{{ c.checks.filter((k) => k.pass).length }}/{{ c.checks.length }}</span>
                <Icon name="chevronDown" :size="14" class="chev" :class="{ open: open[c.id] }" />
              </button>
              <ul v-if="open[c.id]" class="checks rise">
                <li v-for="(k, i) in c.checks" :key="i" :class="k.pass ? 'ok' : 'bad'">
                  <Icon :name="k.pass ? 'check' : 'x'" :size="12" />
                  <span>{{ k.label }}<span v-if="k.detail" class="muted"> · {{ k.detail }}</span></span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div class="card-title"><Icon name="clock" :size="15" /> History</div></div>
          <ul class="hist">
            <li v-for="r in newestFirst" :key="r.id">
              <button type="button" class="hrow" :class="{ on: r.id === current.id }" @click="selected = r.id">
                <div class="hl">
                  <span class="tnum">{{ date(r.at) }}</span>
                  <span class="muted mono small">{{ r.model }} · {{ r.promptVersion }}</span>
                </div>
                <div class="bar" aria-hidden="true"><span :style="{ width: pct(r) + '%' }" :class="pct(r) >= 90 ? 'ok' : pct(r) >= 70 ? 'warn' : 'bad'" /></div>
                <span class="tnum hs">{{ r.passed }}/{{ r.total }}</span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.kpi { padding: 14px 16px; }
.kv { font-size: 24px; font-weight: 650; margin-top: 4px; color: var(--text); letter-spacing: -0.01em; overflow-wrap: anywhere; }
.kv.sm { font-size: 15px; margin-top: 8px; }
.kv.ok { color: var(--ok); } .kv.warn { color: var(--warn); } .kv.bad { color: var(--bad); }
.ks { font-size: 12px; margin-top: 2px; }
.cols { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 16px; margin-top: 16px; align-items: start; }
.cat { padding: 6px 0; border-bottom: 1px solid var(--border); }
.cat:last-child { border-bottom: 0; }
.ch { padding: 8px 16px 4px; }
.crow {
  width: 100%; display: flex; align-items: center; gap: 10px; padding: 8px 16px; background: none; border: 0;
  color: var(--text); font: inherit; font-size: 13.5px; text-align: left; cursor: pointer; transition: background var(--t-fast);
}
.crow:hover { background: var(--surface-2); }
.cm { width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; flex: none; }
.cm.ok { background: var(--ok-soft); color: var(--ok); } .cm.bad { background: var(--bad-soft); color: var(--bad); }
.cn { flex: 1; }
.cc { font-size: 12px; }
.chev { color: var(--muted); transition: transform var(--t-fast); }
.chev.open { transform: rotate(180deg); }
.checks { list-style: none; margin: 0 16px 8px 46px; padding: 8px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-elev); font-size: 12.5px; }
.checks li { display: flex; gap: 8px; align-items: flex-start; padding: 3px 0; color: var(--text-2); }
.checks li svg { margin-top: 3px; flex: none; }
.checks li.ok svg { color: var(--ok); } .checks li.bad svg { color: var(--bad); }
.checks li.bad { color: var(--text); }
.hist { list-style: none; margin: 0; padding: 6px; }
.hrow {
  width: 100%; display: grid; grid-template-columns: 1fr 80px 44px; gap: 10px; align-items: center; padding: 8px 10px;
  background: none; border: 1px solid transparent; border-radius: 8px; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; text-align: left;
  transition: background var(--t-fast), border-color var(--t-fast);
}
.hrow:hover { background: var(--surface-2); }
.hrow.on { background: var(--surface-3); border-color: var(--border-strong); }
.hl { display: flex; flex-direction: column; min-width: 0; }
.small { font-size: 11.5px; }
.bar { height: 6px; border-radius: 99px; background: var(--surface-3); overflow: hidden; }
.bar span { display: block; height: 100%; border-radius: 99px; }
.bar .ok { background: var(--ok); } .bar .warn { background: var(--warn); } .bar .bad { background: var(--bad); }
.hs { text-align: right; font-weight: 600; }
@media (max-width: 1000px) { .cols { grid-template-columns: 1fr; } .kpis { grid-template-columns: repeat(2, 1fr); } }
</style>
