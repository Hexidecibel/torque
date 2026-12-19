<script setup lang="ts">
// A detail as its own page: /assets/BUS-14, /wo/WO-26102, ...
import { fullRef, refKey } from '../lib/router'
import DetailFrame from '../components/detail/DetailFrame.vue'
</script>

<template>
  <div v-if="fullRef" class="dpage">
    <div class="panel dpanel"><DetailFrame :key="refKey(fullRef)" :r="fullRef" mode="full" /></div>
  </div>
</template>

<style scoped>
.dpage { padding: 12px 16px 40px; max-width: 920px; }
.dpanel { overflow: clip; }
.dpanel :deep(.dbar) { top: var(--top); }
@media (max-width: 760px) {
  .dpage { padding: 0; height: 100%; max-width: none; }
  .dpanel { height: 100%; border-radius: 0; border-width: 0; }
  .dpanel :deep(.dbar) { top: 0; }
}
</style>
