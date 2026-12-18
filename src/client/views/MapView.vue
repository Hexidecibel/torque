<script setup lang="ts">
import { computed, ref } from 'vue'
import { state, draftPrompt } from '../lib/api'
import { go, subCrumb } from '../lib/router'
import { fleetStatus, meter, dueItems, STATUS_LABEL, STATUS_CHIP, type FleetStatus } from '../lib/fleet'
import FleetMap from '../components/FleetMap.vue'
import Icon from '../components/Icon.vue'

const assets = computed(() => state.value?.assets ?? [])
const selId = ref<string | null>(null)
const failed = ref(false)
const sel = computed(() => assets.value.find((a) => a.id === selId.value) ?? null)
const wos = computed(() => (state.value?.workOrders ?? []).filter((w) => w.assetId === selId.value && w.closed === null))
const counts = computed(() => {
  const c: Record<FleetStatus, number> = { ok: 0, pm: 0, insp: 0, oos: 0 }
  for (const a of assets.value) c[fleetStatus(a)]++
  return c
})
const ORDER: FleetStatus[] = ['ok', 'pm', 'insp', 'oos']

function select(id: string | null) {
  selId.value = id
  subCrumb.value = id
}
function request() {
  if (!sel.value) return
  draftPrompt.value = `${sel.value.unit}: `
  subCrumb.value = null
  go('/')
}
</script>

<template>
  <div class="mapview" :class="{ open: !!sel }">
    <div class="legend" aria-label="Legend">
      <span v-for="s in ORDER" :key="s" class="lg"><span class="fdot" :class="s" />{{ STATUS_LABEL[s] }} <span class="count">{{ counts[s] }}</span></span>
    </div>

    <div v-if="!failed" class="mapbox" data-tour="map">
      <FleetMap :assets="assets" :selected="selId" @select="select" @failed="failed = true" />
    </div>
    <div v-else class="panel fallback">
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>Asset</th><th class="hide-sm">Unit</th><th>Location</th><th>Status</th></tr></thead>
          <tbody>
            <tr v-for="a in assets" :key="a.id" class="click" tabindex="0" @click="select(a.id)" @keydown.enter="select(a.id)">
              <td class="mono">{{ a.id }}</td>
              <td class="hide-sm muted">{{ a.year }} {{ a.make }} {{ a.model }}</td>
              <td class="muted">{{ a.location?.label ?? '—' }}</td>
              <td><span class="chip" :class="STATUS_CHIP[fleetStatus(a)]">{{ STATUS_LABEL[fleetStatus(a)] }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <aside v-if="sel" class="side panel" aria-label="Asset">
      <div class="panel-h">
        <span class="mono">{{ sel.id }}</span>
        <span class="chip" :class="STATUS_CHIP[fleetStatus(sel)]">{{ STATUS_LABEL[fleetStatus(sel)] }}</span>
        <span class="sp" />
        <button class="btn ghost icon" type="button" aria-label="Close" title="Close" @click="select(null)"><Icon name="x" :size="14" /></button>
      </div>
      <dl class="kv">
        <dt>Unit</dt><dd>{{ sel.year }} {{ sel.make }} {{ sel.model }}</dd>
        <dt>Dept</dt><dd>{{ sel.department }}</dd>
        <dt>Location</dt><dd>{{ sel.location?.label ?? '—' }}</dd>
        <dt>Meter</dt><dd class="mono">{{ meter(sel) }}</dd>
        <template v-if="sel.oos"><dt>Down</dt><dd class="bad-t">{{ sel.oos.daysDown }}d · {{ sel.oos.reason }}</dd></template>
      </dl>
      <div class="sec">
        <div class="label">Open WOs <span class="count">{{ wos.length }}</span></div>
        <div v-for="w in wos" :key="w.id" class="li"><span class="mono nowrap">{{ w.id }}</span><span class="muted clip1">{{ w.summary }}</span></div>
      </div>
      <div class="sec">
        <div class="label">Due</div>
        <div v-for="d in dueItems(sel)" :key="d.label" class="li">
          <span class="clip1">{{ d.label }}</span>
          <span class="mono nowrap" :class="d.overdue ? 'bad-t' : 'warn-t'">{{ d.overdue ? `${-d.days}d over` : `${d.days}d` }}</span>
        </div>
        <div v-if="!dueItems(sel).length" class="dim">—</div>
      </div>
      <div class="foot"><button class="btn primary" type="button" @click="request"><Icon name="plus" :size="14" />New request</button></div>
    </aside>
  </div>
</template>

<style scoped>
.mapview { position: relative; display: grid; grid-template-columns: 1fr; grid-template-rows: auto 1fr; gap: 8px; padding: 10px 12px; height: calc(100vh - var(--top)); }
.mapview.open { grid-template-columns: 1fr 300px; }
.legend { grid-column: 1 / -1; display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--text-2); }
.lg { display: inline-flex; align-items: center; gap: 6px; }
.mapbox { border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; min-height: 300px; }
.fallback { overflow: auto; }
.side { overflow: auto; display: flex; flex-direction: column; }
.kv { display: grid; grid-template-columns: 70px 1fr; gap: 4px 8px; margin: 0; padding: 10px 12px; border-bottom: 1px solid var(--line); }
.kv dt { color: var(--text-3); font-size: 12px; }
.kv dd { margin: 0; min-width: 0; }
.sec { padding: 8px 12px; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 4px; }
.li { display: flex; gap: 8px; justify-content: space-between; font-size: 12px; }
.clip1 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.foot { padding: 10px 12px; margin-top: auto; }
@media (max-width: 760px) {
  .mapview, .mapview.open { grid-template-columns: 1fr; height: calc(100vh - var(--top) - 56px); padding: 8px; }
  .legend { gap: 10px; font-size: 11px; }
  .side {
    position: fixed; left: 0; right: 0; bottom: 56px; z-index: 30; max-height: 62vh;
    border-radius: var(--r-lg) var(--r-lg) 0 0; box-shadow: 0 -8px 24px rgba(0, 0, 0, .5);
  }
}
</style>
