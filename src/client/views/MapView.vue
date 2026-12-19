<script setup lang="ts">
import { computed, ref } from 'vue'
import { state } from '../lib/api'
import { openRef, stack, useListNav, isOpen, subCrumb } from '../lib/router'
import { fleetStatus, STATUS_LABEL, STATUS_CHIP, type FleetStatus } from '../lib/fleet'
import FleetMap from '../components/FleetMap.vue'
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
// Phone: the chip row scrolls sideways; the fade on the right says there is more.
const legendEnd = ref(false)
function onLegend(e: Event) {
  const el = e.target as HTMLElement
  legendEnd.value = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2
}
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
    <div class="mapcol">
      <div class="legend" :class="{ end: legendEnd }" role="group" aria-label="Filter by status" @scroll.passive="onLegend">
        <button type="button" class="lg" :aria-pressed="filter === null" title="Show all" @click="filter = null">
          All <span class="count">{{ assets.length }}</span>
        </button>
        <button
          v-for="s in ORDER"
          :key="s"
          type="button"
          class="lg"
          :aria-pressed="filter === s"
          :title="`Show only ${STATUS_LABEL[s]}`"
          @click="filter = filter === s ? null : s"
        >
          <span class="fdot" :class="s" />{{ STATUS_LABEL[s] }} <span class="count">{{ counts[s] }}</span>
        </button>
      </div>
      <div v-if="!failed" class="mapbox" data-tour="map">
        <FleetMap :assets="assets" :selected="selId" :only="filter" @select="select" @failed="failed = true" />
      </div>
      <div v-else class="mapbox off dim">Map unavailable · use the list</div>
    </div>
    <div class="fit mlist">
      <PaneDetail>
        <div class="panel tpanel alist">
          <div class="panel-h">
            Assets <span class="count">{{ list.length }}</span>
          </div>
          <div class="tbox">
            <table class="tbl list">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Location</th>
                  <th class="num">Status</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="a in list"
                  :key="a.id"
                  class="click"
                  :class="{ on: isOpen({ kind: 'asset', id: a.id }) }"
                  :data-ref="`asset:${a.id}`"
                  tabindex="0"
                  @click="select(a.id)"
                  @keydown.enter.self="select(a.id)"
                >
                  <td class="mcell">
                    <div class="ml1">
                      <span class="mid"><span class="fdot" :class="fleetStatus(a)" /> {{ a.id }}</span
                      ><span class="mt muted">{{ a.location?.label ?? '—' }}</span
                      ><span class="mr"
                        ><span class="chip" :class="STATUS_CHIP[fleetStatus(a)]">{{ STATUS_LABEL[fleetStatus(a)] }}</span></span
                      >
                    </div>
                  </td>
                  <td class="mono nowrap"><span class="fdot" :class="fleetStatus(a)" /> {{ a.id }}</td>
                  <td class="muted clip grow">{{ a.location?.label ?? '—' }}</td>
                  <td class="num">
                    <span class="chip" :class="STATUS_CHIP[fleetStatus(a)]">{{ STATUS_LABEL[fleetStatus(a)] }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-if="!list.length" class="tempty">No assets</div>
          </div>
        </div>
      </PaneDetail>
    </div>
  </div>
</template>

<style scoped>
.mapview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  grid-template-rows: minmax(0, 1fr);
  gap: 10px;
  padding: 10px 12px 12px;
}
.mapcol {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}
.legend {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  font-size: 12px;
  flex: none;
}
.lg {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--r);
  background: none;
  color: var(--text-2);
  cursor: pointer;
  font-size: 12px;
}
.lg:hover {
  background: var(--hover);
  color: var(--text);
}
.lg[aria-pressed='true'] {
  border-color: var(--accent);
  background: rgba(63, 182, 168, 0.12);
  color: var(--text);
}
.mapbox {
  flex: 1;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  overflow: hidden;
  min-height: 0;
}
.mapbox.off {
  display: grid;
  place-items: center;
}
.mlist > :deep(.dframe) {
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  overflow: hidden;
}
.alist .fdot {
  vertical-align: 1px;
  margin-right: 2px;
}
/* phone: map on top at a fixed 40%, the list (or the open asset) below */
@media (max-width: 760px) {
  .mapview {
    display: flex;
    flex-direction: column;
    padding: 0;
    gap: 0;
  }
  .mapcol {
    flex: 0 0 40%;
    gap: 0;
    border-bottom: 1px solid var(--line);
  }
  .legend {
    padding: 4px 12px;
    gap: 8px;
    border-bottom: 1px solid var(--line);
    flex-wrap: nowrap;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
  }
  .legend.end {
    mask-image: none;
  }
  .legend::-webkit-scrollbar {
    display: none;
  }
  .lg {
    height: 44px;
    padding: 0 10px;
    font-size: 14px;
    white-space: nowrap;
    flex: none;
  }
  .lg:active {
    background: var(--surface-2);
  }
  .mapbox {
    border: 0;
    border-radius: 0;
  }
  .alist {
    border: 0;
    border-radius: 0;
  }
  .alist .panel-h {
    display: none;
  }
  .mlist > :deep(.dframe) {
    border: 0;
    border-radius: 0;
  }
}
</style>
