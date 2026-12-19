<script setup lang="ts">
import { computed } from 'vue'
import { state, run, roleLabel } from '../../lib/api'
import { findPlan } from '../../lib/entities'
import { humanize, time } from '../../lib/format'
import EntityLink from '../EntityLink.vue'
import Linkify from '../Linkify.vue'

const props = defineProps<{ id: string }>()
const p = computed(() => findPlan(props.id) ?? (run.plan?.planId === props.id ? { planId: props.id, status: run.planStatus, assetId: run.plan.plan.assetId, createdAt: '', summary: run.plan.plan.summary } : null)!)
const audit = computed(() => (state.value?.audit ?? []).filter((a) => a.planId === props.id).slice().reverse())
const wos = computed(() => (state.value?.workOrders ?? []).filter((w) => w.planId === props.id))
const pos = computed(() => (state.value?.purchaseOrders ?? []).filter((x) => x.planId === props.id))
const CH: Record<string, string> = { draft: 'pending', applied: 'ok', blocked: 'bad', discarded: 'plain' }
</script>

<template>
  <div class="det">
    <div class="dhead">
      <div class="dtitle"><span class="mono">{{ p.planId }}</span><span class="chip" :class="CH[p.status]">{{ humanize(p.status) }}</span></div>
      <dl class="kv"><dt>Asset</dt><dd><EntityLink kind="asset" :id="p.assetId" class="mono" /></dd><template v-if="p.createdAt"><dt>Drafted</dt><dd class="mono">{{ time(p.createdAt) }}</dd></template></dl>
      <p class="prose muted"><Linkify :text="p.summary" /></p>
    </div>
    <div v-if="wos.length || pos.length" class="dsec">
      <div class="label">Wrote</div>
      <div class="li wrap"><EntityLink v-for="w in wos" :key="w.id" kind="wo" :id="w.id" class="mono" /><EntityLink v-for="x in pos" :key="x.id" kind="po" :id="x.id" class="mono" /></div>
    </div>
    <div class="dsec">
      <div class="label">Audit <span class="count">{{ audit.length }}</span></div>
      <div v-for="e in audit" :key="e.id" class="li lft"><span class="mono dim nowrap">{{ time(e.at) }}</span><span class="clip1">{{ humanize(e.action) }} · <EntityLink kind="tech" :id="e.actor" /> <span class="dim">{{ roleLabel(e.role) }}</span></span></div>
      <div v-if="!audit.length" class="dim">None</div>
    </div>
  </div>
</template>
