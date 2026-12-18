<script setup lang="ts">
import { computed, ref } from 'vue'
import { state, pendingPos, decidePo, roleLabel, draftPrompt } from '../lib/api'
import { go } from '../lib/router'
import { money, time, humanize } from '../lib/format'
import Icon from '../components/Icon.vue'
import EmptyState from '../components/EmptyState.vue'

const busy = ref<string | null>(null)
const planFilter = ref('')
const canApprove = computed(() => !!state.value && state.value.roles[state.value.role].permissions.includes('approve_po'))
const decided = computed(() => state.value?.purchaseOrders.filter((p) => p.status !== 'pending_review') ?? [])
const audit = computed(() => (state.value?.audit ?? []).filter((a) => !planFilter.value || a.planId === planFilter.value))
const planIds = computed(() => [...new Set((state.value?.audit ?? []).map((a) => a.planId).filter((x): x is string => !!x))])

async function decide(id: string, d: 'approve' | 'reject') {
  busy.value = id + d
  await decidePo(id, d)
  busy.value = null
}
function ask() {
  draftPrompt.value = "Plow 07's hydraulic pump failed on the storm route and it was towed in. Get it back in service."
  go('/')
}
const ACTION_TONE: Record<string, string> = {
  apply_blocked: 'bad', po_decision_blocked: 'bad', plan_applied: 'ok', po_approved: 'ok', po_rejected: 'warn',
  po_queued_for_review: 'warn', guardrails_flagged: 'warn', plan_drafted: 'accent', work_order_created: 'ok', parts_reserved: 'ok',
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">Review queue</h2>
        <p class="page-sub">
          Purchase orders over {{ money(state!.org.poReviewThreshold) }} stop here, whatever the model estimated: routing uses the catalog price.
          Only a fleet manager can approve.
        </p>
      </div>
    </div>

    <div v-if="pendingPos.length && !canApprove" class="note" role="note">
      <Icon name="lock" :size="14" />
      <span>You're acting as {{ roleLabel(state!.role) }}. Approving will be refused; switch "Acting as" to Fleet manager to approve.</span>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title"><Icon name="inbox" :size="15" /> Waiting for approval</div>
        <span class="badge" :class="{ 'badge-warn': pendingPos.length }">{{ pendingPos.length }}</span>
      </div>
      <ul v-if="pendingPos.length" class="pos">
        <li v-for="po in pendingPos" :key="po.id" class="po rise">
          <div class="pm">
            <div class="pt"><span class="mono">{{ po.id }}</span> · {{ po.qty }} × <span class="mono">{{ po.partNo }}</span> {{ po.description }}</div>
            <div class="ps muted">For <span class="mono">{{ po.assetId }}</span> · {{ po.vendor }} · requested by {{ po.requestedBy }} · plan <span class="mono">{{ po.planId }}</span></div>
            <div class="pr">{{ po.reason }}</div>
          </div>
          <div class="pa">
            <div class="amt tnum">{{ money(po.total) }}</div>
            <div class="btns">
              <button class="btn btn-sm btn-danger" type="button" :disabled="!!busy" @click="decide(po.id, 'reject')">
                <span v-if="busy === po.id + 'reject'" class="spinner" /><Icon v-else name="x" :size="13" /> Reject
              </button>
              <button class="btn btn-sm btn-ok" type="button" :disabled="!!busy" @click="decide(po.id, 'approve')">
                <span v-if="busy === po.id + 'approve'" class="spinner" /><Icon v-else name="check" :size="13" /> Approve
              </button>
            </div>
          </div>
        </li>
      </ul>
      <EmptyState v-else icon="inbox" title="Nothing waiting" body="Plans that need an expensive part land here after Apply. The Plow 07 example needs a $6,240 pump.">
        <button class="btn btn-primary" type="button" @click="ask"><Icon name="play" :size="14" /> Try Plow 07</button>
      </EmptyState>
    </div>

    <div v-if="decided.length" class="card sp">
      <div class="card-head"><div class="card-title">Purchase orders</div></div>
      <div class="scroll">
        <table class="table">
          <thead><tr><th>PO</th><th>Part</th><th>Unit</th><th class="r">Total</th><th>Status</th><th>Decided by</th></tr></thead>
          <tbody>
            <tr v-for="po in decided" :key="po.id">
              <td class="mono">{{ po.id }}</td>
              <td>{{ po.qty }} × <span class="mono">{{ po.partNo }}</span></td>
              <td class="mono">{{ po.assetId }}</td>
              <td class="r tnum">{{ money(po.total) }}</td>
              <td>
                <span class="badge" :class="po.status === 'approved' ? 'badge-ok' : po.status === 'rejected' ? 'badge-bad' : ''">{{ po.status === 'submitted' ? 'Auto-submitted' : humanize(po.status) }}</span>
              </td>
              <td class="muted">{{ po.decidedBy ?? 'Under limit' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="card sp">
      <div class="card-head">
        <div class="card-title"><Icon name="layers" :size="15" /> Audit log</div>
        <label v-if="planIds.length" class="pf">
          <span class="sr-only">Filter by plan</span>
          <select v-model="planFilter" class="select">
            <option value="">All plans</option>
            <option v-for="id in planIds" :key="id" :value="id">{{ id }}</option>
          </select>
        </label>
      </div>
      <ol v-if="audit.length" class="audit">
        <li v-for="a in audit" :key="a.id">
          <span class="at tnum muted">{{ time(a.at) }}</span>
          <span class="badge" :class="ACTION_TONE[a.action] ? 'badge-' + ACTION_TONE[a.action] : ''">{{ humanize(a.action) }}</span>
          <span class="ad">{{ a.detail }}</span>
          <span class="who muted">{{ a.actor }} · {{ roleLabel(a.role) }}<template v-if="a.planId"> · <button class="link mono" type="button" @click="planFilter = a.planId!">{{ a.planId }}</button></template></span>
        </li>
      </ol>
      <EmptyState v-else icon="layers" title="No activity yet" body="Every drafted plan, Apply, refusal, role switch and approval is recorded here, keyed by plan id." />
    </div>
  </div>
</template>

<style scoped>
.note {
  display: flex; gap: 10px; align-items: center; padding: 10px 14px; margin-bottom: 14px;
  border-radius: 10px; background: var(--warn-soft); border: 1px solid rgba(251, 191, 36, 0.3); color: #fde68a; font-size: 13px;
}
.pos { list-style: none; margin: 0; padding: 0; }
.po { display: flex; gap: 16px; padding: 14px 16px; border-bottom: 1px solid var(--border); flex-wrap: wrap; transition: background var(--t-fast); }
.po:hover { background: rgba(255, 255, 255, 0.02); }
.po:last-child { border-bottom: 0; }
.pm { flex: 1 1 340px; min-width: 0; }
.pt { color: var(--text); font-weight: 500; }
.ps { font-size: 12.5px; margin-top: 3px; }
.pr { color: var(--text-2); font-size: 13px; margin-top: 6px; }
.pa { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
.amt { font-size: 18px; font-weight: 650; color: var(--text); }
.btns { display: flex; gap: 8px; }
.btns .spinner { width: 12px; height: 12px; }
.sp { margin-top: 16px; }
.scroll { overflow-x: auto; }
.pf .select { height: 30px; font-size: 12.5px; }
.audit { list-style: none; margin: 0; padding: 4px 0; max-height: 520px; overflow: auto; }
.audit li {
  display: grid; grid-template-columns: 92px auto 1fr; gap: 4px 12px; align-items: baseline;
  padding: 9px 16px; border-bottom: 1px solid var(--border); font-size: 13px;
}
.audit li:last-child { border-bottom: 0; }
.ad { color: var(--text); overflow-wrap: anywhere; }
.who { grid-column: 3; font-size: 12px; }
.link { background: none; border: 0; padding: 0; color: var(--accent-strong); cursor: pointer; font-size: 12px; }
.link:hover { text-decoration: underline; }
@media (max-width: 640px) {
  .audit li { grid-template-columns: 1fr; }
  .who { grid-column: 1; }
  .pa { align-items: flex-start; width: 100%; flex-direction: row; justify-content: space-between; }
}
</style>
