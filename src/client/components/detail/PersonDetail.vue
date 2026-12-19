<script setup lang="ts">
import { computed } from 'vue'
import { state, roleLabel } from '../../lib/api'
import { people } from '../../lib/entities'
import { humanize, shortDate, time } from '../../lib/format'
import EntityLink from '../EntityLink.vue'

const props = defineProps<{ id: string }>()
const who = computed(() => people().find((p) => p.name === props.id)!)
const user = computed(() => state.value?.users.find((u) => u.name === props.id))
const perms = computed(() => (user.value && state.value ? state.value.roles[user.value.role].permissions : []))
const wos = computed(() => (state.value?.workOrders ?? []).filter((w) => w.tech === props.id || w.createdBy === props.id))
const audit = computed(() => (state.value?.audit ?? []).filter((a) => a.actor === props.id))
</script>

<template>
  <div class="det">
    <div class="dhead">
      <div class="dtitle">{{ who.name }}</div>
      <div class="muted">{{ who.role }}</div>
      <div v-if="perms.length" class="li wrap">
        <span v-for="p in perms" :key="p" class="chip plain">{{ humanize(p) }}</span>
      </div>
    </div>
    <div class="dsec">
      <div class="label">
        Work orders <span class="count">{{ wos.length }}</span>
      </div>
      <div v-for="w in wos" :key="w.id" class="li">
        <EntityLink :id="w.id" kind="wo" class="mono nowrap" /><EntityLink :id="w.assetId" kind="asset" class="mono" /><span
          class="muted clip1"
          >{{ w.summary }}</span
        ><span class="dim nowrap">{{ shortDate(w.opened) }}</span>
      </div>
      <div v-if="!wos.length" class="dim">None</div>
    </div>
    <div class="dsec">
      <div class="label">
        Activity <span class="count">{{ audit.length }}</span>
      </div>
      <div v-for="e in audit" :key="e.id" class="li">
        <span class="mono dim nowrap">{{ time(e.at) }}</span><span class="clip1"
          >{{ humanize(e.action) }} <span class="dim">· {{ roleLabel(e.role) }}</span></span
        ><EntityLink v-if="e.planId" :id="e.planId" kind="plan" class="mono" />
      </div>
      <div v-if="!audit.length" class="dim">Nothing this session</div>
    </div>
  </div>
</template>
