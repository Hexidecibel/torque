<script setup lang="ts">
import { computed, ref } from 'vue'
import { state, decidePo, roleLabel, selfApplied, SELF_APPROVAL } from '../../lib/api'
import { findPo } from '../../lib/entities'
import { openRef, isMobile } from '../../lib/router'
import { money, time } from '../../lib/format'
import EntityLink from '../EntityLink.vue'
import Linkify from '../Linkify.vue'

const props = defineProps<{ id: string }>()
const po = computed(() => findPo(props.id)!)
const thr = computed(() => state.value?.org.poReviewThresholdCents ?? 0)
const canApprove = computed(() => !!state.value && state.value.roles[state.value.role].permissions.includes('approve_po'))
const busy = ref(false)
async function decide(d: 'approve' | 'reject') {
  busy.value = true
  await decidePo(po.value.id, d)
  busy.value = false
}
const PO_CHIP: Record<string, [string, string]> = {
  pending_review: ['warn', 'Needs review'],
  submitted: ['info', 'Auto-submitted'],
  approved: ['ok', 'Approved'],
  rejected: ['bad', 'Rejected'],
}
</script>

<template>
  <div class="det">
    <div class="dhead">
      <div class="dtitle">
        <span class="mono">{{ po.id }}</span><span class="chip" :class="PO_CHIP[po.status][0]">{{ PO_CHIP[po.status][1] }}</span>
      </div>
      <dl class="kv">
        <dt>Vendor</dt>
        <dd>{{ po.vendor }}</dd>
        <dt>Asset</dt>
        <dd><EntityLink :id="po.assetId" kind="asset" class="mono" /></dd>
        <dt>Plan</dt>
        <dd><EntityLink :id="po.planId" kind="plan" class="mono" /></dd>
        <dt>Requested</dt>
        <dd>
          <EntityLink :id="po.requestedBy" kind="tech" /> <span class="dim">{{ time(po.requestedAt) }}</span>
        </dd>
        <template v-if="po.decidedBy"
          ><dt>Decided</dt>
          <dd>
            <EntityLink :id="po.decidedBy" kind="tech" /> <span class="dim">{{ po.decidedAt ? time(po.decidedAt) : '' }}</span>
          </dd></template
        >
      </dl>
    </div>
    <table class="tbl list">
      <thead>
        <tr>
          <th>Part #</th>
          <th>Description</th>
          <th class="num">Qty</th>
          <th class="num">Unit</th>
          <th class="num">Total</th>
        </tr>
      </thead>
      <tbody>
        <tr
          :class="{ click: isMobile }"
          :tabindex="isMobile ? 0 : undefined"
          @click="isMobile && openRef({ kind: 'part', id: po.partNo }, 'push')"
        >
          <td class="mcell">
            <div class="ml1">
              <span class="mid">{{ po.partNo }}</span><span class="mt">{{ po.description }}</span>
            </div>
            <div class="ml2">
              <span>{{ po.qty }} × {{ money(po.unitCostCents) }}</span
              ><span class="mr">{{ money(po.totalCents) }}</span>
            </div>
          </td>
          <td class="nowrap"><EntityLink :id="po.partNo" kind="part" class="mono" /></td>
          <td class="clip">{{ po.description }}</td>
          <td class="num">{{ po.qty }}</td>
          <td class="num">{{ money(po.unitCostCents) }}</td>
          <td class="num">{{ money(po.totalCents) }}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td class="mcell">
            <div class="ml1">
              <span class="mt muted">Total</span><span class="mr strong">{{ money(po.totalCents) }}</span>
            </div>
          </td>
          <td colspan="4" class="muted">Total</td>
          <td class="num strong">{{ money(po.totalCents) }}</td>
        </tr>
      </tfoot>
    </table>
    <div class="dsec">
      <div class="label">Approval</div>
      <div :class="po.totalCents > thr ? 'warn-t' : 'muted'">
        {{ po.totalCents > thr ? `Over the ${money(thr)} limit · a manager decides` : `Under ${money(thr)} · submitted without review` }}
      </div>
      <div class="muted"><Linkify :text="po.reason" /></div>
    </div>
    <div v-if="po.status === 'pending_review'" class="dact abar">
      <span v-if="!canApprove" class="dim note">{{ roleLabel(state!.role) }} can't approve</span>
      <span v-if="selfApplied(po) && canApprove" class="dim note only-ph">{{ SELF_APPROVAL }}</span>
      <span class="sp" />
      <span v-if="selfApplied(po)" class="sod" :title="SELF_APPROVAL">
        <button class="btn sm" type="button" disabled>Reject</button>
        <button class="btn sm primary" type="button" disabled>Approve</button>
      </span>
      <template v-else>
        <button class="btn sm" type="button" :disabled="busy" @click="decide('reject')">Reject</button>
        <button class="btn sm primary" type="button" :disabled="busy" @click="decide('approve')">Approve</button>
      </template>
    </div>
  </div>
</template>
