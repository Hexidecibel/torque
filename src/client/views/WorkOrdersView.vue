<script setup lang="ts">
import { computed, ref } from 'vue'
import { state, draftPrompt } from '../lib/api'
import { go } from '../lib/router'
import { date, humanize, money } from '../lib/format'
import Icon from '../components/Icon.vue'
import EmptyState from '../components/EmptyState.vue'

const SOURCE_LABEL: Record<string, string> = {
  dvir: 'DVIR defect', pm: 'Scheduled PM', inspection: 'Inspection', road_call: 'Road call',
  tech_found: 'Tech found', driver_report: 'Driver report', plan: 'Agent plan',
}

const filter = ref<'open' | 'all' | 'agent'>('open')
const q = ref('')

const rows = computed(() => {
  const s = q.value.trim().toLowerCase()
  return (state.value?.workOrders ?? []).filter((w) => {
    if (filter.value === 'open' && w.closed !== null) return false
    if (filter.value === 'agent' && !w.planId) return false
    if (!s) return true
    return `${w.id} ${w.assetId} ${w.system} ${w.summary} ${w.complaint ?? ''} ${w.chargeTo ?? ''}`.toLowerCase().includes(s)
  })
})
const counts = computed(() => {
  const all = state.value?.workOrders ?? []
  return { open: all.filter((w) => w.closed === null).length, all: all.length, agent: all.filter((w) => w.planId).length }
})

function ask() {
  draftPrompt.value = 'Bus 14 has a driver report of grinding from the front brakes at low speed. Put together a repair plan.'
  go('/')
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">Work orders</h2>
        <p class="page-sub">History the agent reads with <span class="mono">get_wo_history</span>. Work orders created by an applied plan carry its plan id.</p>
      </div>
      <div class="tools">
        <div class="seg" role="radiogroup" aria-label="Filter work orders">
          <button v-for="f in (['open', 'agent', 'all'] as const)" :key="f" type="button" role="radio" :aria-checked="filter === f" :class="{ on: filter === f }" @click="filter = f">
            {{ f === 'open' ? 'Open' : f === 'agent' ? 'From plans' : 'All' }} <span class="tnum muted">{{ counts[f] }}</span>
          </button>
        </div>
        <label class="search">
          <Icon name="search" :size="14" />
          <span class="sr-only">Search work orders</span>
          <input v-model="q" class="input" type="search" placeholder="Search unit, system, text" />
        </label>
      </div>
    </div>

    <div class="card">
      <div v-if="rows.length" class="scroll">
        <table class="table">
          <thead>
            <tr><th>Work order</th><th>Unit</th><th>System (VMRS)</th><th>Complaint / summary</th><th>Charge to</th><th>Opened</th><th class="r">Labor</th><th>Status</th></tr>
          </thead>
          <tbody>
            <tr v-for="w in rows" :key="w.id" :class="{ fresh: !!w.planId }">
              <td class="mono nowrap">{{ w.id }}</td>
              <td class="mono nowrap">{{ w.assetId }}</td>
              <td class="nowrap">{{ humanize(w.system) }} <span v-if="w.vmrs" class="mono muted vm">{{ w.vmrs }}</span></td>
              <td class="sum">
                <div v-if="w.complaint && w.source !== 'plan'" class="complaint">
                  <span v-if="w.source" class="badge src">{{ SOURCE_LABEL[w.source] ?? humanize(w.source) }}</span>
                  <span class="q">&ldquo;{{ w.complaint }}&rdquo;</span>
                </div>
                <div :class="{ muted: w.complaint && w.source !== 'plan' && w.closed !== null }">{{ w.correction && w.closed !== null ? w.correction : w.summary }}</div>
                <div v-if="w.sublet" class="via muted">
                  <span class="badge">Sublet</span> {{ w.sublet.vendor }} · <span class="tnum">{{ money(w.sublet.cost) }}</span>
                </div>
                <div v-if="w.downtimeDays" class="via muted">Down {{ w.downtimeDays }} day{{ w.downtimeDays === 1 ? '' : 's' }}</div>
                <div v-if="w.planId" class="via muted">
                  <span class="badge badge-accent"><Icon name="sparkle" :size="11" /> Agent plan</span>
                  <span class="mono">{{ w.planId }}</span> · by {{ w.createdBy }}
                  <span v-if="w.priority === 'safety'" class="badge badge-bad">Safety</span>
                </div>
              </td>
              <td class="dept muted">{{ w.chargeTo ?? '' }}</td>
              <td class="nowrap tnum">{{ date(w.opened) }}</td>
              <td class="r tnum">{{ w.laborHours }} h</td>
              <td>
                <span v-if="w.status === 'waiting_parts'" class="badge badge-warn"><span class="dot" /> Waiting parts</span>
                <span v-else-if="w.closed === null" class="badge badge-warn"><span class="dot" /> Open</span>
                <span v-else class="badge">Closed</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <EmptyState
        v-else-if="filter === 'agent' && !q"
        icon="clipboard" title="No work orders from plans yet"
        body="Run the agent and click Apply. The work order it creates shows up here, linked to its plan."
      >
        <button class="btn btn-primary" type="button" @click="ask"><Icon name="play" :size="14" /> Try the Bus 14 brakes example</button>
      </EmptyState>
      <EmptyState v-else icon="search" title="Nothing matches" body="Try a unit number like BUS-14 or a system like brakes.">
        <button class="btn" type="button" @click="q = ''; filter = 'all'">Clear filters</button>
      </EmptyState>
    </div>
  </div>
</template>

<style scoped>
.tools { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.seg { display: inline-flex; padding: 3px; border: 1px solid var(--border); border-radius: 9px; background: var(--surface); }
.seg button {
  height: 28px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: var(--text-2);
  font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; display: inline-flex; gap: 6px; align-items: center;
  transition: background var(--t-fast), color var(--t-fast);
}
.seg button:hover { color: var(--text); background: var(--surface-2); }
.seg button.on { background: var(--surface-3); color: var(--text); box-shadow: inset 0 0 0 1px var(--border-strong); }
.search { position: relative; display: flex; align-items: center; }
.search svg { position: absolute; left: 10px; color: var(--muted); pointer-events: none; }
.search .input { padding-left: 30px; width: 240px; }
.scroll { overflow-x: auto; }
.nowrap { white-space: nowrap; }
.vm { font-size: 11.5px; margin-left: 4px; }
.complaint { display: flex; gap: 8px; align-items: baseline; margin-bottom: 4px; }
.complaint .q { font-style: italic; color: var(--text); }
.src { flex: none; }
.dept { font-size: 12.5px; min-width: 120px; }
.sum { min-width: 280px; color: var(--text); }
.via { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 6px; font-size: 12px; }
tr.fresh td:first-child { box-shadow: inset 2px 0 0 var(--accent); }
@media (max-width: 560px) { .search .input { width: 100%; } .search { flex: 1; } }
</style>
