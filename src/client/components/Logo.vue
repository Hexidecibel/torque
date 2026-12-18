<script setup lang="ts">
// The Torque mark: a hex nut (the thing you put torque on) around a solid
// hub. Same geometry as the favicon and the OG image.
defineProps<{ size?: number; wordmark?: boolean }>()
</script>

<template>
  <span class="logo">
    <svg :width="size ?? 26" :height="size ?? 26" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="#0f1416" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="#2a3238" />
      <path d="M16 6.5l8.23 4.75v9.5L16 25.5l-8.23-4.75v-9.5z" fill="none" stroke="#2dd4bf" stroke-width="2.2" stroke-linejoin="round" />
      <circle cx="16" cy="16" r="3.4" fill="#2dd4bf" />
    </svg>
    <span v-if="wordmark" class="word">Torque</span>
  </span>
</template>

<style scoped>
.logo { display: inline-flex; align-items: center; gap: 10px; }
.word { font-weight: 700; font-size: 15.5px; letter-spacing: -0.02em; color: var(--text); }
</style>
