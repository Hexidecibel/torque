<script setup lang="ts">
// Toasts: a solid, raised card with a colored edge. Top right on desktop, top
// center under the top bar on a phone. Each one times out after a few seconds,
// paused while hovered or focused; swipe sideways to dismiss on touch.
import { onBeforeUnmount, watch } from 'vue'
import { toasts, dismiss, type Toast } from '../lib/toast'
import { openRef, go } from '../lib/router'
import { tour } from '../lib/tour'
import Icon from './Icon.vue'

const ICON = { ok: 'check', warn: 'alert', bad: 'x', info: 'info' } as const
const LABEL = { ok: 'Done', warn: 'Needs review', bad: 'Blocked', info: 'Info' } as const

// Timers live here so hover/focus can pause them.
const timers = new Map<number, { left: number; start: number; h: number | null }>()
function arm(t: Toast) {
  const e = timers.get(t.id) ?? { left: t.ms, start: 0, h: null }
  timers.set(t.id, e)
  if (e.h !== null) return
  e.start = Date.now()
  e.h = window.setTimeout(() => close(t.id), e.left)
}
function pause(id: number) {
  const e = timers.get(id)
  if (!e || e.h === null) return
  clearTimeout(e.h)
  e.h = null
  e.left = Math.max(1200, e.left - (Date.now() - e.start))
}
function resume(t: Toast) {
  arm(t)
}
function close(id: number) {
  const e = timers.get(id)
  if (e?.h != null) clearTimeout(e.h)
  timers.delete(id)
  dismiss(id)
}
watch(
  () => toasts.map((t) => t.id),
  () => {
    for (const t of toasts) if (!timers.has(t.id)) arm(t)
    for (const id of [...timers.keys()]) if (!toasts.some((t) => t.id === id)) close(id)
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  for (const e of timers.values()) if (e.h != null) clearTimeout(e.h)
})

function act(t: Toast) {
  if (t.action?.ref) openRef(t.action.ref)
  else if (t.action?.path) go(t.action.path)
  close(t.id)
}

// Swipe to dismiss (touch and pen only).
const drag = new Map<number, { x0: number; dx: number; el: HTMLElement }>()
function down(e: PointerEvent, t: Toast) {
  if (e.pointerType === 'mouse') return
  if ((e.target as HTMLElement).closest('button')) return
  drag.set(t.id, { x0: e.clientX, dx: 0, el: e.currentTarget as HTMLElement })
  pause(t.id)
}
function move(e: PointerEvent, t: Toast) {
  const d = drag.get(t.id)
  if (!d) return
  d.dx = e.clientX - d.x0
  d.el.style.transform = `translateX(${d.dx}px)`
  d.el.style.opacity = String(Math.max(0.2, 1 - Math.abs(d.dx) / 220))
}
function up(t: Toast) {
  const d = drag.get(t.id)
  if (!d) return
  drag.delete(t.id)
  if (Math.abs(d.dx) > 70) return close(t.id)
  d.el.style.transform = ''
  d.el.style.opacity = ''
  resume(t)
}
</script>

<template>
  <div v-show="!tour.active" class="toasts">
    <!-- Two live regions so blocked/failed interrupts and the rest waits its turn. -->
    <div class="sr" aria-live="polite">
      <template v-for="t in toasts" :key="t.id"
        ><span v-if="t.kind !== 'bad'">{{ t.title }}. {{ t.body }}</span></template
      >
    </div>
    <div class="sr" aria-live="assertive">
      <template v-for="t in toasts" :key="t.id"
        ><span v-if="t.kind === 'bad'">{{ t.title }}. {{ t.body }}</span></template
      >
    </div>
    <TransitionGroup name="toast" tag="div" class="stack">
      <div
        v-for="t in toasts"
        :key="t.id"
        class="toast"
        :class="t.kind"
        :data-kind="t.kind"
        @mouseenter="pause(t.id)"
        @mouseleave="resume(t)"
        @focusin="pause(t.id)"
        @focusout="resume(t)"
        @pointerdown="down($event, t)"
        @pointermove="move($event, t)"
        @pointerup="up(t)"
        @pointercancel="up(t)"
      >
        <span class="ic" :title="LABEL[t.kind]"><Icon :name="ICON[t.kind]" :size="14" /></span>
        <div class="txt">
          <div class="t">{{ t.title }}</div>
          <div v-if="t.body" class="b">{{ t.body }}</div>
          <button v-if="t.action" class="act" type="button" @click="act(t)">
            {{ t.action.label }}<Icon name="arrowRight" :size="12" />
          </button>
        </div>
        <button class="x" type="button" aria-label="Dismiss" title="Dismiss" @click="close(t.id)"><Icon name="x" :size="13" /></button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  top: calc(var(--top) + 10px);
  right: 14px;
  z-index: 60;
  width: min(360px, calc(100vw - 28px));
  pointer-events: none;
}
.stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.toast {
  pointer-events: auto;
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 8px 10px 14px;
  overflow: hidden;
  background: #262a30;
  border: 1px solid #3a3f47;
  border-radius: 6px;
  box-shadow:
    0 10px 28px rgba(0, 0, 0, 0.55),
    0 2px 6px rgba(0, 0, 0, 0.35);
  touch-action: pan-y;
  transition:
    transform 150ms,
    opacity 150ms;
}
.toast::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: #8a909a;
}
.toast.ok::before {
  background: var(--ok);
}
.toast.warn::before {
  background: var(--warn);
}
.toast.bad::before {
  background: var(--bad);
}
.ic {
  flex: none;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  margin-top: 0;
  color: #c9ced6;
  background: rgba(255, 255, 255, 0.07);
}
.ok .ic {
  color: #7fd6a1;
  background: rgba(79, 181, 122, 0.16);
}
.warn .ic {
  color: #f0c46e;
  background: rgba(214, 162, 67, 0.16);
}
.bad .ic {
  color: #ff9a94;
  background: rgba(224, 96, 90, 0.18);
}
.txt {
  flex: 1;
  min-width: 0;
}
.t {
  font-weight: 600;
  font-size: 13.5px;
  color: #f4f5f7;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.b {
  margin-top: 2px;
  font-size: 12.5px;
  color: #c3c8d0;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.act {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  color: #7ddccf;
  font-size: 12.5px;
  font-weight: 600;
}
.act:hover {
  color: #a5ece2;
  text-decoration: underline;
}
.x {
  flex: none;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 4px;
  background: none;
  color: #a3a9b3;
  cursor: pointer;
}
.x:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.08);
}
.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 180ms,
    transform 180ms;
}
.toast-enter-from {
  opacity: 0;
  transform: translateY(-6px);
}
.toast-leave-to {
  opacity: 0;
  transform: translateX(16px);
}
.toast-move {
  transition: transform 180ms;
}
@media (max-width: 760px) {
  .toasts {
    top: calc(var(--top) + 6px + env(safe-area-inset-top));
    left: 8px;
    right: 8px;
    width: auto;
  }
  .stack {
    align-items: stretch;
  }
  .x {
    width: 44px;
    height: 44px;
    margin: -12px -12px -12px 0;
  }
  .act {
    min-height: 44px;
    margin: -2px 0 -8px;
    font-size: 14px;
  }
}
</style>
