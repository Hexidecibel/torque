<script setup lang="ts">
import { computed } from 'vue'
import { state } from '../../lib/api'
import { findPart } from '../../lib/entities'
import { openRef, isMobile } from '../../lib/router'
import { humanize, money, shortDate } from '../../lib/format'
import EntityLink from '../EntityLink.vue'

const props = defineProps<{ id: string }>()
const p = computed(() => findPart(props.id)!)
const pos = computed(() => (state.value?.purchaseOrders ?? []).filter((x) => x.partNo === p.value.partNo))
const openPos = computed(() => pos.value.filter((x) => x.status !== 'rejected'))
const onOrder = computed(() => pos.value.filter((x) => x.status === 'submitted' || x.status === 'approved').reduce((n, x) => n + x.qty, 0))
const used = computed(() => (state.value?.workOrders ?? []).filter((w) => w.parts.some((x) => x.partNo === p.value.partNo)))
const qtyOn = (w: { parts: { partNo: string; qty: number }[] }) =>
  w.parts.filter((x) => x.partNo === p.value.partNo).reduce((n, x) => n + x.qty, 0)
const PO_CHIP: Record<string, [string, string]> = {
  pending_review: ['warn', 'Review'],
  submitted: ['info', 'Submitted'],
  approved: ['ok', 'Approved'],
  rejected: ['bad', 'Rejected'],
}
</script>

<template>
  <div class="det fitd">
    <div class="dhead">
      <div class="dtitle">
        <span class="mono">{{ p.partNo }}</span><span v-if="p.available === 0" class="chip bad">Out</span>
      </div>
      <div>{{ p.description }}</div>
      <dl class="kv">
        <dt>Bin</dt>
        <dd class="mono">{{ p.bin }}</dd>
        <dt>VMRS</dt>
        <dd>
          <EntityLink v-if="p.vmrs" :id="p.vmrs" kind="vmrs" class="mono" /> <span class="dim">{{ humanize(p.system) }}</span>
        </dd>
        <dt>Vendor</dt>
        <dd>
          {{ p.vendor }} <span class="dim">· {{ p.leadDays }}d lead</span>
        </dd>
        <dt>Unit cost</dt>
        <dd>{{ money(p.unitCostCents) }}</dd>
        <template v-if="p.coreChargeCents"
          ><dt>Core</dt>
          <dd>{{ money(p.coreChargeCents) }} <span class="dim">refunded on return</span></dd></template
        >
        <dt>Fits</dt>
        <dd>{{ p.fits.map(humanize).join(', ') }}</dd>
      </dl>
    </div>
    <div class="stats dstats">
      <div>
        <b>{{ p.qtyOnHand }}</b><span>On hand</span>
      </div>
      <div>
        <b>{{ p.qtyReserved }}</b><span>Reserved</span>
      </div>
      <div>
        <b :class="{ 'bad-t': p.available === 0 }">{{ p.available }}</b><span>Available</span>
      </div>
      <div>
        <b>{{ onOrder }}</b><span>On order</span>
      </div>
    </div>
    <div class="dsec">
      <div class="label">
        POs <span class="count">{{ openPos.length }}</span>
      </div>
      <div v-for="x in openPos" :key="x.id" class="li">
        <EntityLink :id="x.id" kind="po" class="mono" /><span class="muted">{{ x.qty }} · {{ money(x.totalCents) }}</span
        ><span class="chip" :class="PO_CHIP[x.status][0]">{{ PO_CHIP[x.status][1] }}</span>
      </div>
      <div v-if="!openPos.length" class="dim">None</div>
    </div>
    <div class="label tlabel">
      Where used <span class="count">{{ used.length }}</span>
    </div>
    <div class="tbox">
      <table class="tbl list">
        <thead>
          <tr>
            <th>WO</th>
            <th>Asset</th>
            <th>Opened</th>
            <th class="num">Qty</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="w in used"
            :key="w.id"
            :class="{ click: isMobile }"
            :tabindex="isMobile ? 0 : undefined"
            @click="isMobile && openRef({ kind: 'wo', id: w.id }, 'push')"
          >
            <td class="mcell">
              <div class="ml1">
                <span class="mid">{{ w.id }}</span><span class="mt mono">{{ w.assetId }}</span
                ><span class="mr">× {{ qtyOn(w) }}</span>
              </div>
              <div class="ml2">
                <span>{{ humanize(w.status) }}</span><span class="muted">{{ shortDate(w.opened) }}</span>
              </div>
            </td>
            <td class="nowrap"><EntityLink :id="w.id" kind="wo" class="mono" /></td>
            <td class="nowrap"><EntityLink :id="w.assetId" kind="asset" class="mono" /></td>
            <td class="muted nowrap">{{ shortDate(w.opened) }}</td>
            <td class="num">{{ qtyOn(w) }}</td>
            <td class="muted nowrap">{{ humanize(w.status) }}</td>
          </tr>
        </tbody>
      </table>
      <div v-if="!used.length" class="tempty">No work orders yet</div>
    </div>
  </div>
</template>
