<script setup lang="ts">
// Phone layout: two panes stacked in the viewport, each scrolling on its own.
// Drag the handle to resize; double-tap the handle or a pane header to give
// that pane the full height (again to restore). On desktop the wrappers use
// display: contents, so the page's own grid lays the slots out.
import { computed, ref, watch } from 'vue'

// single: only the top pane (nothing to show below yet). reveal: when it
// changes, a maximized top pane gives the lower pane its share back.
const props = withDefaults(defineProps<{ ratio?: number; label?: [string, string]; single?: boolean; reveal?: unknown }>(), { ratio: 0.5, label: () => ['Top', 'Bottom'] })
const r = ref(props.ratio)
const max = ref<'top' | 'bottom' | null>(null)
const root = ref<HTMLElement | null>(null)
const style = computed(() => ({ '--split': max.value === 'top' ? '1' : max.value === 'bottom' ? '0' : String(r.value) }))

watch(() => props.reveal, () => { if (max.value === 'top') max.value = null })

let drag = false
function down(e: PointerEvent) {
  drag = true
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (!drag || !root.value) return
  const b = root.value.getBoundingClientRect()
  max.value = null
  r.value = Math.min(0.88, Math.max(0.12, (e.clientY - b.top) / b.height))
}
function up(e: PointerEvent) {
  drag = false
  tap(e, null)
}

let lastTap = { t: 0, who: '' }
function tap(e: PointerEvent, who: 'top' | 'bottom' | null) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  const id = who ?? 'handle'
  const now = e.timeStamp
  if (now - lastTap.t < 320 && lastTap.who === id) {
    lastTap = { t: 0, who: '' }
    if (who === null) {
      max.value = null
      r.value = props.ratio
    } else max.value = max.value === who ? null : who
  } else lastTap = { t: now, who: id }
}
function onPaneUp(e: PointerEvent, who: 'top' | 'bottom') {
  const t = e.target as HTMLElement
  if (!t.closest('.panel-h, .ph') || t.closest('button, a, select, input')) return
  tap(e, who)
}
function key(e: KeyboardEvent) {
  if (e.key === 'ArrowUp') r.value = Math.max(0.12, r.value - 0.05)
  else if (e.key === 'ArrowDown') r.value = Math.min(0.88, r.value + 0.05)
  else if (e.key === 'Enter') max.value = max.value ? null : 'top'
  else return
  e.preventDefault()
}
</script>

<template>
  <div ref="root" class="split" :class="[max ? `max-${max}` : '', { single }]" :style="style">
    <div class="pane ptop" :aria-label="label[0]" @pointerup="onPaneUp($event, 'top')"><slot name="top" /></div>
    <div
      v-if="!single" class="handle" role="separator" aria-orientation="horizontal" tabindex="0" :aria-valuenow="Math.round(r * 100)" aria-valuemin="12" aria-valuemax="88"
      aria-label="Resize panes" @pointerdown="down" @pointermove="move" @pointerup="up" @keydown="key"
    ><span /></div>
    <div v-if="!single" class="pane pbot" :aria-label="label[1]" @pointerup="onPaneUp($event, 'bottom')"><slot name="bottom" /></div>
  </div>
</template>

<style scoped>
.split, .pane { display: contents; }
.handle { display: none; }
@media (max-width: 760px) {
  .split { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .pane { display: block; min-height: 0; overflow: auto; overscroll-behavior: contain; position: relative; }
  .ptop { flex: 0 0 calc((100% - 14px) * var(--split)); }
  .pbot { flex: 1 1 0; }
  .max-top .pbot, .max-bottom .ptop { display: none; }
  .max-top .ptop, .single .ptop { flex: 1 1 0; }
  .handle {
    display: flex; flex: none; height: 14px; align-items: center; justify-content: center; touch-action: none; cursor: row-resize;
    background: var(--bg); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line);
  }
  .handle span { width: 36px; height: 4px; border-radius: 2px; background: var(--line-2); }
  .handle:active span, .handle:focus-visible span { background: var(--accent); }
}
</style>
