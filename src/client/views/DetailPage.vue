<script setup lang="ts">
// A detail as its own page: /assets/BUS-14, /wo/WO-26102, ...
import { fullRef, refKey } from '../lib/router'
import DetailFrame from '../components/detail/DetailFrame.vue'
</script>

<template>
  <div v-if="fullRef" class="view dpage">
    <div class="panel dpanel"><DetailFrame :key="refKey(fullRef)" :r="fullRef" mode="full" /></div>
  </div>
</template>

<style scoped>
.dpage {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 12px 16px;
  max-width: 920px;
  width: 100%;
}
.dpanel {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: clip;
}
@media (max-width: 760px) {
  .dpage {
    padding: 0;
    max-width: none;
  }
  .dpanel {
    border-radius: 0;
    border-width: 0;
  }
}
</style>
