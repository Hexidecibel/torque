<script setup lang="ts">
// The one way an id becomes clickable. Inside a detail it stacks; elsewhere it
// opens a new detail. A real href keeps middle-click and copy-link working.
import { computed, inject } from 'vue'
import { openRef, refPath, type ERef, type Kind } from '../lib/router'
import { exists } from '../lib/entities'

const props = defineProps<{ kind: Kind; id: string; text?: string }>()
const inDetail = inject('inDetail', false)
const r = computed<ERef>(() => ({ kind: props.kind, id: props.id }))
const ok = computed(() => exists(r.value))
function click(e: MouseEvent) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
  e.preventDefault()
  e.stopPropagation()
  openRef(r.value, inDetail ? 'push' : 'new')
}
</script>

<template>
  <a v-if="ok" class="elink" :href="refPath(r)" @click="click"
    ><slot>{{ text ?? id }}</slot></a
  >
  <span v-else
    ><slot>{{ text ?? id }}</slot></span
  >
</template>
