<script setup lang="ts">
// Lower-pane slot on a phone: the open detail when there is one, else the default content.
import { paneRef, refKey } from '../lib/router'
import DetailFrame from './detail/DetailFrame.vue'
</script>

<template>
  <DetailFrame v-if="paneRef" :key="refKey(paneRef)" :r="paneRef" mode="pane" />
  <slot v-else />
</template>
