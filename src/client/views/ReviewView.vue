<script setup lang="ts">
import { computed, ref } from 'vue'
import { state, pendingPos, decidePo, roleLabel, draftPrompt, selfApplied, SELF_APPROVAL } from '../lib/api'
import { go, openRef, useListNav, isOpen } from '../lib/router'
import { money, time, humanize } from '../lib/format'
import Help from '../components/Help.vue'
import EntityLink from '../components/EntityLink.vue'
import Linkify from '../components/Linkify.vue'
import PaneDetail from '../components/PaneDetail.vue'

const busy = ref<string | null>(null)
const planFilter = ref('')
// Phone: one table at a time, picked with the segmented control.
const tab = ref<'po' | 'audit'>('po')
const canApprove = computed(() => !!state.value && state.value.roles[state.value.role].permissions.includes('approve_po'))
const pos = computed(() => state.value?.purchaseOrders ?? [])
const audit = computed(() => (state.value?.audit ?? []).filter((a) => !planFilter.value || a.planId === planFilter.value))
const planIds = computed(() => [...new Set((state.value?.audit ?? []).map((a) => a.planId).filter((x): x is string => !!x))])

useListNav(() => pos.value.map((p) => ({ kind: 'po', id: p.id })))

async function decide(id: string, d: 'approve' | 'reject') {
  busy.value = id + d
  await decidePo(id, d)
  busy.value = null
}
function tryPlow() {
  draftPrompt.value = state.value?.presets.find((p) => p.id === 'plow07-pump')?.prompt ?? 'Plow 07 hydraulic pump failed.'
  go('/')
}
const PO_CHIP: Record<string, [string, string]> = {
  pending_review: ['warn', 'Needs review'],
  submitted: ['info', 'Auto-submitted'],
  approved: ['ok', 'Approved'],
  rejected: ['bad', 'Rejected'],
}
const ACTION_TONE: Record<string, string> = {
  apply_blocked: 'bad-t',
  po_decision_blocked: 'bad-t',
  plan_applied: 'ok-t',
  po_approved: 'ok-t',
  po_rejected: 'warn-t',
  po_queued_for_review: 'warn-t',
  guardrails_flagged: 'warn-t',
}
</script>

<template>
  <div class="view">
    <PaneDetail>
      <div class="page fit rv">
        <div class="mtabs">
          <div class="seg" role="group" aria-label="Show">
            <button type="button" :aria-pressed="tab === 'po'" @click="tab = 'po'">
              Purchase orders<span class="count">{{ pendingPos.length || '' }}</span>
            </button>
            <button type="button" :aria-pressed="tab === 'audit'" @click="tab = 'audit'">Audit log</button>
          </div>
        </div>
        <div class="panel tpanel" :class="{ mhide: tab !== 'po' }" data-tour="review">
          <div class="panel-h">
            Purchase orders
            <span class="count">{{ pendingPos.length }} to review</span>
            <span class="sp" />
            <span class="dim thr">Review &gt; {{ money(state!.org.poReviewThresholdCents) }}</span>
            <Help label="About PO review"
              >POs over the limit stop here for a manager, routed on the catalog price, never the model's estimate. Whoever applied the plan
              can't decide its PO.</Help
            >
          </div>
          <div class="tbox">
            <table class="tbl list">
              <thead>
                <tr>
                  <th>PO</th>
                  <th class="num hide-sm">Qty</th>
                  <th class="hide-sm">Part #</th>
                  <th class="hide-sm">Description</th>
                  <th class="hide-sm">Asset</th>
                  <th class="num">Total</th>
                  <th class="hide-sm">Requested</th>
                  <th class="hide-sm">Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="po in pos"
                  :key="po.id"
                  class="click"
                  :class="{ pend: po.status === 'pending_review', on: isOpen({ kind: 'po', id: po.id }) }"
                  :data-ref="`po:${po.id}`"
                  tabindex="0"
                  @click="openRef({ kind: 'po', id: po.id })"
                  @keydown.enter.self="openRef({ kind: 'po', id: po.id })"
                >
                  <td class="mcell">
                    <div class="ml1">
                      <span class="mid">{{ po.id }}</span><span class="mt">{{ po.description }}</span
                      ><span class="mr">{{ money(po.totalCents) }}</span>
                    </div>
                    <div class="ml2">
                      <span class="chip" :class="PO_CHIP[po.status][0]">{{ PO_CHIP[po.status][1] }}</span><span class="mono">{{
                        po.assetId
                      }}</span
                      ><span class="mono">{{ po.qty }} × {{ po.partNo }}</span>
                    </div>
                  </td>
                  <td class="mono nowrap">{{ po.id }}</td>
                  <td class="num hide-sm">{{ po.qty }}</td>
                  <td class="nowrap hide-sm"><EntityLink :id="po.partNo" kind="part" class="mono" /></td>
                  <td class="hide-sm clip grow" :title="po.reason">{{ po.description }}</td>
                  <td class="nowrap hide-sm"><EntityLink :id="po.assetId" kind="asset" class="mono" /></td>
                  <td class="num">{{ money(po.totalCents) }}</td>
                  <td class="hide-sm muted nowrap"><EntityLink :id="po.requestedBy" kind="tech" /></td>
                  <td class="hide-sm">
                    <span class="chip" :class="PO_CHIP[po.status][0]">{{ PO_CHIP[po.status][1] }}</span>
                  </td>
                  <td class="num nowrap">
                    <span v-if="po.status === 'pending_review' && selfApplied(po)" class="sod" :title="SELF_APPROVAL" @click.stop>
                      <button class="btn sm" type="button" disabled>Reject</button>
                      <button class="btn sm primary" type="button" disabled>Approve</button>
                    </span>
                    <template v-else-if="po.status === 'pending_review'">
                      <button class="btn sm" type="button" :disabled="!!busy" @click.stop="decide(po.id, 'reject')">Reject</button>
                      <button
                        class="btn sm primary"
                        type="button"
                        :disabled="!!busy"
                        :title="canApprove ? undefined : `${roleLabel(state!.role)} can't approve`"
                        @click.stop="decide(po.id, 'approve')"
                      >
                        Approve
                      </button>
                    </template>
                    <template v-else>
                      <span class="chip only-sm" :class="PO_CHIP[po.status][0]">{{ PO_CHIP[po.status][1] }}</span>
                      <EntityLink v-if="po.decidedBy" :id="po.decidedBy" kind="tech" class="dim hide-sm" />
                    </template>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-if="!pos.length" class="tempty">
              No POs yet<button class="btn sm" type="button" @click="tryPlow">Try Plow 07</button>
            </div>
          </div>
        </div>
        <div class="panel tpanel audit" :class="{ mhide: tab !== 'audit' }">
          <div class="panel-h">
            Audit log <span class="count">{{ audit.length }}</span>
            <span class="sp" />
            <label v-if="planIds.length" class="sr" for="pf">Plan</label>
            <select v-if="planIds.length" id="pf" v-model="planFilter" class="input sel">
              <option value="">All plans</option>
              <option v-for="id in planIds" :key="id" :value="id">{{ id }}</option>
            </select>
          </div>
          <div class="tbox">
            <table class="tbl rows2 list">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th class="hide-sm">Actor</th>
                  <th class="hide-sm">Plan</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="a in audit"
                  :key="a.id"
                  :class="{ click: !!a.planId, on: !!a.planId && isOpen({ kind: 'plan', id: a.planId }) }"
                  :tabindex="a.planId ? 0 : undefined"
                  @click="a.planId && openRef({ kind: 'plan', id: a.planId })"
                  @keydown.enter.self="a.planId && openRef({ kind: 'plan', id: a.planId })"
                >
                  <td class="mcell">
                    <div class="ml1">
                      <span class="mt" :class="ACTION_TONE[a.action] ?? ''">{{ humanize(a.action) }}</span><span class="mr mono muted">{{
                        time(a.at)
                      }}</span>
                    </div>
                    <div class="ml2">
                      <span class="mwrap">{{ a.detail }}</span>
                    </div>
                    <div class="ml2">
                      <span>{{ a.actor }} · {{ roleLabel(a.role) }}</span
                      ><span v-if="a.planId" class="mono mr">{{ a.planId }}</span>
                    </div>
                  </td>
                  <td class="mono nowrap muted">{{ time(a.at) }}</td>
                  <td class="nowrap" :class="ACTION_TONE[a.action] ?? ''">{{ humanize(a.action) }}</td>
                  <td class="nowrap hide-sm">
                    <EntityLink :id="a.actor" kind="tech" /> <span class="dim">· {{ roleLabel(a.role) }}</span>
                  </td>
                  <td class="hide-sm nowrap"><EntityLink v-if="a.planId" :id="a.planId" kind="plan" class="mono" /></td>
                  <td class="clip m2 grow" :title="a.detail">
                    <span class="lc2"><Linkify :text="a.detail" /></span>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-if="!audit.length" class="tempty">No entries</div>
          </div>
        </div>
      </div>
    </PaneDetail>
  </div>
</template>

<style scoped>
.panel-h .sp {
  flex: 1;
}
.thr {
  font-weight: 400;
  font-size: 12px;
}
.audit {
  margin-top: 10px;
}
@media (max-width: 760px) {
  .audit {
    margin-top: 0;
  }
  .panel-h .thr {
    display: none;
  }
  .sel {
    height: 44px;
    font-size: 15px;
  }
}
.sel {
  height: 24px;
  font-size: 12px;
  font-weight: 400;
}
.pend td:first-child,
.pend td.mcell + td {
  box-shadow: inset 2px 0 0 var(--warn);
}
.tbl td .btn + .btn {
  margin-left: 4px;
}
</style>
