<script setup lang="ts">
import { computed, ref } from 'vue'
import { state } from '../lib/api'
import { money, humanize } from '../lib/format'
import Icon from '../components/Icon.vue'
import EmptyState from '../components/EmptyState.vue'

const q = ref('')
const onlyShort = ref(false)
const rows = computed(() => {
  const s = q.value.trim().toLowerCase()
  return (state.value?.parts ?? []).filter((p) => {
    if (onlyShort.value && p.available > 0) return false
    if (!s) return true
    return `${p.partNo} ${p.description} ${p.system} ${p.vendor} ${p.fits.join(' ')}`.toLowerCase().includes(s)
  })
})
const reservedTotal = computed(() => state.value?.parts.reduce((n, p) => n + p.qtyReserved, 0) ?? 0)
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">Parts</h2>
        <p class="page-sub">
          Stock the agent searches with <span class="mono">search_parts</span>. Available is on hand minus reserved, and
          Apply checks it again, so two plans can't both take the last one.
        </p>
      </div>
      <div class="tools">
        <label class="tog"><input v-model="onlyShort" type="checkbox" /> Out of stock only</label>
        <label class="search">
          <Icon name="search" :size="14" />
          <span class="sr-only">Search parts</span>
          <input v-model="q" class="input" type="search" placeholder="Part no, description, fits" />
        </label>
      </div>
    </div>

    <div class="stats">
      <div class="stat card"><div class="eyebrow">Catalog</div><div class="sv tnum">{{ state!.parts.length }}</div></div>
      <div class="stat card"><div class="eyebrow">Out of stock</div><div class="sv tnum">{{ state!.parts.filter((p) => p.available === 0).length }}</div></div>
      <div class="stat card"><div class="eyebrow">Reserved units</div><div class="sv tnum">{{ reservedTotal }}</div></div>
      <div class="stat card"><div class="eyebrow">PO review limit</div><div class="sv tnum">{{ money(state!.org.poReviewThreshold) }}</div></div>
    </div>

    <div class="card">
      <div v-if="rows.length" class="scroll">
        <table class="table">
          <thead>
            <tr><th>Part</th><th>Description</th><th>System (VMRS)</th><th>Fits</th><th class="r">On hand</th><th class="r">Reserved</th><th class="r">Available</th><th class="r">Unit cost</th><th>Vendor</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in rows" :key="p.partNo">
              <td class="mono nowrap">{{ p.partNo }}</td>
              <td class="desc">{{ p.description }}<div class="muted small">bin {{ p.bin }}</div></td>
              <td class="nowrap">{{ humanize(p.system) }} <span v-if="p.vmrs" class="mono muted small">{{ p.vmrs }}</span></td>
              <td class="fits muted">{{ p.fits.map(humanize).join(', ') }}</td>
              <td class="r tnum">{{ p.qtyOnHand }}</td>
              <td class="r tnum"><span :class="{ acc: p.qtyReserved > 0 }">{{ p.qtyReserved }}</span></td>
              <td class="r tnum">
                <span v-if="p.available === 0" class="badge badge-bad">0</span>
                <span v-else-if="p.available <= 1" class="badge badge-warn">{{ p.available }}</span>
                <span v-else>{{ p.available }}</span>
              </td>
              <td class="r tnum">{{ money(p.unitCost) }}<div v-if="p.coreCharge" class="muted small" title="Refundable deposit until the old unit is returned">+{{ money(p.coreCharge) }} core</div></td>
              <td class="nowrap muted">{{ p.vendor }} · {{ p.leadDays }}d</td>
            </tr>
          </tbody>
        </table>
      </div>
      <EmptyState v-else icon="package" title="No parts match" body="Try a part number like BP-4410, or a system like hydraulics.">
        <button class="btn" type="button" @click="q = ''; onlyShort = false">Clear filters</button>
      </EmptyState>
    </div>
  </div>
</template>

<style scoped>
.tools { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
.tog { display: inline-flex; gap: 8px; align-items: center; font-size: 13px; color: var(--text-2); cursor: pointer; }
.tog input { accent-color: var(--accent); width: 15px; height: 15px; }
.search { position: relative; display: flex; align-items: center; }
.search svg { position: absolute; left: 10px; color: var(--muted); pointer-events: none; }
.search .input { padding-left: 30px; width: 240px; }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 16px; }
.stat { padding: 14px 16px; }
.sv { font-size: 22px; font-weight: 650; margin-top: 4px; color: var(--text); letter-spacing: -0.01em; }
.scroll { overflow-x: auto; }
.nowrap { white-space: nowrap; }
.desc { min-width: 200px; color: var(--text); }
.fits { min-width: 150px; font-size: 12.5px; }
.small { font-size: 12px; }
.acc { color: var(--accent-strong); font-weight: 600; }
@media (max-width: 720px) { .stats { grid-template-columns: repeat(2, 1fr); } .search { flex: 1; } .search .input { width: 100%; } }
</style>
