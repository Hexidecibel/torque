// The run as a show: plain step cards built from the real tool calls (shared/showcards),
// revealed one at a time so a person can follow along. The plan waits for the last card.
import { computed, ref, watch } from 'vue'
import { run } from './api'
import { toCards } from '../../shared/showcards'

const STEP_MS = 520
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export const cards = computed(() => toCards(run.steps))
const shown = ref(0)
export const visibleCards = computed(() => cards.value.slice(0, shown.value))
/** Every card is on screen: the plan can take the stage. */
export const revealed = computed(() => shown.value >= cards.value.length)

let timer: ReturnType<typeof setInterval> | null = null
function tick() {
  if (shown.value < cards.value.length) shown.value++
  if (shown.value >= cards.value.length && timer) {
    clearInterval(timer)
    timer = null
  }
}
watch(
  () => cards.value.length,
  (n) => {
    if (n < shown.value || reduced()) shown.value = n
    if (shown.value < n && !timer) {
      // The first card lands at once, so the run never looks stalled.
      if (shown.value === 0) shown.value = 1
      timer = setInterval(tick, STEP_MS)
    }
  },
)
