<script setup lang="ts">
import { computed, ref } from 'vue'
import { state } from '../lib/api'
import { shortDate, humanize, money } from '../lib/format'
import { vmrsCode } from '../../shared/vmrs'
import { openRef, useListNav, isOpen } from '../lib/router'
import Icon from '../components/Icon.vue'
import EntityLink from '../components/EntityLink.vue'
import PaneDetail from '../components/PaneDetail.vue'

const SOURCE: Record<string, string> = {
  dvir: 'DVIR',
  pm: 'PM',
  inspection: 'Inspection',
  road_call: 'Road call',
  tech_found: 'Tech found',
  driver_report: 'Driver',
  plan: 'Agent plan',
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
useListNav(() => rows.value.map((w) => ({ kind: 'wo', id: w.id })))
const chip = (s: string) =>
  s === 'open' || s === 'in_progress'
    ? 'info'
    : s === 'waiting_parts' || s === 'sublet'
      ? 'warn'
      : s === 'closed' || s === 'completed'
        ? 'plain'
        : 'plain'
</script>

<template>
  <div class="view">
    <PaneDetail>
      <div class="page fit">
        <div class="bar">
          <div class="seg" role="group" aria-label="Filter">
            <button v-for="f in ['open', 'agent', 'all'] as const" :key="f" type="button" :aria-pressed="filter === f" @click="filter = f">
              {{ { open: 'Open', agent: 'From plans', all: 'All' }[f] }}<span class="count">{{ counts[f] }}</span>
            </button>
          </div>
          <span class="sp" />
          <label class="sr" for="woq">Search</label>
          <input id="woq" v-model="q" class="input" type="search" placeholder="Search" />
        </div>
        <div class="panel tpanel">
          <div class="tbox">
            <table class="tbl rows2 list">
              <thead>
                <tr>
                  <th>WO</th>
                  <th>Asset</th>
                  <th class="hide-sm">Opened</th>
                  <th class="hide-sm">Source</th>
                  <th class="hide-sm">VMRS</th>
                  <th>Summary</th>
                  <th class="num hide-sm">Hrs</th>
                  <th class="hide-sm">Charge to</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="w in rows"
                  :key="w.id"
                  class="click"
                  :class="{ on: isOpen({ kind: 'wo', id: w.id }) }"
                  :data-ref="`wo:${w.id}`"
                  tabindex="0"
                  @click="openRef({ kind: 'wo', id: w.id })"
                  @keydown.enter.self="openRef({ kind: 'wo', id: w.id })"
                >
                  <td class="mcell">
                    <div class="ml1">
                      <span class="mid">{{ w.id }}</span><span class="mt">{{ w.summary }}</span>
                    </div>
                    <div class="ml2">
                      <span class="chip" :class="chip(w.status)">{{ humanize(w.status) }}</span><span class="mono">{{ w.assetId }}</span
                      ><span class="muted">{{ shortDate(w.opened) }}</span
                      ><span v-if="w.source" class="muted">{{ SOURCE[w.source] }}</span>
                    </div>
                  </td>
                  <td class="mono nowrap">{{ w.id }}</td>
                  <td class="nowrap"><EntityLink :id="w.assetId" kind="asset" class="mono" /></td>
                  <td class="hide-sm nowrap muted">{{ shortDate(w.opened) }}</td>
                  <td class="hide-sm muted nowrap">{{ w.source ? SOURCE[w.source] : '—' }}</td>
                  <td class="hide-sm muted" :title="humanize(w.system)">
                    <EntityLink :id="w.vmrs ?? vmrsCode(w.system)" kind="vmrs" class="mono" />
                  </td>
                  <td class="clip m2 grow" :title="w.complaint ?? w.summary">
                    <span class="lc2"
                      >{{ w.summary
                      }}<span v-if="w.sublet" class="dim" :title="`${w.sublet.vendor}: ${w.sublet.description}`">
                        · sublet {{ money(w.sublet.costCents) }}</span
                      ><span v-if="w.planId" class="dim hide-sm"> · <EntityLink :id="w.planId" kind="plan" class="mono" /></span
                    ></span>
                  </td>
                  <td class="num hide-sm">{{ w.laborHours ? w.laborHours.toFixed(1) : '' }}</td>
                  <td class="hide-sm muted clip">{{ w.chargeTo ?? '' }}</td>
                  <td>
                    <span class="chip" :class="chip(w.status)">{{ humanize(w.status) }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-if="!rows.length" class="tempty"><Icon name="search" :size="14" />No matches</div>
          </div>
        </div>
      </div>
    </PaneDetail>
  </div>
</template>
