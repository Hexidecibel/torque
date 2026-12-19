<script setup lang="ts">
// Desktop quick look: a right-side drawer over the page. Drilling in (WO -> asset)
// shows a Back control in its header. Esc closes; Up/Down walk the list the page is showing.
import { computed, nextTick, onBeforeUnmount, onMounted } from 'vue'
import { stack, isMobile, fullRef, closeDetail, listNav, openRef, sameRef, refKey } from '../lib/router'
import { tour } from '../lib/tour'
import DetailFrame from './detail/DetailFrame.vue'

const top = computed(() => stack.value.at(-1) ?? null)
const show = computed(() => !isMobile.value && !fullRef.value && !!top.value)

function onKey(e: KeyboardEvent) {
  if (!top.value || fullRef.value || tour.active) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return
  if (e.key === 'Escape') {
    e.preventDefault()
    closeDetail()
  } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && stack.value.length === 1) {
    const list = listNav.value
    const i = list.findIndex((r) => sameRef(r, stack.value[0]))
    if (i < 0) return
    const n = list[i + (e.key === 'ArrowDown' ? 1 : -1)]
    if (!n) return
    e.preventDefault()
    openRef(n, 'replace')
    void nextTick(() => document.querySelector(`[data-ref="${CSS.escape(refKey(n))}"]`)?.scrollIntoView({ block: 'nearest' }))
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div v-if="show" class="drawer-wrap">
    <aside class="drawer panel" role="dialog" aria-modal="false">
      <DetailFrame :key="refKey(top!)" :r="top!" mode="drawer" />
    </aside>
  </div>
</template>

<style scoped>
.drawer {
  position: fixed;
  top: var(--top);
  right: 0;
  bottom: 0;
  width: min(480px, 92vw);
  z-index: 31;
  border-radius: 0;
  border-width: 0 0 0 1px;
  border-color: var(--line-2);
  background: var(--surface);
  box-shadow: -12px 0 32px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  animation: slide 0.16s ease-out;
}
@keyframes slide {
  from {
    transform: translateX(24px);
    opacity: 0.4;
  }
}
</style>
