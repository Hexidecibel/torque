<script setup lang="ts">
import { computed, ref } from 'vue'
import { state } from '../lib/api'
import { openRef, stack, useListNav, isOpen, paneRef, refKey, subCrumb } from '../lib/router'
import { fleetStatus, STATUS_LABEL, STATUS_CHIP, type FleetStatus } from '../lib/fleet'
import FleetMap from '../components/FleetMap.vue'
import SplitPane from '../components/SplitPane.vue'
import PaneDetail from '../components/PaneDetail.vue'

const assets = computed(() => state.value?.assets ?? [])
const failed = ref(false)
const ORDER: FleetStatus[] = ['ok', 'pm', 'insp', 'oos']
const RANK: Record<FleetStatus, number> = { oos: 0, insp: 1, pm: 2, ok: 3 }
const counts = computed(() => {
  const c: Record<FleetStatus, number> = { ok: 0, pm: 0, insp: 0, oos: 0 }
  for (const a of assets.value) c[fleetStatus(a)]++
  return c
})
const filter = ref<FleetStatus | null>(null)
const list = computed(() =>
  assets.value
    .filter((a) => !filter.value || fleetStatus(a) === filter.value)
    .slice()
    .sort((a, b) => RANK[fleetStatus(a)] - RANK[fleetStatus(b)] || a.id.localeCompare(b.id)),
)
useListNav(() => list.value.map((a) => ({ kind: 'asset', id: a.id })))
// The asset open in the drawer / lower pane is the one highlighted on the map.
const selId = computed(() => (stack.value[0]?.kind === 'asset' ? stack.value[0].id : null))
function select(id: string | null) {
  subCrumb.value = null
  if (id) openRef({ kind: 'asset', id })
}
</script>

<template>
  <div class="view mapview">
    <SplitPane :ratio="0.48" :reveal="paneRef && refKey(paneRef)" :label="['Map', 'Assets']">
      <template #top>
        <div class="mapcol">
          <div class="legend" role="group" aria-label="Filter by status">
            <button
              v-for="s in ORDER" :key="s" type="button" class="lg" :aria-pressed="filter === s" :title="`Show only ${STATUS_LABEL[s]}`"
              @click="filter = filter === s ? null : s"
            ><span class="fdot" :class="s" />{{ STATUS_LABEL[s] }} <span class="count">{{ counts[s] }}</span></button>
          </div>
          <div v-if="!failed" class="mapbox" data-tour="map">
            <FleetMap :assets="assets" :selected="selId" @select="select" @failed="failed = true" />
          </div>
          <div v-else class="mapbox off dim">Map unavailable · use the list</div>
        </div>
      </template>
      <template #bottom>
        <PaneDetail>
          <div class="panel alist">
            <div class="panel-h">Assets <span class="count">{{ list.length }}</span></div>
            <div class="tbl-wrap">
              <table class="tbl">
                <tbody>
                  <tr
                    v-for="a in list" :key="a.id" class="click" :class="{ on: isOpen({ kind: 'asset', id: a.id }) }" :data-ref="`asset:${a.id}`" tabindex="0"
                    @click="select(a.id)" @keydown.enter.self="select(a.id)"
                  >
                    <td class="mono nowrap"><span class="fdot" :class="fleetStatus(a)" /> {{ a.id }}</td>
                    <td class="muted clip">{{ a.location?.label ?? '—' }}</td>
                    <td class="num"><span class="chip" :class="STATUS_CHIP[fleetStatus(a)]">{{ STATUS_LABEL[fleetStatus(a)] }}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </PaneDetail>
      </template>
    </SplitPane>
  </div>
</template>

<style scoped>
.mapview { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 10px; padding: 10px 12px; height: calc(100vh - var(--top)); }
.mapcol { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.legend { display: flex; gap: 4px; flex-wrap: wrap; font-size: 12px; }
.lg {
  display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px; border: 1px solid transparent; border-radius: var(--r);
  background: none; color: var(--text-2); cursor: pointer; font-size: 12px;
}
.lg:hover { background: var(--hover); color: var(--text); }
.lg[aria-pressed='true'] { border-color: var(--line-2); background: var(--surface-2); color: var(--text); }
.mapbox { flex: 1; border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; min-height: 300px; }
.mapbox.off { display: grid; place-items: center; }
.alist { overflow: auto; min-height: 0; }
.alist .fdot { vertical-align: 1px; margin-right: 2px; }
@media (max-width: 760px) {
  .mapview { display: block; height: 100%; padding: 0; }
  .mapcol { height: 100%; gap: 0; }
  .legend { padding: 4px 6px; gap: 2px; border-bottom: 1px solid var(--line); flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .lg { height: 26px; padding: 0 6px; font-size: 11.5px; white-space: nowrap; }
  .mapbox { min-height: 0; border: 0; border-radius: 0; }
  .alist { border: 0; border-radius: 0; overflow: visible; }
}
</style>
