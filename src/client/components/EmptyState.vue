<script setup lang="ts">
import Icon from './Icon.vue'
defineProps<{ icon: string; title: string; body: string }>()
</script>

<template>
  <div class="empty">
    <div class="empty-icon"><Icon :name="icon" :size="18" /></div>
    <h3>{{ title }}</h3>
    <p>{{ body }}</p>
    <slot />
  </div>
</template>
