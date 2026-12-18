<script setup lang="ts">
import { toasts, dismiss } from '../lib/toast'
import Icon from './Icon.vue'
const icon = { ok: 'check', bad: 'lock', warn: 'alert', info: 'info' } as const
</script>

<template>
  <div class="toasts" role="status" aria-live="polite">
    <TransitionGroup name="toast">
      <div v-for="t in toasts" :key="t.id" class="toast" :class="t.kind">
        <span class="ic"><Icon :name="icon[t.kind]" :size="15" /></span>
        <div class="tx">
          <div class="t">{{ t.title }}</div>
          <div v-if="t.body" class="b">{{ t.body }}</div>
        </div>
        <button class="x" type="button" aria-label="Dismiss notification" @click="dismiss(t.id)"><Icon name="x" :size="14" /></button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed; right: 20px; bottom: 20px; z-index: 60;
  display: flex; flex-direction: column; gap: 10px; width: min(380px, calc(100vw - 32px));
  pointer-events: none;
}
.toast {
  pointer-events: auto;
  display: flex; gap: 12px; align-items: flex-start;
  padding: 12px 12px 12px 14px; border-radius: 10px;
  background: rgba(24, 29, 35, 0.92); backdrop-filter: blur(10px);
  border: 1px solid var(--border-strong); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
}
.ic { width: 26px; height: 26px; border-radius: 7px; display: grid; place-items: center; flex: none; }
.ok .ic { background: var(--ok-soft); color: var(--ok); }
.bad .ic { background: var(--bad-soft); color: var(--bad); }
.warn .ic { background: var(--warn-soft); color: var(--warn); }
.info .ic { background: var(--accent-soft); color: var(--accent); }
.tx { flex: 1; min-width: 0; padding-top: 2px; }
.t { font-weight: 600; font-size: 13.5px; }
.b { color: var(--text-2); font-size: 13px; margin-top: 2px; }
.x { background: none; border: 0; color: var(--muted); padding: 4px; border-radius: 6px; cursor: pointer; }
.x:hover { color: var(--text); background: var(--surface-3); }
.toast-enter-active, .toast-leave-active { transition: opacity 180ms var(--ease), transform 180ms var(--ease); }
.toast-enter-from { opacity: 0; transform: translateY(8px) scale(0.98); }
.toast-leave-to { opacity: 0; transform: translateX(16px); }
@media (max-width: 720px) { .toasts { right: 16px; left: 16px; bottom: 16px; width: auto; } }
</style>
