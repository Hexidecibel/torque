<script setup lang="ts">
import { computed } from 'vue'
import { state, roleLabel } from '../../lib/api'
import { findWo, findPart, findAsset } from '../../lib/entities'
import { humanize, money, date, time } from '../../lib/format'
import { laborCents } from '../../../shared/money'
import { vmrsCode } from '../../../shared/vmrs'
import EntityLink from '../EntityLink.vue'
import { openRef, isMobile } from '../../lib/router'
import Linkify from '../Linkify.vue'

const props = defineProps<{ id: string }>()
const w = computed(() => findWo(props.id)!)
const asset = computed(() => findAsset(w.value.assetId))
const rate = computed(() => state.value?.org.laborRateCents ?? 0)
const SOURCE: Record<string, string> = {
  dvir: 'DVIR defect',
  pm: 'Scheduled PM',
  inspection: 'Inspection finding',
  road_call: 'Road call',
  tech_found: 'Found by tech',
  driver_report: 'Driver report',
  plan: 'Agent plan',
}
const labor = computed(() =>
  w.value.laborLines?.length
    ? w.value.laborLines
    : w.value.laborHours
      ? [{ task: humanize(w.value.system), hours: w.value.laborHours }]
      : [],
)
const parts = computed(() => w.value.parts.map((p) => ({ ...p, part: findPart(p.partNo) })))
const total = computed(
  () =>
    labor.value.reduce((n, l) => n + laborCents(l.hours, rate.value), 0) +
    parts.value.reduce((n, p) => n + (p.part?.unitCostCents ?? 0) * p.qty, 0) +
    (w.value.sublet?.costCents ?? 0),
)
const audit = computed(() =>
  (state.value?.audit ?? [])
    .filter((a) => (w.value.planId && a.planId === w.value.planId) || a.detail.includes(w.value.id))
    .slice()
    .reverse(),
)
const timeline = computed(() => {
  const out: { at: string; what: string; who?: string; plan?: string }[] = []
  if (w.value.planId) {
    out.push({ at: date(w.value.opened), what: 'Drafted by agent plan', plan: w.value.planId })
    const applied = audit.value.find((a) => a.action === 'plan_applied')
    out.push({ at: applied ? time(applied.at) : date(w.value.opened), what: 'Approved and applied by', who: w.value.createdBy })
  } else out.push({ at: date(w.value.opened), what: `Opened · ${SOURCE[w.value.source ?? ''] ?? 'manual'}` })
  if (w.value.closed) out.push({ at: date(w.value.closed), what: 'Closed', who: w.value.tech })
  return out
})
const chip = (s: string) => (s === 'open' || s === 'in_progress' ? 'info' : s === 'waiting_parts' || s === 'sublet' ? 'warn' : 'plain')
</script>

<template>
  <div class="det">
    <div class="dhead">
      <div class="dtitle">
        <span class="mono">{{ w.id }}</span><span class="chip" :class="chip(w.status)">{{ humanize(w.status) }}</span
        ><span v-if="w.priority" class="chip plain">{{ humanize(w.priority) }}</span>
      </div>
      <div>{{ w.summary }}</div>
      <dl class="kv">
        <dt>Asset</dt>
        <dd>
          <EntityLink :id="w.assetId" kind="asset" class="mono" /><span v-if="asset" class="dim">{{
            ` ${asset.year} ${asset.make} ${asset.model}`
          }}</span>
        </dd>
        <dt>VMRS</dt>
        <dd>
          <EntityLink :id="w.vmrs ?? vmrsCode(w.system)" kind="vmrs" class="mono" /> <span class="dim">{{ humanize(w.system) }}</span>
        </dd>
        <dt>Tech</dt>
        <dd><EntityLink v-if="w.tech" :id="w.tech" kind="tech" /><span v-else class="dim">Unassigned</span></dd>
        <template v-if="w.chargeTo"
          ><dt>Charge to</dt>
          <dd>{{ w.chargeTo }}</dd></template
        >
        <template v-if="w.downtimeDays"
          ><dt>Downtime</dt>
          <dd>{{ w.downtimeDays }}d</dd></template
        >
      </dl>
    </div>

    <dl class="ccc">
      <dt>Complaint</dt>
      <dd><Linkify :text="w.complaint ?? '—'" /></dd>
      <dt>Cause</dt>
      <dd><Linkify :text="w.cause ?? '—'" /></dd>
      <dt>Correction</dt>
      <dd><Linkify :text="w.correction ?? '—'" /></dd>
    </dl>

    <table class="tbl list">
      <thead>
        <tr>
          <th>Line</th>
          <th>Description</th>
          <th class="num">Qty/Hrs</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(l, i) in labor" :key="`l${i}`">
          <td class="mcell">
            <div class="ml1">
              <span class="mt">{{ l.task }}</span><span class="mr">{{ money(laborCents(l.hours, rate)) }}</span>
            </div>
            <div class="ml2">Labor · {{ l.hours.toFixed(1) }} h</div>
          </td>
          <td class="muted">Labor</td>
          <td class="clip">{{ l.task }}</td>
          <td class="num">{{ l.hours.toFixed(1) }}</td>
          <td class="num">{{ money(laborCents(l.hours, rate)) }}</td>
        </tr>
        <tr
          v-for="p in parts"
          :key="p.partNo"
          :class="{ click: isMobile }"
          :tabindex="isMobile ? 0 : undefined"
          @click="isMobile && openRef({ kind: 'part', id: p.partNo }, 'push')"
        >
          <td class="mcell">
            <div class="ml1">
              <span class="mid">{{ p.partNo }}</span><span class="mt">{{ p.part?.description }}</span
              ><span class="mr">{{ money((p.part?.unitCostCents ?? 0) * p.qty) }}</span>
            </div>
            <div class="ml2">Part · qty {{ p.qty }}</div>
          </td>
          <td class="nowrap"><EntityLink :id="p.partNo" kind="part" class="mono" /></td>
          <td class="clip">{{ p.part?.description }}</td>
          <td class="num">{{ p.qty }}</td>
          <td class="num">{{ money((p.part?.unitCostCents ?? 0) * p.qty) }}</td>
        </tr>
        <tr v-if="w.sublet">
          <td class="mcell">
            <div class="ml1">
              <span class="mt">{{ w.sublet.vendor }}</span><span class="mr">{{ money(w.sublet.costCents) }}</span>
            </div>
            <div class="ml2">Sublet · {{ w.sublet.description }}</div>
          </td>
          <td class="muted">Sublet</td>
          <td class="clip">{{ w.sublet.vendor }} · {{ w.sublet.description }}</td>
          <td />
          <td class="num">{{ money(w.sublet.costCents) }}</td>
        </tr>
        <tr v-if="!labor.length && !parts.length && !w.sublet">
          <td class="mcell dim">No lines</td>
          <td colspan="4" class="dim">No lines</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td class="mcell">
            <div class="ml1">
              <span class="mt muted">Total</span><span class="mr strong">{{ money(total) }}</span>
            </div>
          </td>
          <td colspan="3" class="muted">Total</td>
          <td class="num strong">{{ money(total) }}</td>
        </tr>
      </tfoot>
    </table>

    <div class="dsec">
      <div class="label">Timeline</div>
      <ol class="tl">
        <li v-for="(t, i) in timeline" :key="i">
          <span class="dim mono">{{ t.at }}</span><span
            >{{ t.what }} <EntityLink v-if="t.plan" :id="t.plan" kind="plan" class="mono" /><EntityLink
              v-if="t.who"
              :id="t.who"
              kind="tech"
          /></span>
        </li>
      </ol>
    </div>
    <div v-if="audit.length" class="dsec">
      <div class="label">
        Audit <span class="count">{{ audit.length }}</span>
      </div>
      <div v-for="e in audit" :key="e.id" class="li lft">
        <span class="mono dim nowrap">{{ time(e.at) }}</span><span class="clip1"
          ><b class="wt">{{ humanize(e.action) }}</b> · <EntityLink :id="e.actor" kind="tech" />
          <span class="dim"> · {{ roleLabel(e.role) }}</span></span
        >
      </div>
    </div>
  </div>
</template>
