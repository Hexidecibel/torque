<script setup lang="ts">
import { computed, ref } from 'vue'
import { state } from '../lib/api'
import { shortDate, humanize, money } from '../lib/format'
import { vmrsCode } from '../../shared/vmrs'
import Icon from '../components/Icon.vue'

const SOURCE: Record<string, string> = {
  dvir: 'DVIR', pm: 'PM', inspection: 'Inspection', road_call: 'Road call', tech_found: 'Tech found', driver_report: 'Driver', plan: 'Agent plan',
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
const chip = (s: string) => (s === 'open' || s === 'in_progress' ? 'info' : s === 'waiting_parts' || s === 'sublet' ? 'warn' : s === 'closed' || s === 'completed' ? 'plain' : 'plain')
</script>

<template>
  <div class="page">
    <div class="bar">
      <div class="seg" role="group" aria-label="Filter">
        <button v-for="f in (['open', 'agent', 'all'] as const)" :key="f" type="button" :aria-pressed="filter === f" @click="filter = f">
          {{ { open: 'Open', agent: 'From plans', all: 'All' }[f] }}<span class="count">{{ counts[f] }}</span>
        </button>
      </div>
      <span class="sp" />
      <label class="sr" for="woq">Search</label>
      <input id="woq" v-model="q" class="input" type="search" placeholder="Search" />
    </div>
    <div class="panel">
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>WO</th><th>Asset</th><th>Opened</th><th class="hide-sm">Source</th><th class="hide-sm">VMRS</th><th>Summary</th><th class="num hide-sm">Hrs</th><th class="hide-sm">Charge to</th><th>Status</th></tr></thead>
          <tbody>
            <tr v-for="w in rows" :key="w.id">
              <td class="mono nowrap">{{ w.id }}</td>
              <td class="mono nowrap">{{ w.assetId }}</td>
              <td class="nowrap muted">{{ shortDate(w.opened) }}</td>
              <td class="hide-sm muted nowrap">{{ w.source ? SOURCE[w.source] : '—' }}</td>
              <td class="hide-sm mono muted" :title="humanize(w.system)">{{ w.vmrs ?? vmrsCode(w.system) }}</td>
              <td class="clip" :title="w.complaint ?? w.summary">
                {{ w.summary }}
                <span v-if="w.sublet" class="dim" :title="`${w.sublet.vendor}: ${w.sublet.description}`"> · sublet {{ money(w.sublet.cost) }}</span>
                <span v-if="w.planId" class="dim mono" title="Created by an applied plan"> · {{ w.planId }}</span>
              </td>
              <td class="num hide-sm">{{ w.laborHours ? w.laborHours.toFixed(1) : '' }}</td>
              <td class="hide-sm muted clip">{{ w.chargeTo ?? '' }}</td>
              <td><span class="chip" :class="chip(w.status)">{{ humanize(w.status) }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="!rows.length" class="empty"><Icon name="search" :size="14" />No matches</div>
    </div>
  </div>
</template>
