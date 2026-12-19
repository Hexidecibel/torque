<script setup lang="ts">
import { computed, ref } from 'vue'
import { state } from '../lib/api'
import { money, humanize } from '../lib/format'
import { openRef, useListNav, isOpen } from '../lib/router'
import Icon from '../components/Icon.vue'
import EntityLink from '../components/EntityLink.vue'
import PaneDetail from '../components/PaneDetail.vue'

const q = ref('')
const onlyShort = ref(false)
const parts = computed(() => state.value?.parts ?? [])
const rows = computed(() => {
  const s = q.value.trim().toLowerCase()
  return parts.value.filter((p) => {
    if (onlyShort.value && p.available > 0) return false
    if (!s) return true
    return `${p.partNo} ${p.description} ${p.system} ${p.vendor} ${p.fits.join(' ')}`.toLowerCase().includes(s)
  })
})
useListNav(() => rows.value.map((p) => ({ kind: 'part', id: p.partNo })))
const stats = computed(() => ({
  skus: parts.value.length,
  out: parts.value.filter((p) => p.available === 0).length,
  reserved: parts.value.reduce((n, p) => n + p.qtyReserved, 0),
  value: parts.value.reduce((n, p) => n + p.qtyOnHand * p.unitCostCents, 0),
}))
</script>

<template>
  <div class="view">
    <PaneDetail>
      <div class="page fit">
        <div class="stats">
          <div>
            <b>{{ stats.skus }}</b><span>SKUs</span>
          </div>
          <div>
            <b :class="{ 'bad-t': stats.out }">{{ stats.out }}</b><span>Out of stock</span>
          </div>
          <div>
            <b>{{ stats.reserved }}</b><span>Reserved</span>
          </div>
          <div>
            <b>{{ money(stats.value) }}</b><span>On hand</span>
          </div>
        </div>
        <div class="bar">
          <div class="seg" role="group" aria-label="Filter">
            <button type="button" :aria-pressed="!onlyShort" @click="onlyShort = false">All</button>
            <button type="button" :aria-pressed="onlyShort" @click="onlyShort = true">Out of stock</button>
          </div>
          <span class="sp" />
          <label class="sr" for="pq">Search</label>
          <input id="pq" v-model="q" class="input" type="search" placeholder="Part #, description, fits" />
        </div>
        <div class="panel tpanel">
          <div class="tbox">
            <table class="tbl rows2 list">
              <thead>
                <tr>
                  <th>Part #</th>
                  <th>Description</th>
                  <th class="hide-sm">VMRS</th>
                  <th class="hide-sm">Bin</th>
                  <th class="hide-sm">Fits</th>
                  <th class="num hide-sm">On hand</th>
                  <th class="num hide-sm">Rsv</th>
                  <th class="num">Avail</th>
                  <th class="num">Unit</th>
                  <th class="hide-sm">Vendor</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="p in rows"
                  :key="p.partNo"
                  class="click"
                  :class="{ on: isOpen({ kind: 'part', id: p.partNo }) }"
                  :data-ref="`part:${p.partNo}`"
                  tabindex="0"
                  @click="openRef({ kind: 'part', id: p.partNo })"
                  @keydown.enter.self="openRef({ kind: 'part', id: p.partNo })"
                >
                  <td class="mcell">
                    <div class="ml1">
                      <span class="mid">{{ p.partNo }}</span><span class="mt">{{ p.description }}</span
                      ><span class="mr">{{ money(p.unitCostCents) }}</span>
                    </div>
                    <div class="ml2">
                      <span :class="p.available === 0 ? 'chip bad' : p.available <= 2 ? 'chip warn' : 'chip ok'"
                        >{{ p.available }} avail</span
                      ><span class="mono muted">Bin {{ p.bin }}</span
                      ><span class="muted">{{ p.vendor }} · {{ p.leadDays }}d</span>
                    </div>
                  </td>
                  <td class="mono nowrap">{{ p.partNo }}</td>
                  <td class="clip m2 grow" :title="p.description">
                    <span class="lc2">{{ p.description }}</span>
                  </td>
                  <td class="hide-sm muted" :title="humanize(p.system)">
                    <EntityLink v-if="p.vmrs" :id="p.vmrs" kind="vmrs" class="mono" />
                  </td>
                  <td class="hide-sm mono muted nowrap">{{ p.bin }}</td>
                  <td class="hide-sm muted clip">{{ p.fits.map(humanize).join(', ') }}</td>
                  <td class="num hide-sm">{{ p.qtyOnHand }}</td>
                  <td class="num hide-sm muted">{{ p.qtyReserved || '' }}</td>
                  <td class="num" :class="{ 'bad-t': p.available === 0, 'warn-t': p.available > 0 && p.available <= 2 }">
                    {{ p.available }}
                  </td>
                  <td class="num">
                    {{ money(p.unitCostCents)
                    }}<span v-if="p.coreChargeCents" class="dim" :title="`Core charge ${money(p.coreChargeCents)}`"> +c</span>
                  </td>
                  <td class="hide-sm muted nowrap" :title="`${p.leadDays}d lead`">{{ p.vendor }} · {{ p.leadDays }}d</td>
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

<style scoped>
@media (max-width: 760px) {
  .stats {
    flex-wrap: nowrap;
  }
  .stats > div {
    padding: 5px 10px;
    flex: 1 1 0;
    border-bottom: 0;
  }
  .stats b {
    font-size: 14px;
  }
}
</style>
