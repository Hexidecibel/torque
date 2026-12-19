<script setup lang="ts">
import { computed, ref } from 'vue'
import { state, draftPrompt } from '../../lib/api'
import { go, openRef, isMobile } from '../../lib/router'
import { findAsset, findPart } from '../../lib/entities'
import { fleetStatus, STATUS_CHIP, STATUS_LABEL } from '../../lib/fleet'
import { humanize, meterReadings, meterValue, shortDate } from '../../lib/format'
import { vmrsCode } from '../../../shared/vmrs'
import EntityLink from '../EntityLink.vue'
import FleetMap from '../FleetMap.vue'

const props = defineProps<{ id: string }>()
const a = computed(() => findAsset(props.id)!)
const TABS = ['Overview', 'Work orders', 'PM', 'Inspections', 'Parts used'] as const
const tab = ref<(typeof TABS)[number]>('Overview')
const wos = computed(() => (state.value?.workOrders ?? []).filter((w) => w.assetId === a.value.id))
const open = computed(() => wos.value.filter((w) => w.closed === null))
const yard = computed(() => state.value?.yards.find((y) => y.id === a.value.location?.yard)?.name ?? a.value.location?.label ?? '—')
const partsUsed = computed(() => {
  const m = new Map<string, { qty: number; wos: string[] }>()
  for (const w of wos.value)
    for (const p of w.parts) {
      const e = m.get(p.partNo) ?? { qty: 0, wos: [] }
      e.qty += p.qty
      e.wos.push(w.id)
      m.set(p.partNo, e)
    }
  return [...m].map(([partNo, e]) => ({ partNo, ...e, part: findPart(partNo) }))
})
const mapOk = ref(true)
const st = (s: string) => (s === 'overdue' ? 'bad-t' : s === 'due_soon' ? 'warn-t' : 'dim')
const due = (d: number) => (d < 0 ? `${-d}d over` : `${d}d`)
function request() {
  draftPrompt.value = `${a.value.unit}: `
  go('/')
}
</script>

<template>
  <div class="det" :class="{ fitd: tab !== 'Overview' }">
    <div class="dhead">
      <div class="dtitle">
        <span class="mono">{{ a.id }}</span><span class="chip" :class="STATUS_CHIP[fleetStatus(a)]">{{
          STATUS_LABEL[fleetStatus(a)]
        }}</span>
      </div>
      <div class="muted">
        {{ a.year }} {{ a.make }} {{ a.model }}<template v-if="a.body"> · {{ a.body }}</template>
      </div>
      <dl class="kv">
        <dt>Yard</dt>
        <dd>{{ yard }}</dd>
        <template v-for="m in meterReadings(a)" :key="m.kind"
          ><dt>{{ m.label }}</dt>
          <dd class="mono">{{ m.text }}</dd></template
        >
        <dt>Dept</dt>
        <dd>{{ a.department }}</dd>
        <template v-if="a.oos"
          ><dt>Down</dt>
          <dd class="bad-t">{{ a.oos.daysDown }}d · {{ a.oos.reason }}</dd></template
        >
      </dl>
      <div v-if="!isMobile" class="dact"><button class="btn sm primary" type="button" @click="request">New request</button></div>
    </div>
    <div class="dtabs" role="tablist">
      <button v-for="t in TABS" :key="t" type="button" role="tab" :aria-selected="tab === t" @click="tab = t">
        {{ t }}<span v-if="t === 'Work orders'" class="count">{{ wos.length }}</span>
      </button>
    </div>

    <div v-if="tab === 'Overview'" class="dsec">
      <div v-if="mapOk && a.location" class="dmap"><FleetMap :assets="[a]" :selected="a.id" mini @failed="mapOk = false" /></div>
      <div class="label">
        Open work orders <span class="count">{{ open.length }}</span>
      </div>
      <div v-for="w in open" :key="w.id" class="li">
        <EntityLink :id="w.id" kind="wo" class="mono nowrap" /><span class="muted clip1">{{ w.summary }}</span>
      </div>
      <div v-if="!open.length" class="dim">None</div>
      <div class="label">Warranty</div>
      <div :class="a.warranty.active ? 'ok-t' : 'dim'">
        {{ a.warranty.plan ?? 'None' }}<span class="dim"> · {{ a.warranty.reason }}</span>
      </div>
    </div>

    <div v-else-if="tab === 'Work orders'" class="tbox">
      <table class="tbl list">
        <thead>
          <tr>
            <th>WO</th>
            <th>Opened</th>
            <th>VMRS</th>
            <th>Summary</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="w in wos"
            :key="w.id"
            :class="{ click: isMobile }"
            :tabindex="isMobile ? 0 : undefined"
            @click="isMobile && openRef({ kind: 'wo', id: w.id }, 'push')"
          >
            <td class="mcell">
              <div class="ml1">
                <span class="mid">{{ w.id }}</span><span class="mt">{{ w.summary }}</span>
              </div>
              <div class="ml2">
                <span>{{ humanize(w.status) }}</span><span class="muted">{{ shortDate(w.opened) }}</span
                ><span class="mono muted">{{ w.vmrs ?? vmrsCode(w.system) }}</span>
              </div>
            </td>
            <td class="nowrap"><EntityLink :id="w.id" kind="wo" class="mono" /></td>
            <td class="muted nowrap">{{ shortDate(w.opened) }}</td>
            <td><EntityLink :id="w.vmrs ?? vmrsCode(w.system)" kind="vmrs" class="mono" /></td>
            <td class="clip">{{ w.summary }}</td>
            <td class="nowrap muted">{{ humanize(w.status) }}</td>
          </tr>
        </tbody>
      </table>
      <div v-if="!wos.length" class="tempty">No work orders for this unit</div>
    </div>

    <div v-else-if="tab === 'PM'" class="tbox">
      <table class="tbl">
        <thead>
          <tr>
            <th>Code</th>
            <th>Service</th>
            <th>Due</th>
            <th class="num">In</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in a.pm" :key="p.code">
            <td class="mono">{{ p.code }}</td>
            <td>{{ p.label }}</td>
            <td class="muted nowrap">{{ shortDate(p.dueDate) }}</td>
            <td class="num mono" :class="st(p.state)">
              {{ due(p.daysUntilDue) }}<template v-if="p.milesUntilDue != null"> · {{ meterValue('odometer', p.milesUntilDue) }}</template
              ><template v-if="p.hoursUntilDue != null"> · {{ meterValue('engineHours', p.hoursUntilDue) }}</template>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!a.pm.length" class="tempty">No PM schedule</div>
    </div>

    <div v-else-if="tab === 'Inspections'" class="tbox">
      <table class="tbl">
        <thead>
          <tr>
            <th>Inspection</th>
            <th>Last</th>
            <th>Due</th>
            <th class="num">In</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="i in a.inspections" :key="i.kind">
            <td>{{ i.label }}</td>
            <td class="muted nowrap">{{ shortDate(i.lastDate) }}</td>
            <td class="muted nowrap">{{ shortDate(i.dueDate) }}</td>
            <td class="num mono" :class="st(i.state)">{{ due(i.daysUntilDue) }}</td>
          </tr>
        </tbody>
      </table>
      <div v-if="!a.inspections.length" class="tempty">No inspections on file</div>
    </div>

    <div v-else class="tbox">
      <table class="tbl list">
        <thead>
          <tr>
            <th>Part #</th>
            <th>Description</th>
            <th class="num">Qty</th>
            <th>On</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="p in partsUsed"
            :key="p.partNo"
            :class="{ click: isMobile }"
            :tabindex="isMobile ? 0 : undefined"
            @click="isMobile && openRef({ kind: 'part', id: p.partNo }, 'push')"
          >
            <td class="mcell">
              <div class="ml1">
                <span class="mid">{{ p.partNo }}</span><span class="mt">{{ p.part?.description ?? '' }}</span
                ><span class="mr">× {{ p.qty }}</span>
              </div>
              <div class="ml2">
                <span class="mono muted">{{ p.wos.join(', ') }}</span>
              </div>
            </td>
            <td class="nowrap"><EntityLink :id="p.partNo" kind="part" class="mono" /></td>
            <td class="clip">{{ p.part?.description ?? '' }}</td>
            <td class="num">{{ p.qty }}</td>
            <td class="nowrap">
              <template v-for="(w, i) in p.wos" :key="w"
                ><template v-if="i">, </template><EntityLink :id="w" kind="wo" class="mono"
              /></template>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!partsUsed.length" class="tempty">No parts used yet</div>
    </div>
    <div v-if="isMobile" class="dact abar">
      <button class="btn primary" type="button" @click="request">New request for {{ a.id }}</button>
    </div>
  </div>
</template>
