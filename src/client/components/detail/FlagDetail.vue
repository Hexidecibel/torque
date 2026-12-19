<script setup lang="ts">
import { computed } from 'vue'
import { run } from '../../lib/api'
import { linkify } from '../../lib/entities'
import EntityLink from '../EntityLink.vue'
import Linkify from '../Linkify.vue'

const props = defineProps<{ id: string }>()
const f = computed(() => run.plan!.check.flags[Number(props.id)])
const RULE: Record<string, string> = {
  UNKNOWN_ASSET: 'The asset must exist in the records.',
  MISSED_OVERDUE_INSPECTION: 'Overdue inspections are recomputed from the last date and interval. The plan must name every one.',
  OVERDUE_INSPECTION: 'An inspection is past due. Shown for the approver.',
  WRONG_INSPECTION_CLAIM: 'The plan may not call an inspection overdue unless the records agree.',
  WARRANTY_CLAIM_MISMATCH: 'Warranty is recomputed from plan, expiry date and mileage.',
  INVALID_WARRANTY_CLAIM: 'A warranty claim needs active coverage for that system.',
  WARRANTY_NOT_USED: 'Active coverage for this system, but no claim in the plan.',
  UNKNOWN_PART: 'Every part number must be in the catalog.',
  PART_DOES_NOT_FIT: 'The part must list this asset type in its fitment.',
  INSUFFICIENT_STOCK: "A reservation can't exceed on-hand minus reserved.",
  PO_NEEDS_REVIEW: 'POs over the limit, priced from the catalog, wait for a fleet manager.',
  PO_COST_MISMATCH: "The model's cost estimate must match the catalog.",
  PO_FOR_IN_STOCK: 'Buying a part that is in stock is usually a mistake.',
  ROLE_NOT_PERMITTED: 'The role clicking Apply needs every permission the plan uses.',
}
const SEV = {
  block: ['bad', 'Block', 'Stops Apply'],
  warn: ['warn', 'Check', 'Apply allowed; a person should look'],
  info: ['info', 'Verified', 'For the record'],
} as const
const records = computed(() => {
  const refs = linkify(f.value.message)
    .filter((t) => t.ref)
    .map((t) => t.ref!)
  const asset = run.plan!.plan.assetId
  if (!refs.some((r) => r.kind === 'asset')) refs.unshift({ kind: 'asset', id: asset })
  return refs.filter((r, i) => refs.findIndex((x) => x.kind === r.kind && x.id === r.id) === i)
})
</script>

<template>
  <div class="det">
    <div class="dhead">
      <div class="dtitle">
        <span class="chip" :class="SEV[f.severity][0]">{{ SEV[f.severity][1] }}</span><span class="mono">{{ f.code }}</span>
      </div>
      <div class="dim">{{ SEV[f.severity][2] }}</div>
    </div>
    <div class="dsec">
      <div class="label">Rule</div>
      <div>{{ RULE[f.code] ?? 'Checked in code against the records.' }}</div>
    </div>
    <div class="dsec">
      <div class="label">Checked</div>
      <div class="li">
        <template v-for="r in records" :key="r.kind + r.id"><EntityLink :id="r.id" :kind="r.kind" class="mono" /></template>
      </div>
    </div>
    <div class="dsec">
      <div class="label">Why it fired</div>
      <div><Linkify :text="f.message" /></div>
      <dl v-if="f.claimed || f.expected" class="kv">
        <dt>Plan said</dt>
        <dd class="mono">{{ f.claimed ?? '—' }}</dd>
        <dt>Records</dt>
        <dd class="mono">{{ f.expected ?? '—' }}</dd>
      </dl>
    </div>
  </div>
</template>
