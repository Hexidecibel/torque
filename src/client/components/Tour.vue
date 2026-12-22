<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { tour, STEPS, next, back, end } from '../lib/tour'

const PAD = 6
const GAP = 12
const box = ref<HTMLElement | null>(null)
const nextBtn = ref<HTMLButtonElement | null>(null)
const hole = reactive({ x: 0, y: 0, w: 0, h: 0, on: false })
const pos = reactive({ x: 0, y: 0, ax: 0, side: 0 }) // side: 1 callout below target, -1 above, 0 none
const vw = ref(innerWidth)
/** Cuts the step's `touch` areas out of the click blocker (clip-path also clips hit testing). */
const clip = ref('')
const docked = computed(() => vw.value <= 760)
const step = computed(() => STEPS[tour.i])
const last = computed(() => tour.i === STEPS.length - 1)
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The part of an element its scrolling ancestors actually show. */
function visible(el: Element): DOMRect | null {
  const b = el.getBoundingClientRect()
  let l = b.left,
    t = b.top,
    r = b.right,
    bt = b.bottom
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if (o === 'visible' || o === '') continue
    const pb = p.getBoundingClientRect()
    l = Math.max(l, pb.left)
    t = Math.max(t, pb.top)
    r = Math.min(r, pb.right)
    bt = Math.min(bt, pb.bottom)
  }
  return r > l && bt > t ? new DOMRect(l, t, r - l, bt - t) : null
}

/** Union of every target that is rendered right now, in viewport coordinates. */
function measure(): DOMRect | null {
  let r: { l: number; t: number; r: number; b: number } | null = null
  for (const sel of step.value?.target ?? []) {
    const el = document.querySelector(sel)
    if (!el) continue
    const b = visible(el)
    if (!b) continue
    r = r
      ? { l: Math.min(r.l, b.left), t: Math.min(r.t, b.top), r: Math.max(r.r, b.right), b: Math.max(r.b, b.bottom) }
      : { l: b.left, t: b.top, r: b.right, b: b.bottom }
  }
  return r ? new DOMRect(r.l, r.t, r.r - r.l, r.b - r.t) : null
}

function bottomLimit() {
  const ch = box.value?.offsetHeight ?? 0
  return innerHeight - (docked.value ? ch + 16 : 8)
}

function scroller(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return null
}

/**
 * Scroll the step's key element (its first target) fully into the free area: inside its scroll
 * box, clear of sticky bars it would slide under, and above a docked callout. Brings the other
 * targets along when they all fit.
 */
function reveal() {
  // Once the visitor opens Details, that is what they want to see.
  const opened = step.value?.touch?.includes('[data-tour=details]') && document.querySelector('[data-tour=details]')
  const els = opened ? [opened] : (step.value?.target ?? []).map((s) => document.querySelector(s)).filter((e): e is Element => !!e)
  const key = els[0]
  if (!key) return
  const behavior = reduced ? 'auto' : 'smooth'
  const sc = scroller(key)
  if (!sc) return key.scrollIntoView({ block: 'nearest', behavior })
  const sr = sc.getBoundingClientRect()
  let top = sr.top
  let bottom = Math.min(sr.bottom, bottomLimit())
  // A sticky footer only hides what comes before it in the page; what follows it scrolls out from under it.
  for (const s of sc.querySelectorAll<HTMLElement>('*')) {
    const cs = getComputedStyle(s)
    if (cs.position !== 'sticky' || s.contains(key) || key.contains(s)) continue
    const after = !!(key.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING)
    if (cs.bottom !== 'auto' && after) bottom -= s.offsetHeight
    if (cs.top !== 'auto' && !after) top += s.offsetHeight
  }
  top += PAD
  bottom -= PAD
  const k = key.getBoundingClientRect()
  const u = measureRaw(els.filter((e) => sc.contains(e)))
  const fit = (r: { top: number; bottom: number }) => (r.top < top ? r.top - top : r.bottom > bottom ? r.bottom - bottom : 0)
  const d = u.bottom - u.top <= bottom - top ? fit(u) : k.bottom - k.top <= bottom - top ? fit(k) : k.top - top
  if (Math.abs(d) > 1) sc.scrollBy({ top: d, behavior })
}
function measureRaw(els: Element[]) {
  const rs = els.map((e) => e.getBoundingClientRect())
  return { top: Math.min(...rs.map((r) => r.top)), bottom: Math.max(...rs.map((r) => r.bottom)) }
}

function layout() {
  vw.value = innerWidth
  const pad = docked.value && tour.active ? `${(box.value?.offsetHeight ?? 150) + 16}px` : ''
  if (document.documentElement.style.getPropertyValue('--tour-pad') !== pad)
    document.documentElement.style.setProperty('--tour-pad', pad || '0px')
  const r = measure()
  const W = innerWidth
  const H = innerHeight
  const cuts = tour.busy
    ? []
    : (step.value?.touch ?? []).flatMap((s) => {
        const el = document.querySelector(s)
        const b = el && visible(el)
        if (!b) return []
        // On a phone the action bar is pinned over the page: it stays blocked.
        const bar = document.querySelector('.abar')?.getBoundingClientRect()
        const bottom = bar && bar.top > b.top ? Math.min(b.bottom, bar.top) : b.bottom
        return [`M${b.left} ${b.top}H${b.right}V${bottom}H${b.left}Z`]
      })
  clip.value = cuts.length ? `path(evenodd, "M0 0H${W}V${H}H0Z ${cuts.join(' ')}")` : ''
  if (r) {
    const x = Math.max(4, r.left - PAD)
    const y = Math.max(docked.value ? 48 : 4, r.top - PAD)
    const x2 = Math.min(W - 4, r.right + PAD)
    const y2 = Math.min(bottomLimit() + PAD, H - 4, r.bottom + PAD)
    set(hole, { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y), on: y2 > y })
  } else if (!tour.busy) {
    set(hole, { x: W / 2, y: H / 2, w: 0, h: 0, on: false })
  }
  if (docked.value || !box.value) return
  const cw = box.value.offsetWidth
  const ch = box.value.offsetHeight
  const clampX = (v: number) => Math.min(Math.max(8, v), W - cw - 8)
  const clampY = (v: number) => Math.min(Math.max(8, v), H - ch - 8)
  let x: number
  let y: number
  if (!hole.on) {
    x = (W - cw) / 2
    y = (H - ch) / 2
  } else if (hole.y + hole.h + GAP + ch <= H - 8) {
    x = clampX(hole.x)
    y = hole.y + hole.h + GAP
  } else if (hole.y - GAP - ch >= 8) {
    x = clampX(hole.x)
    y = hole.y - GAP - ch
  } else if (hole.x + hole.w + GAP + cw <= W - 8) {
    x = hole.x + hole.w + GAP
    y = clampY(hole.y)
  } else if (hole.x - GAP - cw >= 8) {
    x = hole.x - GAP - cw
    y = clampY(hole.y)
  } else {
    x = clampX(hole.x + hole.w - cw - GAP)
    y = clampY(hole.y + hole.h - ch - GAP)
  }
  x = clampX(x)
  y = clampY(y)
  const side = hole.on && y >= hole.y + hole.h ? 1 : hole.on && y + ch <= hole.y ? -1 : 0
  set(pos, { x, y, ax: Math.min(Math.max(14, hole.x + hole.w / 2 - x), cw - 14), side })
}
function set<T extends Record<string, number | boolean>>(o: T, v: T) {
  for (const k in v) {
    const a = o[k]
    const b = v[k]
    if (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) > 0.5 : a !== b) o[k] = b
  }
}

// Late layout (a badge wrapping after a role switch, a font landing) can push the key back
// out of view after the first reveal, so reveal again whenever it, its container or its scroll box resizes.
// reveal() does nothing when the key already fits.
let ro: ResizeObserver | null = null
function watchKey() {
  ro?.disconnect()
  const key = document.querySelector(step.value?.target[0] ?? '')
  if (!key || typeof ResizeObserver !== 'function') return
  ro = new ResizeObserver(() => reveal())
  ro.observe(key)
  if (key.parentElement) ro.observe(key.parentElement)
  // A longer callout text shrinks the shell on a phone, and with it the scroll box.
  const sc = scroller(key)
  if (sc) ro.observe(sc)
}

let raf = 0
function loop() {
  layout()
  raf = requestAnimationFrame(loop)
}

watch(
  () => [tour.active, tour.i, tour.busy] as const,
  async ([active, , busy]) => {
    cancelAnimationFrame(raf)
    // Room to scroll the last element on the page clear of a docked callout.
    document.body.style.paddingBottom = active && !docked.value ? '200px' : ''
    ro?.disconnect()
    if (!active) {
      document.documentElement.style.setProperty('--tour-pad', '0px')
      return
    }
    await nextTick()
    loop()
    if (!busy) {
      reveal()
      watchKey()
      nextBtn.value?.focus({ preventScroll: true })
    }
  },
)

function onKey(e: KeyboardEvent) {
  if (!tour.active) return
  if (e.key === 'Escape') void end()
  else if (e.key === 'ArrowRight') void next()
  else if (e.key === 'ArrowLeft') void back()
  else if (e.key === 'Tab') {
    // keep focus inside the callout, plus any button the step leaves open
    const open = (step.value?.touch ?? []).map((s) => document.querySelector<HTMLElement>(s)).filter((e) => e instanceof HTMLButtonElement)
    const f = [...(box.value?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? []), ...open]
    if (!f.length) return
    const i = f.indexOf(document.activeElement as HTMLElement)
    const n = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i + 1) % f.length
    f[n].focus()
  } else return
  e.preventDefault()
  e.stopPropagation()
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  cancelAnimationFrame(raf)
  ro?.disconnect()
})

const holeStyle = computed(() => ({ transform: `translate(${hole.x}px, ${hole.y}px)`, width: `${hole.w}px`, height: `${hole.h}px` }))
const boxStyle = computed(() => (docked.value ? {} : { transform: `translate(${pos.x}px, ${pos.y}px)`, '--ax': `${pos.ax}px` }))
</script>

<template>
  <Transition name="tour">
    <div v-if="tour.active" class="tour" :class="{ docked, still: reduced }">
      <div class="catch" :style="{ clipPath: clip || undefined }" aria-hidden="true" />
      <div class="hole" :class="{ off: !hole.on }" :style="holeStyle" aria-hidden="true" />
      <div
        ref="box"
        class="callout pop-surface"
        :class="{ below: !docked && pos.side === 1, noarrow: docked || pos.side === 0 }"
        :style="boxStyle"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-tx"
      >
        <div v-if="tour.busy" class="busy" aria-hidden="true" />
        <div class="ct">
          <span class="tag">{{ String(tour.i + 1).padStart(2, '0') }} · {{ step.tag }}</span>
          <button class="x" type="button" aria-label="Skip tour" title="Skip (Esc)" @click="end()">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2.5 2.5l7 7m0-7l-7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            </svg>
          </button>
        </div>
        <Transition name="tx" mode="out-in">
          <p id="tour-tx" :key="tour.i" class="tx" aria-live="polite">{{ step.text }}</p>
        </Transition>
        <div class="cf">
          <span class="dots" aria-hidden="true"
            ><i v-for="(_, i) in STEPS" :key="i" :class="{ on: i === tour.i, past: i < tour.i }"
          /></span>
          <span class="prog" :aria-label="`Step ${tour.i + 1} of ${STEPS.length}`">{{ tour.i + 1 }}/{{ STEPS.length }}</span>
          <span class="sp" />
          <button v-if="!last" class="btn sm ghost" type="button" @click="end()">Skip</button>
          <button
            v-if="tour.i > 0 && !step.noBack"
            class="btn sm"
            type="button"
            :disabled="tour.busy"
            title="Back (Left arrow)"
            @click="back()"
          >
            Back
          </button>
          <button ref="nextBtn" class="btn sm primary nx" type="button" :title="last ? 'Done' : 'Next (Right arrow)'" @click="next()">
            {{ last ? 'Done' : 'Next' }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.tour {
  position: fixed;
  inset: 0;
  z-index: 90;
  pointer-events: none;
}
.catch,
.callout {
  pointer-events: auto;
}
.catch {
  position: absolute;
  inset: 0;
}
.hole {
  position: absolute;
  left: 0;
  top: 0;
  border-radius: 6px;
  pointer-events: none;
  box-shadow:
    0 0 0 1px rgba(63, 182, 168, 0.85),
    0 0 0 4px rgba(63, 182, 168, 0.14),
    0 0 0 9999px rgba(4, 5, 7, 0.66);
  transition:
    transform 250ms cubic-bezier(0.2, 0.7, 0.2, 1),
    width 250ms cubic-bezier(0.2, 0.7, 0.2, 1),
    height 250ms cubic-bezier(0.2, 0.7, 0.2, 1),
    box-shadow 200ms;
}
.hole.off {
  box-shadow:
    0 0 0 0 transparent,
    0 0 0 0 transparent,
    0 0 0 9999px rgba(4, 5, 7, 0.66);
}
.callout {
  position: absolute;
  left: 0;
  top: 0;
  width: min(320px, calc(100vw - 16px));
  max-width: none;
  padding: 10px 12px 10px;
  transition: transform 250ms cubic-bezier(0.2, 0.7, 0.2, 1);
}
.ct {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tag {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--accent);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  flex: 1;
}
.x {
  background: none;
  border: 0;
  color: var(--text-3);
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border-radius: 4px;
  cursor: pointer;
  margin-right: -4px;
}
.x:hover {
  color: var(--text);
  background: var(--hover);
}
.noarrow::after {
  display: none;
}
.tx {
  margin: 6px 0 10px;
  font-size: 13.5px;
  line-height: 1.45;
  color: var(--text);
}
.cf {
  display: flex;
  align-items: center;
  gap: 6px;
}
.cf .sp {
  flex: 1;
}
.dots {
  display: flex;
  gap: 4px;
}
.dots i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--line-2);
  transition:
    background 200ms,
    width 200ms;
}
.dots i.past {
  background: var(--text-3);
}
.dots i.on {
  background: var(--accent);
  width: 14px;
  border-radius: 3px;
}
.prog {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--text-3);
  margin-left: 4px;
}
.nx {
  min-width: 56px;
  justify-content: center;
}
.busy {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 2px;
  overflow: hidden;
  border-radius: 6px 6px 0 0;
}
.busy::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 30%;
  background: var(--accent);
  animation: slide 1s ease-in-out infinite;
}
@keyframes slide {
  from {
    left: -30%;
  }
  to {
    left: 100%;
  }
}

.docked .callout {
  transform: none;
  top: auto;
  left: 8px;
  right: 8px;
  width: auto;
  bottom: calc(8px + env(safe-area-inset-bottom));
  transition: none;
}

.tour-enter-active,
.tour-leave-active {
  transition: opacity 200ms;
}
.tour-enter-from,
.tour-leave-to {
  opacity: 0;
}
.tx-enter-active,
.tx-leave-active {
  transition:
    opacity 120ms,
    transform 120ms;
}
.tx-enter-from {
  opacity: 0;
  transform: translateY(3px);
}
.tx-leave-to {
  opacity: 0;
}

.still .hole,
.still .callout,
.still .dots i {
  transition: none;
}
.still .busy::after {
  animation: none;
  left: 0;
  width: 100%;
  opacity: 0.5;
}
@media (max-width: 760px) {
  .x {
    width: 44px;
    height: 44px;
    margin: -12px -12px -12px 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tour-enter-active,
  .tour-leave-active,
  .tx-enter-active,
  .tx-leave-active {
    transition: none;
  }
}
</style>
