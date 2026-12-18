<script setup lang="ts">
// A small "?" that opens a one-paragraph popover. Help on demand only.
import { onBeforeUnmount, ref } from 'vue'
const props = defineProps<{ label: string; left?: boolean }>()
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const id = `h${Math.random().toString(36).slice(2, 8)}`
function outside(e: Event) {
  if (root.value && !root.value.contains(e.target as Node)) close()
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}
function close() {
  open.value = false
  document.removeEventListener('pointerdown', outside)
  document.removeEventListener('keydown', key)
}
function toggle() {
  if (open.value) return close()
  open.value = true
  document.addEventListener('pointerdown', outside)
  document.addEventListener('keydown', key)
}
onBeforeUnmount(close)
void props
</script>

<template>
  <span ref="root" class="help">
    <button type="button" :aria-label="label" :title="label" :aria-expanded="open" :aria-controls="id" @click.stop="toggle">?</button>
    <span v-if="open" :id="id" class="pop" :class="{ left }" role="note"><slot /></span>
  </span>
</template>
