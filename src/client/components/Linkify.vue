<script setup lang="ts">
// Free text (agent prose, summaries, audit details) with entity ids linked.
import { computed } from 'vue'
import { linkify } from '../lib/entities'
import EntityLink from './EntityLink.vue'

const props = defineProps<{ text: string }>()
const tokens = computed(() => linkify(props.text))
</script>

<template>
  <template v-for="(t, i) in tokens" :key="i"
    ><EntityLink v-if="t.ref" :id="t.ref.id" :kind="t.ref.kind" :text="t.text" class="inl" /><template v-else>{{
      t.text
    }}</template></template
  >
</template>
