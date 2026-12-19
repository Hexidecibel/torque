<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { welcome, closeWelcome } from '../lib/tour'
import Icon from './Icon.vue'

const STEPS = [
  { icon: 'wrench', t: 'Describe the problem' },
  { icon: 'search', t: 'AI checks the records and drafts the plan' },
  { icon: 'shield', t: 'You approve' },
] as const

const showBtn = ref<HTMLButtonElement | null>(null)
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') closeWelcome(false)
}
watch(welcome, async (on) => {
  if (on) {
    window.addEventListener('keydown', onKey)
    await nextTick()
    showBtn.value?.focus()
  } else window.removeEventListener('keydown', onKey)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Transition name="wel">
    <div v-if="welcome" class="welcome" @click.self="closeWelcome(false)">
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="wel-h">
        <h2 id="wel-h">Describe a problem. Get a repair plan. <span>Nothing happens until you approve it.</span></h2>
        <ol class="steps">
          <li v-for="(s, i) in STEPS" :key="i">
            <span class="ic"><Icon :name="s.icon" :size="18" /></span><span>{{ s.t }}</span>
          </li>
        </ol>
        <p class="why">The AI does the digging. A person makes the call.</p>
        <div class="acts">
          <button class="btn" type="button" @click="closeWelcome(false)">Explore</button>
          <button ref="showBtn" class="btn primary" type="button" @click="closeWelcome(true)">
            <Icon name="play" :size="14" />Show me
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.welcome {
  position: fixed;
  inset: 0;
  z-index: 95;
  background: rgba(4, 5, 7, 0.66);
  display: grid;
  place-items: center;
  padding: 16px;
}
.sheet {
  width: min(400px, 100%);
  padding: 20px 20px 16px;
  border-radius: var(--r-lg);
  background: var(--surface-2);
  border: 1px solid var(--line-2);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
}
h2 {
  margin: 0 0 16px;
  font-size: 17px;
  line-height: 1.35;
  font-weight: 600;
  color: var(--text);
}
h2 span {
  color: var(--accent);
}
.steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.steps li {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 0;
  font-size: 14px;
  color: var(--text);
}
/* the connector between step icons */
.steps li:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 17px;
  top: 40px;
  height: 8px;
  width: 1px;
  background: var(--line-2);
}
.ic {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--accent);
  background: rgba(63, 182, 168, 0.12);
  border: 1px solid rgba(63, 182, 168, 0.3);
}
.why {
  margin: 14px 0 18px;
  font-size: 13px;
  color: var(--text-2);
}
.acts {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
.acts .btn {
  min-width: 96px;
  justify-content: center;
}
.wel-enter-active,
.wel-leave-active {
  transition: opacity 200ms;
}
.wel-enter-from,
.wel-leave-to {
  opacity: 0;
}
@media (max-width: 760px) {
  /* phone: a bottom sheet, buttons under the thumb */
  .welcome {
    place-items: end stretch;
    padding: 0;
  }
  .sheet {
    width: 100%;
    border-radius: 12px 12px 0 0;
    padding: 22px 18px calc(16px + env(safe-area-inset-bottom));
  }
  .acts .btn {
    flex: 1;
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .wel-enter-active,
  .wel-leave-active {
    transition: none;
  }
}
</style>
