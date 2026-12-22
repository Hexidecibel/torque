<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { vmrsCode } from '../../shared/vmrs'
import { run, state, applyCurrentPlan, discardCurrentPlan, userFor, roleLabel, startRun, clearRun, composer } from '../lib/api'
import { go, openRef, isOpen, isMobile } from '../lib/router'
import { planFocus, tour } from '../lib/tour'
import { money, humanize } from '../lib/format'
import { laborCents } from '../../shared/money'
import { unitIcon } from '../../shared/showcards'
import type { Permission } from '../../shared/schemas'
import Help from './Help.vue'
import EntityLink from './EntityLink.vue'
import Linkify from './Linkify.vue'
import Icon from './Icon.vue'

const p = computed(() => run.plan!.plan)
const check = computed(() => run.plan!.check)
const rate = computed(() => state.value?.org.laborRateCents ?? 0)
const threshold = computed(() => state.value?.org.poReviewThresholdCents ?? 0)
const partBy = (no: string) => state.value?.parts.find((x) => x.partNo.toUpperCase() === no.toUpperCase())
const asset = computed(() => state.value?.assets.find((a) => a.id.toUpperCase() === p.value.assetId.toUpperCase()))
const showDetails = ref(false)
// Open questions are what a person must decide or check before Apply: shown open,
// and Apply waits for a one-tap "checked" (the tour applies by itself, so it skips this).
const showQs = ref(true)
const acked = ref(false)
watch(
  () => run.plan?.planId,
  () => {
    showQs.value = true
    acked.value = false
  },
)
// Each tour step starts from the short plan, so its target is in view.
watch(
  () => tour.i,
  () => {
    if (tour.active) showDetails.value = false
  },
)
const needsAck = computed(() => status.value === 'draft' && p.value.openQuestions.length > 0 && !acked.value && !tour.active)
// Until the questions are ticked, the Apply slot says why and takes you there:
// the block can sit below the fold, and a dimmed Apply with no reason in view reads as broken.
const qsEl = ref<HTMLElement>()
const ackEl = ref<HTMLInputElement>()
const flash = ref(false)
function reviewChecks() {
  showQs.value = true
  flash.value = false
  requestAnimationFrame(() => {
    qsEl.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    ackEl.value?.focus({ preventScroll: true })
    flash.value = true
    setTimeout(() => (flash.value = false), 1400)
  })
}

// Plan-time role flags go stale when someone switches seats, so recompute
// against the role selected now. The server repeats it on Apply either way.
const PERM_LABEL: Record<Permission, string> = {
  create_work_order: 'create WO',
  add_labor: 'add labor',
  reserve_parts: 'reserve parts',
  request_po: 'request PO',
  approve_po: 'approve PO',
}
const missing = computed(() => {
  const need: Permission[] = []
  if (p.value.workOrder) need.push('create_work_order')
  if (p.value.laborLines.length) need.push('add_labor')
  if (p.value.partReservations.length) need.push('reserve_parts')
  if (p.value.poRequests.length) need.push('request_po')
  const role = state.value?.role
  if (!role || !state.value) return []
  const have = new Set(state.value.roles[role].permissions)
  return need.filter((x) => !have.has(x))
})

const SEV = { block: { chip: 'bad', t: 'Block' }, warn: { chip: 'warn', t: 'Check' }, info: { chip: 'info', t: 'Verified' } } as const
// "Caught: inspection 26 days overdue" reads as the win it is: the word becomes the chip.
const flags = computed(() =>
  check.value.flags
    .map((f, i) => {
      const m = f.short?.match(/^(\w+): (.+)$/)
      const word = m?.[1] ?? SEV[f.severity].t
      const chip = f.severity === 'info' && word === 'Caught' ? 'ok' : SEV[f.severity].chip
      return { ...f, idx: String(i), word, chip, line: m?.[2] ?? f.message }
    })
    .filter((f) => f.code !== 'ROLE_NOT_PERMITTED'),
)

const status = computed(() => run.planStatus)
const applied = computed(() => status.value === 'applied')
const created = computed(() => run.applyResult?.created)
// The payoff, in real numbers from this run only: what got written and how much digging the AI did.
const payoff = computed(() => {
  const c = created.value
  if (!applied.value || !c) return null
  const parts = c.reservations.reduce((n, r) => n + r.qty, 0)
  const bits: string[] = []
  if (parts) bits.push(`${parts} ${parts === 1 ? 'part' : 'parts'} reserved`)
  for (const po of c.purchaseOrders)
    bits.push(`${money(po.totalCents)} order ${po.status === 'pending_review' ? 'sent for manager review' : 'sent to the vendor'}`)
  const lookups = run.steps.filter((s) => s.kind === 'tool').length
  if (lookups) bits.push(`${lookups} record ${lookups === 1 ? 'lookup' : 'lookups'} done for you`)
  return { wo: c.workOrderId, bits }
})
const actor = computed(() => (state.value ? userFor(state.value.role) : undefined))

// Labor tasks carry their flat-rate code in parentheses: pull it into a column.
function splitTask(task: string) {
  const m = task.match(/\s*\((LG-[\d-]+)\)/)
  return m ? { code: m[1], desc: task.replace(m[0], '').trim() } : { code: '', desc: task }
}
const rows = computed(() => {
  const out: {
    kind: string
    qty: string
    code: string
    desc: string
    hrs: string
    amt: number
    chip: string
    st: string
    title?: string
    part?: string
  }[] = []
  for (const l of p.value.laborLines) {
    const t = splitTask(l.task)
    out.push({
      kind: 'Labor',
      qty: '',
      code: t.code,
      desc: t.desc,
      hrs: l.hours.toFixed(1),
      amt: laborCents(l.hours, rate.value),
      chip: applied.value ? 'ok' : 'pending',
      st: applied.value ? 'Added' : 'Draft',
    })
  }
  for (const r of p.value.partReservations) {
    const part = partBy(r.partNo)
    out.push({
      kind: 'Part',
      qty: String(r.qty),
      code: r.partNo,
      desc: part?.description ?? '',
      hrs: '',
      amt: (part?.unitCostCents ?? 0) * r.qty,
      chip: applied.value ? 'ok' : 'pending',
      st: applied.value ? 'Reserved' : 'Reserve',
      title: part ? `Bin ${part.bin} · ${part.qtyOnHand - part.qtyReserved} available` : undefined,
      part: part?.partNo,
    })
  }
  for (const po of p.value.poRequests) {
    const route = check.value.poRouting.find((r) => r.partNo.toUpperCase() === po.partNo.toUpperCase())
    const made = created.value?.purchaseOrders.find((x) => x.partNo.toUpperCase() === po.partNo.toUpperCase())
    const part = partBy(po.partNo)
    const review = route?.route === 'review'
    out.push({
      kind: 'PO',
      qty: String(po.qty),
      code: po.partNo,
      desc: part?.description ?? po.reason,
      hrs: '',
      amt: route?.totalCents ?? po.qty * po.estimatedUnitCostCents,
      chip: made ? (made.status === 'pending_review' ? 'warn' : 'ok') : review ? 'warn' : 'pending',
      st: made ? `${made.id} · ${made.status === 'pending_review' ? 'review' : 'sent'}` : review ? 'Needs review' : 'Auto-submit',
      title: part ? `${part.vendor} · ${part.leadDays}d lead` : undefined,
      part: part?.partNo,
    })
  }
  if (p.value.warrantyClaim)
    out.push({
      kind: 'Warranty',
      qty: '',
      code: '',
      desc: p.value.warrantyClaim.note,
      hrs: '',
      amt: 0,
      chip: applied.value ? 'ok' : 'pending',
      st: applied.value ? 'Filed' : 'Claim',
    })
  return out
})
const est = computed(() => check.value.estimatedCost)
const total = computed(() => est.value.laborCents + est.value.partsCents + est.value.poCents)
const hours = computed(() => p.value.laborLines.reduce((n, l) => n + l.hours, 0))
const core = computed(() => {
  let n = 0
  for (const r of [...p.value.partReservations, ...p.value.poRequests]) n += (partBy(r.partNo)?.coreChargeCents ?? 0) * r.qty
  return n
})
const nothing = computed(() => !p.value.workOrder && !rows.value.length)
// The plan in a few plain lines: what gets opened, worked, used and bought.
const partName = (no: string, fallback: string) => (partBy(no)?.description ?? fallback).split(',')[0].trim()
const plines = computed(() => {
  const out: { icon: string; text: string; amt?: number; chip?: string; tone?: string }[] = []
  const c = created.value
  if (p.value.workOrder) out.push({ icon: 'clipboard', text: c?.workOrderId ? `Work order ${c.workOrderId}` : 'Open a work order' })
  if (hours.value) out.push({ icon: 'wrench', text: `Labor ${hours.value.toFixed(1)} h`, amt: est.value.laborCents })
  const res = p.value.partReservations
  if (res.length === 1)
    out.push({ icon: 'package', text: `${res[0].qty} × ${partName(res[0].partNo, res[0].partNo)} from stock`, amt: est.value.partsCents })
  else if (res.length)
    out.push({ icon: 'package', text: `${res.reduce((n, r) => n + r.qty, 0)} parts from stock`, amt: est.value.partsCents })
  for (const po of p.value.poRequests) {
    const route = check.value.poRouting.find((r) => r.partNo.toUpperCase() === po.partNo.toUpperCase())
    const made = c?.purchaseOrders.find((x) => x.partNo.toUpperCase() === po.partNo.toUpperCase())
    const review = made ? made.status === 'pending_review' : route?.route === 'review'
    out.push({
      icon: 'cart',
      text: `Order ${po.qty} × ${partName(po.partNo, po.reason)}`,
      amt: route?.totalCents ?? po.qty * po.estimatedUnitCostCents,
      chip: review ? 'Manager review' : made ? 'Sent' : 'To vendor',
      tone: review ? 'warn' : 'plain',
    })
  }
  if (p.value.warrantyClaim) out.push({ icon: 'shieldCheck', text: 'File a warranty claim' })
  return out
})
const replan = computed(() => !!(run.applyResult?.replan && run.prompt))
// On a phone the lines are list rows: a row with a part opens it.
function openLine(part?: string) {
  if (isMobile.value && part) openRef({ kind: 'part', id: part })
}
function newRequest() {
  clearRun()
  composer.value = ''
}
const PRIO: Record<string, string> = { safety: 'bad', high: 'warn', normal: '', low: '' }
</script>

<template>
  <div class="panel plan" :class="[status, { pfocus: planFocus }]" data-tour="plan">
    <div class="panel-h">
      <span>Plan</span>
      <span class="chip" :class="{ draft: 'pending', applied: 'ok', blocked: 'bad', discarded: 'plain' }[status]">
        {{ { draft: 'Draft', applied: 'Approved', blocked: 'Blocked', discarded: 'Discarded' }[status] }}
      </span>
      <span class="sp" />
      <button
        class="btn sm ghost dbtn"
        type="button"
        data-tour="details-btn"
        :aria-expanded="showDetails"
        @click="showDetails = !showDetails"
      >
        {{ showDetails ? 'Hide details' : 'Details' }}
      </button>
    </div>

    <div class="hero">
      <span class="uic"><Icon :name="unitIcon(asset?.type)" :size="22" /></span>
      <div class="hl">
        <div class="unit">
          <EntityLink :id="asset?.id ?? p.assetId" class="mono" kind="asset" /><span
            v-if="p.workOrder && PRIO[p.workOrder.priority]"
            class="chip"
            :class="PRIO[p.workOrder.priority]"
            >{{ humanize(p.workOrder.priority) }}</span
          >
        </div>
        <div class="title">{{ p.workOrder?.title ?? 'No repair needed' }}</div>
      </div>
      <div v-if="total" class="total">
        <span class="big">{{ money(total) }}</span><span class="tl">{{ hours ? `${hours.toFixed(1)} h labor` : 'Total' }}</span>
      </div>
    </div>
    <ul v-if="plines.length" class="plines">
      <li v-for="(l, i) in plines" :key="i" :class="l.tone">
        <Icon :name="l.icon" :size="16" class="li" /><span class="lt">{{ l.text }}</span
        ><span
          v-if="l.chip"
          class="chip"
          :class="l.tone"
          :title="l.tone === 'warn' ? `Over ${money(threshold)}: a second manager approves` : undefined"
          >{{ l.chip }}</span
        ><span class="la">{{ l.amt ? money(l.amt) : '' }}</span>
      </li>
    </ul>
    <div v-else-if="nothing" class="empty">No writes proposed.</div>

    <div v-if="flags.length" class="flags" data-tour="flags">
      <div
        v-for="(f, i) in flags"
        :key="i"
        class="flag click"
        :class="{ on: isOpen({ kind: 'flag', id: f.idx }) }"
        :data-ref="`flag:${f.idx}`"
        tabindex="0"
        role="button"
        @click="openRef({ kind: 'flag', id: f.idx })"
        @keydown.enter.self="openRef({ kind: 'flag', id: f.idx })"
      >
        <span class="chip" :class="f.chip">{{ f.word }}</span>
        <span class="fmsg"
          >{{ f.line
          }}<span v-if="!f.short && (f.claimed || f.expected)" class="dim">
            · plan: {{ f.claimed ?? '—' }} · records: {{ f.expected ?? '—' }}</span
          ></span
        >
        <Help v-if="i === 0" label="About guardrail flags" @click.stop
          >Code, not the model, recomputes inspections, warranty, stock, fitment and PO routing from the records and flags any claim that
          disagrees. Block flags stop Apply.</Help
        >
      </div>
    </div>

    <div v-if="showDetails" class="details" data-tour="details">
      <div v-if="rows.length" class="tbl-wrap">
        <table class="tbl lines list">
          <thead>
            <tr>
              <th>Type</th>
              <th class="num">Qty</th>
              <th>Code / Part #</th>
              <th>Description</th>
              <th class="num hide-sm">Hrs</th>
              <th class="num">Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(r, i) in rows"
              :key="i"
              :class="[r.chip, { click: isMobile && r.part }]"
              :tabindex="isMobile && r.part ? 0 : undefined"
              @click="openLine(r.part)"
            >
              <td class="mcell">
                <div class="ml1">
                  <span class="mid">{{ r.code || r.kind }}</span><span class="mt">{{ r.desc }}</span
                  ><span class="mr">{{ r.amt ? money(r.amt) : '' }}</span>
                </div>
                <div class="ml2">
                  <span class="chip" :class="r.chip">{{ r.st }}</span><span
                    >{{ r.kind }}<template v-if="r.qty"> · qty {{ r.qty }}</template
                    ><template v-if="r.hrs"> · {{ r.hrs }} h</template></span
                  >
                </div>
              </td>
              <td class="muted">{{ r.kind }}</td>
              <td class="num">{{ r.qty }}</td>
              <td class="mono nowrap">
                <EntityLink v-if="r.kind !== 'Labor' && r.code" :id="partBy(r.code)?.partNo ?? r.code" kind="part" /><template v-else>{{
                  r.code
                }}</template>
              </td>
              <td class="clip" :title="r.title ?? r.desc">{{ r.desc }}</td>
              <td class="num hide-sm">{{ r.hrs }}</td>
              <td class="num">{{ r.amt ? money(r.amt) : '' }}</td>
              <td>
                <span class="chip" :class="r.chip">{{ r.st }}</span>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td class="mcell">
                <div class="ml1">
                  <span class="mt muted"
                    >Total<template v-if="hours"> · {{ hours.toFixed(1) }} h</template></span
                  ><span class="mr strong">{{ money(total) }}</span>
                </div>
                <div class="ml2">
                  <span>Labor {{ money(est.laborCents) }} · Parts {{ money(est.partsCents) }} · PO {{ money(est.poCents) }}</span
                  ><span class="mr">PO review over {{ money(threshold) }}</span>
                </div>
              </td>
              <td colspan="2" class="muted">Total</td>
              <td colspan="2" class="dim tsplit">
                Labor {{ money(est.laborCents) }} · Parts {{ money(est.partsCents) }} · PO {{ money(est.poCents)
                }}<template v-if="core"> · Core {{ money(core) }}</template>
              </td>
              <td class="num hide-sm">{{ hours.toFixed(1) }}</td>
              <td class="num strong">{{ money(total) }}</td>
              <td>
                <span class="dim" :title="`POs over ${money(threshold)} wait for a person`">Review &gt; {{ money(threshold) }}</span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div class="head">
        <dl class="kv">
          <div v-if="p.workOrder">
            <dt>System</dt>
            <dd>{{ humanize(p.workOrder.system) }} <EntityLink :id="vmrsCode(p.workOrder.system)" class="mono" kind="vmrs" /></dd>
          </div>
          <div v-if="asset">
            <dt>Unit</dt>
            <dd>{{ asset.year }} {{ asset.make }} {{ asset.model }}</dd>
          </div>
          <div v-if="asset">
            <dt>Charge to</dt>
            <dd>{{ asset.department }}</dd>
          </div>
          <div>
            <dt>Plan</dt>
            <dd><EntityLink :id="run.plan!.planId" class="mono" kind="plan" /></dd>
          </div>
        </dl>
        <p class="sum"><Linkify :text="p.summary" /></p>
        <p v-if="p.workOrder?.notes" class="sum notes"><Linkify :text="p.workOrder.notes" /></p>
      </div>
    </div>

    <div v-if="p.openQuestions.length" ref="qsEl" class="qs" :class="{ acked: acked || status !== 'draft', flash }">
      <button class="qbtn" type="button" :aria-expanded="showQs" @click="showQs = !showQs">
        <Icon name="alert" :size="13" class="qi" />Check before applying <span class="count">{{ p.openQuestions.length }}</span>
        <Icon :name="showQs ? 'chevronDown' : 'chevron'" :size="13" class="qchev" />
      </button>
      <ol v-if="showQs">
        <li v-for="(q, i) in p.openQuestions" :key="i"><Linkify :text="q" /></li>
      </ol>
      <label v-if="status === 'draft' && !tour.active" class="ack"
        ><input ref="ackEl" v-model="acked" type="checkbox" />I've checked these</label
      >
    </div>

    <div v-if="status === 'blocked' && run.applyResult" class="refused" data-tour="refused">
      <span class="chip bad">Blocked at apply</span>
      <span>{{ run.applyResult.blockedReasons[0] }}</span>
      <Help label="Why re-check at apply?" left
        >Apply re-runs every check against the role clicking it and the records right now. A plan drafted under one seat can't be applied
        from another, and a plan whose records changed since drafting must be re-planned.</Help
      >
    </div>
    <div v-if="payoff" class="payoff" data-tour="payoff" role="status">
      <span class="chip ok">Done</span>
      <span v-if="payoff.wo" class="pi">Work order <EntityLink :id="payoff.wo" kind="wo" class="mono" /> opened</span>
      <span v-for="(b, i) in payoff.bits" :key="i" class="pi">{{ b }}</span>
    </div>
    <div class="foot abar" data-tour="apply">
      <template v-if="applied && created">
        <span class="sp" />
        <button class="btn sm" type="button" @click="go('/work-orders')">{{ isMobile ? 'Orders' : 'Work orders' }}</button>
        <button class="btn sm" type="button" @click="go('/review')">Audit</button>
        <button v-if="isMobile" class="btn primary newreq" type="button" @click="newRequest">New request</button>
      </template>
      <template v-else-if="status === 'discarded'">
        <span class="dim note">Discarded · nothing written</span>
        <button v-if="isMobile" class="btn primary newreq" type="button" @click="newRequest">New request</button>
      </template>
      <template v-else>
        <span class="note">
          <span class="who">
            <span class="dim">As</span> {{ actor?.name }} <span class="dim">· {{ state ? roleLabel(state.role) : '' }}</span>
          </span>
          <span v-if="missing.length" class="chip bad" :title="`Missing: ${missing.map((m) => PERM_LABEL[m]).join(', ')}`"
            >No {{ PERM_LABEL[missing[0]] }}</span
          >
        </span>
        <span class="sp" />
        <button class="btn" type="button" :disabled="run.applying" @click="discardCurrentPlan">Discard</button>
        <button v-if="needsAck" class="btn primary review" type="button" @click="reviewChecks">
          <Icon name="alert" :size="14" />Review {{ p.openQuestions.length }} {{ p.openQuestions.length === 1 ? 'check' : 'checks' }}
        </button>
        <button
          v-else
          class="btn apply"
          :class="{ primary: !replan }"
          type="button"
          :disabled="run.applying || nothing"
          @click="applyCurrentPlan"
        >
          <Icon name="check" :size="16" />Approve
        </button>
        <button v-if="replan" class="btn primary replan" type="button" @click="startRun(run.prompt!)">Re-plan</button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.plan .panel-h .sp {
  flex: 1;
}
.id {
  font-size: 11px;
}
.head {
  padding: 10px 12px;
  border-top: 1px solid var(--line);
}
.title {
  font-weight: 600;
  font-size: 14px;
}
.kv {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  margin: 6px 0 6px;
}
.kv > div {
  display: flex;
  gap: 6px;
  align-items: center;
}
.kv dt {
  color: var(--text-3);
  font-size: 12px;
}
.kv dd {
  margin: 0;
}
.sum {
  margin: 0;
  color: var(--text-2);
  font-size: 12.5px;
}
.notes {
  margin-top: 6px;
}
.qbtn {
  background: none;
  border: 0;
  padding: 0;
  color: var(--text-3);
  font-size: 11px;
  cursor: pointer;
  text-decoration: underline;
}
.qbtn {
  text-decoration: none;
  font-size: 12px;
  color: var(--text-2);
}
.dbtn {
  color: var(--text-3);
}
.hero {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 14px 10px;
}
.uic {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--surface-2);
  color: var(--accent);
}
.hl {
  flex: 1;
  min-width: 0;
}
.unit {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.hero .title {
  font-size: 17px;
  line-height: 1.3;
  margin-top: 2px;
}
.total {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}
.big {
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}
.tl {
  font-size: 12px;
  color: var(--text-3);
}
.plines {
  list-style: none;
  margin: 0;
  padding: 0 14px 10px;
  display: flex;
  flex-direction: column;
}
.plines li {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  border-top: 1px solid var(--line);
  font-size: 14px;
}
.plines .li {
  color: var(--text-3);
  flex: none;
}
.plines .lt {
  flex: 1;
  min-width: 0;
}
.plines .la {
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}
.details {
  border-top: 1px solid var(--line);
}
.apply {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 140px;
  height: 40px;
  font-size: 15px;
  font-weight: 600;
}
.flags {
  padding: 6px 12px;
  border-bottom: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.flag {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12.5px;
  margin: 0 -6px;
  padding: 3px 6px;
  border-radius: 3px;
  cursor: pointer;
}
.flag:hover,
.flag.on {
  background: var(--hover);
}
.flag .chip {
  margin-top: 1px;
  min-width: 62px;
}
.fmsg {
  flex: 1;
  min-width: 0;
}
.lines tbody tr.pending td {
  color: var(--text-2);
}
.lines tbody tr.pending td:first-child,
.lines tbody tr.pending td.mcell + td {
  box-shadow: inset 2px 0 0 var(--line-2);
}
.lines tbody tr.ok td:first-child,
.lines tbody tr.ok td.mcell + td {
  box-shadow: inset 2px 0 0 var(--ok);
}
.lines tbody tr.warn td:first-child,
.lines tbody tr.warn td.mcell + td {
  box-shadow: inset 2px 0 0 var(--warn);
}
.lines tfoot td {
  border-top: 1px solid var(--line-2);
  padding: 6px 10px;
}
.tsplit {
  font-size: 11.5px;
}
.strong {
  font-weight: 600;
}
.qs {
  padding: 6px 12px 8px 10px;
  border-top: 1px solid var(--line);
  border-left: 2px solid var(--warn);
  background: color-mix(in srgb, var(--warn) 5%, transparent);
}
/* The tour's Plan step keeps the warning row but not the list, so Apply stays in view. */
.pfocus .qs ol {
  display: none;
}
/* In the tour the table is for reading: its links would open a drawer under the overlay. */
.pfocus .details :deep(a),
.pfocus .details :deep(button),
.pfocus .details tr {
  pointer-events: none;
}
.qs.flash {
  animation: qflash 1.4s ease-out;
}
@keyframes qflash {
  0%,
  30% {
    background: color-mix(in srgb, var(--warn) 22%, transparent);
  }
}
.btn.primary.review {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: color-mix(in srgb, var(--warn) 16%, transparent);
  border-color: var(--warn);
  color: var(--warn);
}
.qs.acked {
  border-left-color: var(--line-2);
  background: none;
}
.qs .qbtn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: var(--text);
}
.qs .qi {
  color: var(--warn);
}
.qs.acked .qi {
  color: var(--text-3);
}
.qs .qchev {
  color: var(--text-3);
}
.ack {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--text-2);
  cursor: pointer;
}
.ack input {
  accent-color: var(--accent);
  cursor: pointer;
}
.qs ol {
  margin: 6px 0 2px;
  padding-left: 18px;
  color: var(--text-2);
  font-size: 12.5px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.foot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--line);
  flex-wrap: wrap;
}
.foot .sp {
  flex: 1;
}
.note {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.who {
  font-size: 12.5px;
}
.refused {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid rgba(224, 96, 90, 0.35);
  background: rgba(224, 96, 90, 0.06);
  font-size: 12.5px;
  flex-wrap: wrap;
}
.payoff {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  row-gap: 4px;
  padding: 8px 12px;
  border-top: 1px solid rgba(79, 181, 122, 0.35);
  background: rgba(79, 181, 122, 0.07);
  font-size: 12.5px;
}
.payoff .chip {
  margin-right: 8px;
}
/* each item stays whole; the dot rides at the end of an item so no line starts with one */
.pi {
  white-space: nowrap;
}
.pi:not(:last-child)::after {
  content: '·';
  margin: 0 6px;
  color: var(--text-3);
}
.plan.applied {
  border-color: rgba(79, 181, 122, 0.35);
}
.plan.blocked {
  border-color: rgba(224, 96, 90, 0.4);
}
.plan.discarded {
  opacity: 0.65;
}
@media (max-width: 760px) {
  /* the plan fills the screen; its actions sit in the bottom bar */
  .plan {
    flex: 1 0 auto;
    display: flex;
    flex-direction: column;
    border-width: 0;
    border-radius: 0;
  }
  .plan > * {
    flex: none;
  }
  .plan > .foot {
    margin-top: auto;
  }
  .plan.discarded {
    opacity: 1;
  }
  .plan.discarded > :not(.foot) {
    opacity: 0.65;
  }
  .id {
    font-size: 13px;
  }
  .title {
    font-size: 16px;
  }
  .sum,
  .qs ol {
    font-size: 14px;
  }
  .head {
    padding: 12px 16px;
  }
  .flags,
  .qs,
  .refused,
  .payoff {
    padding-left: 16px;
    padding-right: 16px;
  }
  .flags {
    gap: 0;
  }
  .ack {
    min-height: 44px;
    font-size: 14px;
  }
  .ack input {
    width: 20px;
    height: 20px;
  }
  .flag {
    min-height: 44px;
    align-items: center;
    font-size: 14px;
    margin: 0 -8px;
    padding: 6px 8px;
  }
  .flag:active {
    background: var(--surface-2);
  }
  .qbtn {
    min-height: 44px;
    min-width: 44px;
    font-size: 13px;
    text-align: left;
  }
  .refused,
  .who {
    font-size: 14px;
  }
  .lines tbody tr.pending td.mcell {
    color: var(--text);
  }
  .lines tfoot td.mcell {
    padding: 10px 16px;
    font-size: 14px;
  }
  .lines tfoot .mr.strong {
    font-size: 16px;
  }
  .hide-sm {
    display: none;
  }
  .lines .clip {
    max-width: 120px;
  }
  .tsplit {
    display: none;
  }
  .hero {
    padding: 14px 16px 10px;
  }
  .plines {
    padding: 0 16px 8px;
  }
  .plines li {
    min-height: 44px;
    font-size: 15px;
  }
  .dbtn {
    min-height: 44px;
  }
  .abar .apply {
    flex: 1;
    height: 48px;
    font-size: 16px;
  }
  .abar .review {
    flex: 1;
    height: 48px;
  }
  /* tour on a phone: hero, lines, the caught flag and Approve fit above the callout */
  .pfocus .hero {
    padding-top: 10px;
    padding-bottom: 4px;
  }
  .pfocus .plines li {
    min-height: 34px;
    font-size: 14px;
  }
  .pfocus .flags {
    padding-top: 6px;
    padding-bottom: 6px;
  }
  .pfocus .qs ol,
  .pfocus .foot .note {
    display: none;
  }
}
</style>
