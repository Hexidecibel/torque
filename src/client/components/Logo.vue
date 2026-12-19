<script setup lang="ts">
// The Torque mark: a hex nut outline. Same geometry as the favicon.
defineProps<{ size?: number; wordmark?: boolean }>()
</script>

<template>
  <span class="logo">
    <svg :width="size ?? 18" :height="size ?? 18" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M16 3.5l10.8 6.25v12.5L16 28.5 5.2 22.25V9.75z" fill="none" stroke="#3fb6a8" stroke-width="2.6" stroke-linejoin="round" />
      <circle cx="16" cy="16" r="4" fill="none" stroke="#3fb6a8" stroke-width="2.6" />
    </svg>
    <span v-if="wordmark" class="word">Torque</span>
  </span>
</template>

<style scoped>
.logo {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.word {
  font-weight: 650;
  font-size: 14px;
  letter-spacing: -0.01em;
  color: var(--text);
}
</style>
