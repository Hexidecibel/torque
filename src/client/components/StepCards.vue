<script setup lang="ts">
// The run, as a person would tell it: one card per thing the AI looked up.
// The raw trace is one tap away under "Details".
import { computed, ref } from 'vue'
import { run } from '../lib/api'
import { visibleCards, revealed, cards } from '../lib/show'
import { openRef, isOpen } from '../lib/router'
import Icon from './Icon.vue'
import TracePanel from './TracePanel.vue'

// Folded: once the plan takes the stage on a smaller screen, the steps shrink to one line.
const props = defineProps<{ fold?: boolean }>()
const details = ref(false)
const open = ref(false)
const showCards = computed(() => !props.fold || open.value)
const lookups = computed(() => cards.value.filter((c) => !c.busy).length)
const working = computed(() => run.status === 'running' || !revealed.value)
const failed = computed(() => !working.value && run.status !== 'idle' && run.outcome !== 'plan')
</script>

<template>
  <section class="panel show" data-tour="trace" aria-label="What the AI checked">
    <div class="panel-h">
      <span v-if="working" class="spin" aria-hidden="true" /><Icon v-else-if="failed" name="x" :size="14" class="bad-t" /><Icon
        v-else
        name="check"
        :size="14"
        class="ok-t"
      />
      {{ working ? 'Checking records' : failed ? 'Stopped' : 'Checked' }}
      <button v-if="fold" class="btn sm ghost fbtn" type="button" :aria-expanded="open" @click="open = !open">
        {{ lookups }} steps<Icon :name="open ? 'chevronDown' : 'chevron'" :size="13" />
      </button>
      <span class="sp" />
      <button class="btn sm ghost dbtn" type="button" :aria-expanded="details" @click="details = !details">
        <Icon name="console" :size="13" />{{ details ? 'Hide details' : 'Details' }}
      </button>
    </div>
    <p v-if="run.prompt && showCards" class="ask">{{ run.prompt }}</p>
    <TransitionGroup v-if="showCards" tag="ol" name="card" class="cards" aria-live="polite">
      <li v-for="c in visibleCards" :key="c.key">
        <button
          class="card"
          :class="[c.tone, { on: c.step && isOpen({ kind: 'step', id: c.step }) }]"
          type="button"
          :disabled="c.busy || !c.step"
          @click="c.step && openRef({ kind: 'step', id: c.step })"
        >
          <span class="ic"><span v-if="c.busy" class="spin" /><Icon v-else :name="c.icon" :size="18" /></span>
          <span class="tx">{{ c.text }}</span>
          <span v-if="c.tag" class="chip ok">{{ c.tag }}</span>
        </button>
      </li>
    </TransitionGroup>
    <TracePanel v-if="details" />
  </section>
</template>

<style scoped>
.show {
  display: flex;
  flex-direction: column;
}
.panel-h .sp {
  flex: 1;
}
.dbtn,
.fbtn {
  color: var(--text-3);
}
.fbtn {
  gap: 4px;
}
.ask {
  margin: 0;
  padding: 10px 14px 2px;
  color: var(--text-2);
  font-size: 13px;
  font-style: italic;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.cards {
  list-style: none;
  margin: 0;
  padding: 10px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.card {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 48px;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 15px;
  text-align: left;
  cursor: pointer;
}
.card:disabled {
  cursor: default;
}
.card:hover:not(:disabled),
.card.on {
  border-color: var(--line-2);
  background: var(--hover);
}
.ic {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--surface);
  color: var(--text-2);
}
.tx {
  flex: 1;
  min-width: 0;
}
.card.caught {
  border-color: rgba(229, 133, 59, 0.55);
  background: rgba(229, 133, 59, 0.08);
}
.card.caught .ic {
  color: var(--orange);
  background: rgba(229, 133, 59, 0.14);
}
.card.ok .ic {
  color: var(--ok);
}
.card.warn .ic {
  color: var(--warn);
}
.card.bad {
  border-color: rgba(224, 96, 90, 0.5);
}
.card.bad .ic {
  color: var(--bad);
}
.spin {
  width: 14px;
  height: 14px;
  border: 2px solid var(--line-2);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  display: inline-block;
  flex: none;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.card-enter-active {
  transition:
    opacity 0.35s ease,
    transform 0.35s ease;
}
.card-enter-from {
  opacity: 0;
  transform: translateY(10px);
}
@media (prefers-reduced-motion: reduce) {
  .card-enter-active {
    transition: none;
  }
}
@media (max-width: 760px) {
  .show {
    border-width: 0 0 1px;
    border-radius: 0;
  }
  .ask {
    padding: 12px 16px 0;
    font-size: 14px;
  }
  .cards {
    padding: 10px 16px 14px;
  }
  .dbtn,
  .fbtn {
    min-height: 44px;
  }
}
</style>
