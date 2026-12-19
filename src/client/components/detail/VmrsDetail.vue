<script setup lang="ts">
import { computed } from 'vue'
import { state } from '../../lib/api'
import { vmrsLabel, vmrsSystems } from '../../lib/entities'
import { humanize, shortDate } from '../../lib/format'
import { vmrsCode } from '../../../shared/vmrs'
import EntityLink from '../EntityLink.vue'

const props = defineProps<{ id: string }>()
const systems = computed(() => vmrsSystems(props.id))
const wos = computed(() => (state.value?.workOrders ?? []).filter((w) => (w.vmrs ?? vmrsCode(w.system)) === props.id))
const parts = computed(() => (state.value?.parts ?? []).filter((p) => (p.vmrs ?? vmrsCode(p.system)) === props.id))
</script>

<template>
  <div class="det">
    <div class="dhead">
      <div class="dtitle">
        <span class="mono">{{ id }}</span>{{ vmrsLabel(id) }}
      </div>
      <div class="dim">VMRS system code · {{ systems.map(humanize).join(', ') }}</div>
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
        Parts <span class="count">{{ parts.length }}</span>
      </div>
      <div v-for="p in parts" :key="p.partNo" class="li">
        <EntityLink :id="p.partNo" kind="part" class="mono nowrap" /><span class="muted clip1">{{ p.description }}</span
        ><span class="dim">{{ p.available }} avail</span>
      </div>
      <div v-if="!parts.length" class="dim">None</div>
    </div>
  </div>
</template>
