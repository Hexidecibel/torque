<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { loadEvals } from '../lib/api'
import { apiCost, date, secs, humanize } from '../lib/format'
import Icon from '../components/Icon.vue'
import type { EvalRun } from '../../shared/schemas'

const runs = ref<EvalRun[] | null>(null)
const error = ref('')
const selected = ref<string | null>(null)
const open = ref<Record<string, boolean>>({})
const tab = ref<'scen' | 'hist'>('scen')
function pick(id: string) {
  selected.value = id
  tab.value = 'scen'
}

async function load() {
  error.value = ''
  runs.value = null
  try {
    const r = await loadEvals()
    runs.value = r.runs
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Load failed'
  }
}
onMounted(load)

const newestFirst = computed(() => [...(runs.value ?? [])].reverse())
const current = computed(() => newestFirst.value.find((r) => r.id === selected.value) ?? newestFirst.value[0])
const pct = (r: EvalRun) => (r.total ? Math.round((r.passed / r.total) * 100) : 0)
const tone = (r: EvalRun) => (pct(r) >= 90 ? 'ok-t' : pct(r) >= 70 ? 'warn-t' : 'bad-t')
</script>

<template>
  <div v-if="error || runs === null || !runs.length || !current" class="page">
    <div v-if="error" class="panel">
      <div class="empty">Load failed<button class="btn sm" type="button" @click="load">Retry</button></div>
    </div>
    <div v-else-if="runs === null" class="panel" aria-busy="true">
      <div class="panel-b"><span class="skel sk4" /><span class="skel sk5" /></div>
    </div>
    <div v-else-if="!runs.length" class="panel"><div class="empty">No eval runs</div></div>
  </div>
  <div v-else class="view evals">
    <div class="mtabs">
      <div class="seg" role="group" aria-label="Show">
        <button type="button" :aria-pressed="tab === 'scen'" @click="tab = 'scen'">Scenarios</button>
        <button type="button" :aria-pressed="tab === 'hist'" @click="tab = 'hist'">
          History<span class="count">{{ runs.length }}</span>
        </button>
      </div>
    </div>
    <div class="page fit ev1" :class="{ mhide: tab !== 'scen' }">
      <div class="stats">
        <div>
          <span class="label">Score</span><b class="mono" :class="tone(current)">{{ current.passed }}/{{ current.total }}</b>
        </div>
        <div>
          <span class="label">Model</span><b class="mono">{{ current.model }}</b>
        </div>
        <div>
          <span class="label">Prompt</span><b class="mono">{{ current.promptVersion }}</b>
        </div>
        <div>
          <span class="label">Cost</span><b class="mono">{{ apiCost(current.costUsd) }}</b>
        </div>
        <div>
          <span class="label">Time</span><b class="mono">{{ secs(current.ms) }}</b>
        </div>
      </div>
      <div class="panel tpanel scen">
        <div class="panel-h">
          Scenarios <span class="count">{{ current.cases.length }}</span><span class="sp" /><span class="dim mono rid">{{
            current.id
          }}</span>
        </div>
        <div class="tbox">
          <table class="tbl">
            <thead>
              <tr>
                <th />
                <th>Scenario</th>
                <th class="hide-sm">Category</th>
                <th class="num">Checks</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="c in current.cases" :key="c.id">
                <tr
                  class="row click"
                  :aria-expanded="!!open[c.id]"
                  tabindex="0"
                  @click="open[c.id] = !open[c.id]"
                  @keydown.enter="open[c.id] = !open[c.id]"
                >
                  <td class="mk" :class="c.pass ? 'ok-t' : 'bad-t'"><Icon :name="c.pass ? 'check' : 'x'" :size="12" /></td>
                  <td>{{ c.name }}</td>
                  <td class="hide-sm muted">{{ humanize(c.category) }}</td>
                  <td class="num mono">{{ c.checks.filter((k) => k.pass).length }}/{{ c.checks.length }}</td>
                </tr>
                <tr v-if="open[c.id]" class="sub">
                  <td />
                  <td colspan="3">
                    <div v-for="(k, i) in c.checks" :key="i" class="chk mono" :class="k.pass ? '' : 'bad-t'">
                      {{ k.pass ? 'pass' : 'FAIL' }} {{ k.label }}<span v-if="k.detail" class="dim"> · {{ k.detail }}</span>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
          <div v-if="!current.cases.length" class="tempty">No scenarios in this run</div>
        </div>
      </div>
    </div>
    <div class="page fit ev2" :class="{ mhide: tab !== 'hist' }">
      <div class="panel tpanel">
        <div class="panel-h">
          History <span class="count">{{ runs.length }}</span>
        </div>
        <div class="tbox">
          <table class="tbl">
            <thead>
              <tr>
                <th>Run</th>
                <th class="hide-sm">Prompt</th>
                <th class="num">Score</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="r in newestFirst"
                :key="r.id"
                class="row click"
                :class="{ on: r.id === current.id }"
                tabindex="0"
                @click="pick(r.id)"
                @keydown.enter="pick(r.id)"
              >
                <td class="nowrap">{{ date(r.at) }}</td>
                <td class="hide-sm mono muted">{{ r.promptVersion }}</td>
                <td class="num mono" :class="tone(r)">{{ r.passed }}/{{ r.total }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.evals {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
}
.ev1 {
  padding-right: 5px;
}
.ev2 {
  padding-left: 5px;
}
.panel-h .sp {
  flex: 1;
}
.rid {
  font-weight: 400;
  font-size: 11px;
}
.row {
  cursor: pointer;
}
.row:hover td {
  background: var(--hover);
}
.row:active td,
.row.on td {
  background: var(--surface-2);
}
.row:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.mk {
  width: 22px;
}
.sub td {
  background: var(--bg);
  padding-top: 4px;
  padding-bottom: 8px;
}
.chk {
  font-size: 11.5px;
  line-height: 1.6;
  white-space: pre-wrap;
}
@media (max-width: 1000px) {
  .evals {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(0, 1.4fr) minmax(0, 1fr);
  }
  .ev1 {
    padding-right: 16px;
  }
  .ev2 {
    padding-left: 16px;
    padding-top: 0;
  }
}
@media (max-width: 760px) {
  .evals {
    display: flex;
    flex-direction: column;
  }
  .stats {
    flex-wrap: wrap;
  }
  .stats > div {
    flex: 1 1 30%;
    padding: 5px 10px;
    border-bottom: 0;
  }
  .stats b {
    font-size: 13px;
    overflow-wrap: anywhere;
  }
}
</style>
