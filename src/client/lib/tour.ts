// Guided tour: drives the real app through the recorded Bus 14 run.
// Runs are forced to replay (tour: true), so the tour never needs an invite or spends.
import { computed, reactive, ref } from 'vue'
import { state, run, composer, startRun, clearRun, setRole, resetSandbox, applyCurrentPlan } from './api'
import { go, currentPath, stack, fullRef } from './router'

const TOUR_KEY = 'torque.tour.v1'

export interface TourStep {
  tag: string
  text: string
  /** The first selector is the key element: the tour scrolls until it is fully in view. */
  target: string[]
  route: string
  /** Fold the request and trace away so the whole plan fits on small screens. */
  planFocus?: boolean
  /** Runs once, on the first forward visit. */
  enter?: () => Promise<void>
  noBack?: boolean
}

export const tour = reactive({ active: false, i: 0, busy: false, mutated: false, entered: [] as boolean[] })

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
let hurry = false

/** Resolves once the selector renders, or after the timeout. */
async function waitFor(sel: string, ms = 8000): Promise<Element | null> {
  const end = Date.now() + ms
  for (;;) {
    const el = document.querySelector(sel)
    if (el) return el
    if (Date.now() > end || !tour.active) return null
    await wait(50)
  }
}
async function until(fn: () => boolean, ms = 15000) {
  const end = Date.now() + ms
  while (!fn() && Date.now() < end && tour.active) await wait(50)
}
const preset = (id: string) => state.value?.presets.find((p) => p.id === id)?.prompt ?? ''

async function typeInto(text: string) {
  composer.value = ''
  if (reduced()) {
    composer.value = text
    return
  }
  for (let n = 1; n <= text.length; n += 2) {
    if (hurry || !tour.active) break
    composer.value = text.slice(0, n)
    await wait(16)
  }
  composer.value = text
}

export const STEPS: TourStep[] = [
  {
    tag: 'Request',
    route: '/',
    // Just the field and its Run button: the chips around it made the spotlight harder to read.
    target: ['[data-tour=field]'],
    text: 'A mechanic types the problem, the way they would say it out loud.',
    async enter() {
      clearRun()
      if (state.value?.role !== 'fleet_manager') await setRole('fleet_manager', true)
      await typeInto(preset('bus14-brakes'))
    },
  },
  {
    tag: 'Trace',
    route: '/',
    target: ['[data-tour=trace]'],
    text: 'The AI pulls up the bus, its repair history and parts on hand. Nothing changes.',
    async enter() {
      tour.mutated = true
      void startRun(composer.value.trim() || preset('bus14-brakes'), { tour: true })
      await waitFor('[data-tour=trace]')
      // Let a few reads land so the trace has something to show.
      await until(() => run.status !== 'running' || run.steps.filter((x) => x.kind === 'tool').length >= 3, 4000)
    },
  },
  {
    tag: 'Guardrails',
    route: '/',
    target: ['[data-tour=flags]'],
    text: 'Each claim is checked against the records. It caught an overdue inspection.',
    async enter() {
      await until(() => run.status !== 'running')
      await waitFor('[data-tour=flags]')
    },
  },
  {
    tag: 'Plan',
    route: '/',
    target: ['[data-tour=plan]'],
    planFocus: true,
    text: 'A ready-to-go repair plan: labor, parts, cost. Nothing is saved yet.',
  },
  {
    tag: 'Re-check',
    route: '/',
    target: ['[data-tour=refused]', '[data-tour=apply]'],
    planFocus: true,
    text: "A mechanic tries to approve it. Blocked: mechanics can't order parts.",
    async enter() {
      await setRole('technician', true)
      await applyCurrentPlan()
      await waitFor('[data-tour=refused]', 3000)
    },
  },
  {
    tag: 'Apply',
    route: '/',
    target: ['[data-tour=payoff]', '[data-tour=apply]'],
    planFocus: true,
    text: 'The fleet manager approves. Work order opened, every change logged.',
    async enter() {
      await setRole('fleet_manager', true)
      await applyCurrentPlan()
    },
  },
  {
    tag: 'Review',
    route: '/review',
    target: ['[data-tour=review]'],
    text: 'Big purchases (over $5,000) wait for a second manager before any money is spent.',
  },
  {
    tag: 'Your turn',
    route: '/',
    target: ['[data-tour=composer]'],
    noBack: true,
    text: 'Your turn. Plow 07 needs a new pump. Press Run.',
    async enter() {
      await resetSandbox(true)
      clearRun()
      tour.mutated = false
      composer.value = preset('plow07-pump')
    },
  },
]

export const planFocus = computed(() => tour.active && !!STEPS[tour.i]?.planFocus)

/** First-visit welcome sheet, shown before the tour. Dismissing it counts as seen. */
export const welcome = ref(false)

export function shouldAutoStart() {
  try {
    return !localStorage.getItem(TOUR_KEY)
  } catch {
    return false
  }
}
function markSeen() {
  try {
    localStorage.setItem(TOUR_KEY, '1')
  } catch {
    /* private mode */
  }
}

export function closeWelcome(tourNow: boolean) {
  welcome.value = false
  markSeen()
  if (tourNow) void startTour()
}

async function show(i: number) {
  const s = STEPS[i]
  tour.busy = true
  hurry = false
  tour.i = i
  if (currentPath.value !== s.route || stack.value.length || fullRef.value) go(s.route)
  if (s.enter && !tour.entered[i]) {
    tour.entered[i] = true
    await s.enter()
  }
  await waitFor(s.target[0], 4000)
  tour.busy = false
}

export async function startTour() {
  if (tour.active) return
  markSeen()
  Object.assign(tour, { active: true, i: 0, busy: false, mutated: false, entered: [] })
  await show(0)
}

export async function next() {
  if (!tour.active) return
  if (tour.busy) {
    hurry = true
    return
  }
  if (tour.i >= STEPS.length - 1) return end(true)
  await show(tour.i + 1)
}

export async function back() {
  if (!tour.active || tour.busy || tour.i === 0 || STEPS[tour.i].noBack) return
  await show(tour.i - 1)
}

/** finished: reached the last step. Otherwise skipped: undo whatever the tour wrote. */
export async function end(finished = false) {
  if (!tour.active) return
  tour.active = false
  hurry = true
  markSeen()
  if (finished) {
    requestAnimationFrame(() => (document.querySelector('[data-tour=run]') as HTMLElement | null)?.focus())
    return
  }
  if (tour.mutated) {
    clearRun()
    composer.value = ''
    await resetSandbox(true)
  }
}
