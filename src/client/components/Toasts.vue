<script setup lang="ts">
import { toasts, dismiss } from '../lib/toast'
import Icon from './Icon.vue'
import { tour } from '../lib/tour'
</script>

<template>
  <div v-show="!tour.active" class="toasts" role="status" aria-live="polite">
    <TransitionGroup name="toast">
      <div v-for="t in toasts" :key="t.id" class="toast" :class="t.kind">
        <span class="t">{{ t.title }}</span>
        <span v-if="t.body" class="b">{{ t.body }}</span>
        <button class="x" type="button" aria-label="Dismiss" title="Dismiss" @click="dismiss(t.id)"><Icon name="x" :size="12" /></button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toasts { position: fixed; right: 14px; bottom: 14px; z-index: 60; display: flex; flex-direction: column; gap: 6px; width: min(360px, calc(100vw - 28px)); pointer-events: none; }
.toast {
  pointer-events: auto; display: flex; align-items: baseline; gap: 8px; padding: 7px 8px 7px 10px;
  background: #1d1f23; border: 1px solid var(--line-2); border-left: 3px solid var(--text-3); border-radius: var(--r);
  box-shadow: 0 6px 18px rgba(0, 0, 0, .4); font-size: 12px;
}
.ok { border-left-color: var(--ok); } .bad { border-left-color: var(--bad); } .warn { border-left-color: var(--warn); } .info { border-left-color: var(--info); }
.t { font-weight: 600; white-space: nowrap; }
.b { color: var(--text-2); flex: 1; min-width: 0; }
.x { margin-left: auto; background: none; border: 0; color: var(--text-3); padding: 2px; cursor: pointer; align-self: center; }
.x:hover { color: var(--text); }
.toast-enter-active, .toast-leave-active { transition: opacity 150ms, transform 150ms; }
.toast-enter-from { opacity: 0; transform: translateY(6px); }
.toast-leave-to { opacity: 0; }
@media (max-width: 760px) { .toasts { left: 10px; right: 10px; bottom: 60px; width: auto; } }
</style>
