<script setup lang="ts">
// A small "?" that opens a one-paragraph popover: after 300ms of hover, on
// keyboard focus, or pinned open by a click. Help on demand only.
import { onBeforeUnmount, ref } from 'vue'
const props = defineProps<{ label: string; left?: boolean }>()
const open = ref(false)
const pinned = ref(false)
const root = ref<HTMLElement | null>(null)
const id = `h${Math.random().toString(36).slice(2, 8)}`
let t = 0
function outside(e: Event) {
  if (root.value && !root.value.contains(e.target as Node)) close()
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}
function show() {
  if (open.value) return
  open.value = true
  document.addEventListener('pointerdown', outside)
  document.addEventListener('keydown', key)
}
function close() {
  clearTimeout(t)
  open.value = false
  pinned.value = false
  document.removeEventListener('pointerdown', outside)
  document.removeEventListener('keydown', key)
}
function toggle() {
  clearTimeout(t)
  if (pinned.value) return close()
  pinned.value = true
  show()
}
function enter(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  clearTimeout(t)
  t = window.setTimeout(show, 300)
}
function leave() {
  clearTimeout(t)
  if (!pinned.value) close()
}
function focus(e: FocusEvent) {
  if ((e.target as HTMLElement).matches(':focus-visible')) show()
}
onBeforeUnmount(close)
void props
</script>

<template>
  <span ref="root" class="help" @pointerenter="enter" @pointerleave="leave">
    <button type="button" :aria-label="label" :aria-expanded="open" :aria-controls="id" @click.stop="toggle" @focus="focus" @blur="leave">
      ?
    </button>
    <span v-if="open" :id="id" class="pop pop-surface below" :class="{ left }" role="tooltip"><slot /></span>
  </span>
</template>
