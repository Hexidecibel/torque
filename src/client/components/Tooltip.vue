<script setup lang="ts">
// One styled tooltip for the whole app. Any element with a title gets it:
// shown after 300ms of hover or on keyboard focus, with an arrow at the target.
// The native title is moved to data-tip so the browser's own box never shows.
import { nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'

const tip = reactive({ text: '', x: 0, y: 0, ax: 0, below: false, on: false })
const box = ref<HTMLElement | null>(null)
let timer = 0
let cur: HTMLElement | null = null

function take(el: HTMLElement) {
  const t = el.getAttribute('title')
  if (t) {
    el.dataset.tip = t
    el.removeAttribute('title')
    if (!el.getAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', t)
  }
  return el.dataset.tip ?? ''
}
function find(t: EventTarget | null) {
  const el = (t as HTMLElement | null)?.closest?.('[title], [data-tip]') as HTMLElement | null
  return el && !el.closest('.tour') ? el : null
}
function schedule(el: HTMLElement, delay: number) {
  const text = take(el)
  if (!text) return
  clearTimeout(timer)
  cur = el
  timer = window.setTimeout(() => void show(el, text), delay)
}
async function show(el: HTMLElement, text: string) {
  if (cur !== el || !el.isConnected) return
  tip.text = text
  tip.on = true
  await nextTick()
  const r = el.getBoundingClientRect()
  const w = box.value?.offsetWidth ?? 0
  const h = box.value?.offsetHeight ?? 0
  const cx = r.left + r.width / 2
  const x = Math.min(Math.max(8, cx - w / 2), innerWidth - w - 8)
  const below = r.top - h - 10 < 8
  tip.x = x
  tip.y = below ? r.bottom + 8 : r.top - h - 8
  tip.ax = Math.min(Math.max(10, cx - x), w - 10)
  tip.below = below
}
function hide() {
  clearTimeout(timer)
  cur = null
  tip.on = false
}
// Touch screens have no hover, so a tap must never leave a tip behind.
const noHover = typeof matchMedia === 'function' ? matchMedia('(hover: none)') : null
function over(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || noHover?.matches) return
  const el = find(e.target)
  if (el === cur) return
  if (!el) return hide()
  hide()
  schedule(el, 300)
}
function focusIn(e: FocusEvent) {
  if (noHover?.matches) return
  const el = find(e.target)
  if (!el || el !== e.target) return
  if (!(e.target as HTMLElement).matches(':focus-visible')) return
  hide()
  schedule(el, 150)
}
onMounted(() => {
  document.addEventListener('pointerover', over)
  document.addEventListener('focusin', focusIn)
  document.addEventListener('focusout', hide)
  document.addEventListener('pointerdown', hide, true)
  document.addEventListener('scroll', hide, true)
  document.addEventListener('keydown', (e) => e.key === 'Escape' && hide())
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerover', over)
  document.removeEventListener('focusin', focusIn)
  document.removeEventListener('focusout', hide)
  document.removeEventListener('pointerdown', hide, true)
  document.removeEventListener('scroll', hide, true)
})
</script>

<template>
  <div
    v-show="tip.on"
    ref="box"
    class="tip pop-surface"
    :class="{ below: tip.below }"
    role="tooltip"
    :style="{ transform: `translate(${tip.x}px, ${tip.y}px)`, '--ax': `${tip.ax}px` }"
  >
    {{ tip.text }}
  </div>
</template>

<style scoped>
.tip {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 95;
  pointer-events: none;
}
</style>
