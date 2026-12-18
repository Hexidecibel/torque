<script setup lang="ts">
import { vmrsCode } from '../../shared/vmrs'
import { computed } from 'vue'
import { run, state, applyCurrentPlan, discardCurrentPlan, userFor, roleLabel } from '../lib/api'
import { go } from '../lib/router'
import { money, humanize } from '../lib/format'
import type { GuardrailFlag, Permission } from '../../shared/types'
import Icon from './Icon.vue'

const p = computed(() => run.plan!.plan)
const check = computed(() => run.plan!.check)

const partBy = (no: string) => state.value?.parts.find((x) => x.partNo.toUpperCase() === no.toUpperCase())
const asset = computed(() => state.value?.assets.find((a) => a.id.toUpperCase() === p.value.assetId.toUpperCase()))

// Plan-time role flags go stale the moment someone switches seats, so the
// permission line is recomputed here against the role selected right now.
// The server repeats the check on Apply either way.
const PERM_LABEL: Record<Permission, string> = {
  create_work_order: 'create work orders', add_labor: 'add labor', reserve_parts: 'reserve parts',
  request_po: 'request purchase orders', approve_po: 'approve purchase orders',
}
const required = computed<Permission[]>(() => {
  const need: Permission[] = []
  if (p.value.workOrder) need.push('create_work_order')
  if (p.value.laborLines.length) need.push('add_labor')
  if (p.value.partReservations.length) need.push('reserve_parts')
  if (p.value.poRequests.length) need.push('request_po')
  return need
})
const missing = computed(() => {
  const role = state.value?.role
  if (!role || !state.value) return []
  const have = new Set(state.value.roles[role].permissions)
  return required.value.filter((x) => !have.has(x))
})

const flags = computed(() => check.value.flags.filter((f) => f.code !== 'ROLE_NOT_PERMITTED'))
const blocks = computed(() => flags.value.filter((f) => f.severity === 'block'))
const warns = computed(() => flags.value.filter((f) => f.severity === 'warn'))
const infos = computed(() => flags.value.filter((f) => f.severity === 'info'))

const laborHours = computed(() => p.value.laborLines.reduce((n, l) => n + l.hours, 0))
const coreTotal = computed(() => {
  let n = 0
  for (const r of p.value.partReservations) n += (partBy(r.partNo)?.coreCharge ?? 0) * r.qty
  for (const po of p.value.poRequests) n += (partBy(po.partNo)?.coreCharge ?? 0) * po.qty
  return n
})
const total = computed(() => check.value.estimatedCost.labor + check.value.estimatedCost.parts + check.value.estimatedCost.po)
const routeFor = (no: string) => check.value.poRouting.find((r) => r.partNo.toUpperCase() === no.toUpperCase())

const nothingToWrite = computed(() => !p.value.workOrder && !p.value.laborLines.length && !p.value.partReservations.length && !p.value.poRequests.length)
const status = computed(() => run.planStatus)
const actor = computed(() => (state.value ? userFor(state.value.role) : undefined))

const flagIcon = (f: GuardrailFlag) => (f.severity === 'block' ? 'x' : f.severity === 'warn' ? 'alert' : 'info')
</script>

<template>
  <section class="card plan diff-in" :class="status" aria-labelledby="plan-title">
    <div class="card-head">
      <div id="plan-title" class="card-title">
        <Icon name="doc" :size="15" />
        Proposed changes
        <span class="muted mono id">{{ run.plan!.planId }}</span>
      </div>
      <span v-if="status === 'applied'" class="badge badge-ok"><Icon name="check" :size="12" /> Applied</span>
      <span v-else-if="status === 'blocked'" class="badge badge-bad"><Icon name="lock" :size="12" /> Blocked</span>
      <span v-else-if="status === 'discarded'" class="badge">Discarded</span>
      <span v-else-if="blocks.length" class="badge badge-bad">{{ blocks.length }} to fix</span>
      <span v-else-if="warns.length" class="badge badge-warn">Needs review</span>
      <span v-else class="badge badge-accent">Draft</span>
    </div>

    <div class="card-body">
      <div class="asset-line">
        <span class="badge mono">{{ p.assetId }}</span>
        <span v-if="asset" class="text-2">{{ asset.year }} {{ asset.make }} {{ asset.model }} · {{ asset.department }}</span>
        <span v-if="asset?.oos" class="badge badge-bad">Out of service {{ asset.oos.daysDown }}d</span>
      </div>
      <p class="summary">{{ p.summary }}</p>

      <!-- Guardrails, grouped by severity -->
      <div v-if="flags.length" class="flags">
        <div v-for="f in [...blocks, ...warns, ...infos]" :key="f.code + f.message" class="flag" :class="f.severity">
          <Icon :name="flagIcon(f)" :size="14" />
          <div>
            <div class="fm">{{ f.message }}</div>
            <div v-if="f.claimed && f.expected" class="fx">Plan said <b>{{ f.claimed }}</b>, records say <b>{{ f.expected }}</b></div>
          </div>
        </div>
      </div>
      <div v-else class="flag ok"><Icon name="shieldCheck" :size="14" /><div class="fm">Guardrails checked the plan against the records and found nothing to fix.</div></div>

      <!-- The diff -->
      <div class="eyebrow sect">What Apply will write</div>
      <div v-if="nothingToWrite" class="none muted">Nothing. The agent did not propose any record changes.</div>
      <ul v-else class="diff mono-ish">
        <li v-if="p.workOrder" class="add">
          <span class="g">+</span>
          <div>
            <div class="dl"><span class="k">Work order</span> {{ p.workOrder.title }}</div>
            <div class="ds">
              <span>{{ humanize(p.workOrder.system) }} <span class="mono muted">VMRS {{ vmrsCode(p.workOrder.system) }}</span></span>
              <span v-if="asset" class="muted">charge to {{ asset.department }}</span>
              <span class="badge" :class="p.workOrder.priority === 'safety' ? 'badge-bad' : p.workOrder.priority === 'high' ? 'badge-warn' : ''">{{ humanize(p.workOrder.priority) }} priority</span>
            </div>
          </div>
        </li>
        <li v-for="(l, i) in p.laborLines" :key="'l' + i" class="add">
          <span class="g">+</span>
          <div class="dl"><span class="k">Labor</span> {{ l.task }} <span class="r tnum">{{ l.hours }} h</span></div>
        </li>
        <li v-for="r in p.partReservations" :key="'r' + r.partNo" class="mod">
          <span class="g">~</span>
          <div>
            <div class="dl">
              <span class="k">Reserve</span> {{ r.qty }} × <span class="mono">{{ r.partNo }}</span>
              <span v-if="partBy(r.partNo)" class="muted"> {{ partBy(r.partNo)!.description }}</span>
            </div>
            <div v-if="partBy(r.partNo)" class="ds tnum">
              Available {{ partBy(r.partNo)!.available }} → {{ partBy(r.partNo)!.available - r.qty }}
              · bin {{ partBy(r.partNo)!.bin }}
              <template v-if="partBy(r.partNo)!.coreCharge"> · core {{ money(partBy(r.partNo)!.coreCharge! * r.qty) }}</template>
            </div>
          </div>
        </li>
        <li v-for="po in p.poRequests" :key="'p' + po.partNo" class="add">
          <span class="g">+</span>
          <div>
            <div class="dl">
              <span class="k">Purchase order</span> {{ po.qty }} × <span class="mono">{{ po.partNo }}</span>
              <span v-if="routeFor(po.partNo)" class="r tnum">{{ money(routeFor(po.partNo)!.total) }}</span>
            </div>
            <div class="ds">
              <template v-if="routeFor(po.partNo)?.route === 'review'"><span class="badge badge-warn">Goes to review</span> over the {{ money(state!.org.poReviewThreshold) }} limit</template>
              <template v-else-if="routeFor(po.partNo)"><span class="badge">Auto-submits</span> under the review limit</template>
              <span class="muted">{{ po.reason }}</span>
            </div>
          </div>
        </li>
        <li v-if="p.warrantyClaim" class="add">
          <span class="g">+</span>
          <div class="dl"><span class="k">Warranty note</span> {{ humanize(p.warrantyClaim.system) }}: {{ p.warrantyClaim.note }}</div>
        </li>
      </ul>

      <div v-if="!nothingToWrite" class="totals tnum">
        <div><span class="muted">Labor</span> {{ laborHours }} h · {{ money(check.estimatedCost.labor) }}</div>
        <div><span class="muted">Stock parts</span> {{ money(check.estimatedCost.parts) }}</div>
        <div v-if="check.estimatedCost.po"><span class="muted">Purchases</span> {{ money(check.estimatedCost.po) }}</div>
        <div class="tt"><span class="muted">Estimate</span> {{ money(total) }}</div>
        <div v-if="coreTotal" class="core muted">Plus {{ money(coreTotal) }} in core charges, refunded when the old units go back to the vendor.</div>
      </div>

      <div v-if="p.openQuestions.length" class="questions">
        <div class="eyebrow sect">Open questions for a person</div>
        <ul><li v-for="(q, i) in p.openQuestions" :key="i">{{ q }}</li></ul>
      </div>
    </div>

    <!-- Footer: apply / blocked / applied -->
    <div class="foot">
      <template v-if="status === 'applied' && run.applyResult">
        <div class="done-line ok-pop">
          <span class="ok-mark"><Icon name="check" :size="16" /></span>
          <div>
            <div class="dt">Applied by {{ actor?.name }}</div>
            <div class="muted small">
              <template v-if="run.applyResult.created.workOrderId">{{ run.applyResult.created.workOrderId }} opened. </template>
              <template v-if="run.applyResult.created.reservations.length">Parts reserved. </template>
              <template v-for="po in run.applyResult.created.purchaseOrders" :key="po.id">{{ po.id }} {{ po.status === 'pending_review' ? 'is waiting for review' : 'submitted' }}. </template>
              Logged under {{ run.plan!.planId }}.
            </div>
          </div>
        </div>
        <div class="acts">
          <button v-if="run.applyResult.created.purchaseOrders.some((x) => x.status === 'pending_review')" class="btn btn-sm" type="button" @click="go('/review')">Open Review Queue <Icon name="arrowRight" :size="13" /></button>
          <button v-if="run.applyResult.created.workOrderId" class="btn btn-sm btn-ghost" type="button" @click="go('/work-orders')">See work order</button>
        </div>
      </template>

      <template v-else-if="status === 'discarded'">
        <div class="muted small">Discarded. Nothing was written.</div>
      </template>

      <template v-else-if="!nothingToWrite">
        <div v-if="status === 'blocked' && run.applyResult" class="refused rise" role="alert">
          <Icon name="lock" :size="15" />
          <div>
            <div class="dt">Apply was refused on the server</div>
            <ul><li v-for="(r, i) in run.applyResult.blockedReasons" :key="i">{{ r }}</li></ul>
            <div class="muted small">Nothing changed. The attempt is in the audit log.</div>
          </div>
        </div>
        <div v-else-if="missing.length" class="perm warn">
          <Icon name="user" :size="14" />
          <span>{{ actor?.name }} ({{ roleLabel(state!.role) }}) can't {{ missing.map((m) => PERM_LABEL[m]).join(' or ') }}. The server will refuse this Apply.</span>
        </div>
        <div v-else class="perm">
          <Icon name="shield" :size="14" />
          <span>Applying as {{ actor?.name }} ({{ roleLabel(state!.role) }}). Permissions and stock are checked again on the server.</span>
        </div>
        <div class="acts">
          <button class="btn btn-ghost" type="button" :disabled="run.applying" @click="discardCurrentPlan">Discard</button>
          <button class="btn btn-primary apply" type="button" :disabled="run.applying" @click="applyCurrentPlan">
            <span v-if="run.applying" class="spinner" />
            <Icon v-else name="check" :size="15" />
            {{ status === 'blocked' ? 'Try Apply again' : 'Apply plan' }}
          </button>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.plan { overflow: hidden; transition: border-color var(--t-med), box-shadow var(--t-med); }
.plan.applied { border-color: rgba(74, 222, 128, 0.4); box-shadow: 0 0 0 1px rgba(74, 222, 128, 0.12), var(--shadow); }
.plan.blocked { border-color: rgba(248, 113, 113, 0.4); }
.plan.discarded { opacity: 0.7; }
.diff-in { animation: diff-in 200ms var(--ease) both; }
@keyframes diff-in { from { opacity: 0; transform: translateY(8px) scale(0.99); } to { opacity: 1; transform: none; } }
.id { font-weight: 400; font-size: 12px; }
.core { flex-basis: 100%; font-size: 12px; }
.asset-line { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 13px; }
.summary { margin-top: 10px; color: var(--text); white-space: pre-wrap; overflow-wrap: anywhere; }

.flags { display: flex; flex-direction: column; gap: 6px; margin-top: 14px; }
.flag { display: flex; gap: 10px; align-items: flex-start; padding: 9px 12px; border-radius: 9px; border: 1px solid var(--border); background: var(--surface-2); font-size: 13px; margin-top: 0; }
.flag > svg { margin-top: 2px; flex: none; }
.flag.block { background: var(--bad-soft); border-color: rgba(248, 113, 113, 0.35); }
.flag.block > svg { color: var(--bad); }
.flag.warn { background: var(--warn-soft); border-color: rgba(251, 191, 36, 0.3); }
.flag.warn > svg { color: var(--warn); }
.flag.info > svg { color: var(--text-2); }
.flag.ok { margin-top: 14px; }
.flag.ok > svg { color: var(--ok); }
.fm { color: var(--text); }
.fx { color: var(--text-2); font-size: 12px; margin-top: 2px; }
.fx b { color: var(--text); font-weight: 600; }

.sect { margin: 18px 0 8px; }
.none { font-size: 13px; }
.diff { list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--bg-elev); }
.diff li { display: grid; grid-template-columns: 26px 1fr; gap: 6px; padding: 10px 12px 10px 0; border-bottom: 1px solid var(--border); font-size: 13px; animation: rise var(--t-med) var(--ease) both; }
.diff li:nth-child(2) { animation-delay: 40ms; } .diff li:nth-child(3) { animation-delay: 80ms; }
.diff li:nth-child(4) { animation-delay: 120ms; } .diff li:nth-child(n + 5) { animation-delay: 160ms; }
.diff li:last-child { border-bottom: 0; }
.diff li.add { box-shadow: inset 2px 0 0 var(--ok); }
.diff li.mod { box-shadow: inset 2px 0 0 var(--warn); }
.g { text-align: center; font-family: var(--mono); font-weight: 700; }
.add .g { color: var(--ok); } .mod .g { color: var(--warn); }
.dl { display: flex; gap: 6px; flex-wrap: wrap; align-items: baseline; color: var(--text); overflow-wrap: anywhere; }
.k { color: var(--text-2); font-weight: 600; }
.r { margin-left: auto; color: var(--text); }
.ds { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; color: var(--text-2); font-size: 12.5px; margin-top: 4px; }

.totals { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 12px; font-size: 13px; }
.totals .tt { margin-left: auto; font-weight: 650; }
.questions ul { margin: 0; padding-left: 18px; color: var(--text-2); font-size: 13px; }
.questions li + li { margin-top: 4px; }

.foot { border-top: 1px solid var(--border); padding: 12px 16px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; background: var(--surface); }
.acts { margin-left: auto; display: flex; gap: 8px; flex-wrap: wrap; }
.perm { display: flex; gap: 8px; align-items: flex-start; font-size: 12.5px; color: var(--text-2); flex: 1 1 260px; }
.perm svg { margin-top: 2px; flex: none; color: var(--muted); }
.perm.warn { color: #fde68a; }
.perm.warn svg { color: var(--warn); }
.refused { display: flex; gap: 10px; align-items: flex-start; flex: 1 1 100%; padding: 10px 12px; border-radius: 9px; background: var(--bad-soft); border: 1px solid rgba(248, 113, 113, 0.35); font-size: 13px; }
.refused > svg { color: var(--bad); margin-top: 2px; flex: none; }
.refused ul { margin: 4px 0; padding-left: 16px; color: var(--text); }
.dt { font-weight: 600; color: var(--text); }
.small { font-size: 12.5px; }
.done-line { display: flex; gap: 12px; align-items: center; flex: 1 1 260px; }
.ok-mark { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--ok); color: #052e16; flex: none; }
.ok-pop .ok-mark { animation: ok-pop 320ms var(--ease) both; }
@keyframes ok-pop { 0% { transform: scale(0.4); opacity: 0; } 60% { transform: scale(1.12); opacity: 1; } 100% { transform: scale(1); } }
.apply .spinner { width: 14px; height: 14px; border-color: rgba(4, 32, 28, 0.3); border-top-color: var(--accent-ink); }
@media (prefers-reduced-motion: reduce) {
  .diff-in, .diff li, .ok-pop .ok-mark { animation: none; }
}
</style>
