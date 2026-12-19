// A small app does not need vue-router. The URL holds three things:
//   - the section (/, /work-orders, /map, ...)
//   - an optional full-page detail (/assets/BUS-14, /wo/WO-26102, ...)
//   - an optional detail stack on top of a section (?d=asset:BUS-14,wo:WO-26102),
//     shown as a drawer on desktop and in the lower pane on a phone.
// Every change is a pushState, so each detail has a real URL and Back works.
import { computed, onBeforeUnmount, ref, watchEffect } from 'vue'

export interface RouteDef {
  path: string
  label: string
  short: string
  icon: string
  fleet?: boolean
}
// Ask is the product; the records sit one tap away under Fleet.
export const ROUTES: RouteDef[] = [
  { path: '/', label: 'Ask', short: 'Ask', icon: 'console' },
  { path: '/map', label: 'Map', short: 'Map', icon: 'map', fleet: true },
  { path: '/work-orders', label: 'Work orders', short: 'Orders', icon: 'clipboard', fleet: true },
  { path: '/parts', label: 'Parts', short: 'Parts', icon: 'package', fleet: true },
  { path: '/review', label: 'Review', short: 'Review', icon: 'inbox', fleet: true },
  { path: '/evals', label: 'Evals', short: 'Evals', icon: 'flask', fleet: true },
  { path: '/about', label: 'About', short: 'About', icon: 'info' },
]

export type Kind = 'asset' | 'wo' | 'part' | 'po' | 'tech' | 'vmrs' | 'plan' | 'step' | 'flag'
export interface ERef {
  kind: Kind
  id: string
}

const SEG: Record<Kind, string> = {
  asset: 'assets',
  wo: 'wo',
  part: 'parts',
  po: 'po',
  tech: 'people',
  vmrs: 'vmrs',
  plan: 'plans',
  step: 'trace',
  flag: 'flags',
}
const KIND_OF_SEG = Object.fromEntries(Object.entries(SEG).map(([k, v]) => [v, k])) as Record<string, Kind>
// Which nav item a full-page detail sits under.
const SECTION: Record<Kind, string> = {
  asset: '/map',
  wo: '/work-orders',
  part: '/parts',
  po: '/review',
  tech: '/review',
  vmrs: '/work-orders',
  plan: '/review',
  step: '/',
  flag: '/',
}

export const sameRef = (a: ERef | null | undefined, b: ERef | null | undefined) => !!a && !!b && a.kind === b.kind && a.id === b.id
export const refKey = (r: ERef) => `${r.kind}:${r.id}`
export const refPath = (r: ERef) => `/${SEG[r.kind]}/${encodeURIComponent(r.id)}`

export const currentPath = ref('/')
export const fullRef = ref<ERef | null>(null)
export const stack = ref<ERef[]>([])
// Optional last breadcrumb a view sets.
export const subCrumb = ref<string | null>(null)

function parseRef(s: string): ERef | null {
  const i = s.indexOf(':')
  if (i < 1) return null
  const kind = s.slice(0, i) as Kind
  if (!(kind in SEG)) return null
  const id = s.slice(i + 1)
  return id ? { kind, id } : null
}

function read() {
  const parts = location.pathname.split('/').filter(Boolean)
  fullRef.value = null
  if (parts.length === 2 && KIND_OF_SEG[parts[0]]) {
    const kind = KIND_OF_SEG[parts[0]]
    fullRef.value = { kind, id: decodeURIComponent(parts[1]) }
    currentPath.value = SECTION[kind]
  } else {
    currentPath.value = ROUTES.some((r) => r.path === location.pathname) ? location.pathname : '/'
  }
  const d = new URLSearchParams(location.search).get('d')
  stack.value = d
    ? d
        .split(',')
        .map(parseRef)
        .filter((x): x is ERef => !!x)
        .slice(-8)
    : []
}
read()

// History entries we pushed carry an increasing index, so the in-app Back can
// use history.back() only when the previous entry is ours.
let idx = (history.state as { tq?: number } | null)?.tq ?? 0
const firstIdx = idx
if (!history.state?.tq) history.replaceState({ tq: idx }, '')

function url(path: string, st: ERef[]) {
  if (!st.length) return path
  return `${path}?d=${st.map((r) => `${r.kind}:${encodeURIComponent(r.id)}`).join(',')}`
}
function commit(href: string, replace = false) {
  if (href === location.pathname + location.search) return read()
  if (replace) history.replaceState({ tq: idx }, '', href)
  else history.pushState({ tq: ++idx }, '', href)
  read()
}

export function go(path: string) {
  subCrumb.value = null
  commit(ROUTES.some((r) => r.path === path) ? path : '/')
  window.scrollTo({ top: 0 })
  document.getElementById('main')?.focus({ preventScroll: true })
}

export function onLinkClick(e: MouseEvent, path: string) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  go(path)
}

/** Open a detail. From a list or the trace it starts a new stack; from inside a
 *  detail it stacks on top (asset -> WO -> part). On a full page it navigates. */
export function openRef(r: ERef, how: 'new' | 'push' | 'replace' = 'new') {
  if (fullRef.value) return openFull(r)
  const base = currentPath.value
  if (how === 'push') {
    if (sameRef(stack.value.at(-1), r)) return
    commit(url(base, [...stack.value, r]))
  } else if (how === 'replace') {
    commit(url(base, [...stack.value.slice(0, -1), r]), true)
  } else {
    if (stack.value.length === 1 && sameRef(stack.value[0], r)) return
    commit(url(base, [r]))
  }
}
function openFull(r: ERef) {
  commit(refPath(r))
  document.getElementById('main')?.scrollTo?.({ top: 0 })
  window.scrollTo({ top: 0 })
}
export function closeDetail() {
  commit(url(currentPath.value, []))
}
export function backRef() {
  if (idx > firstIdx) history.back()
  else if (fullRef.value) go(currentPath.value)
  else commit(url(currentPath.value, stack.value.slice(0, -1)))
}
/** Jump to one level of the stack (breadcrumb click). */
export function popTo(i: number) {
  commit(url(currentPath.value, stack.value.slice(0, i + 1)))
}

window.addEventListener('popstate', (e) => {
  idx = (e.state as { tq?: number } | null)?.tq ?? 0
  subCrumb.value = null
  read()
})

// Phone layout: split panes and the lower-pane detail instead of a drawer.
const mq = typeof matchMedia === 'function' ? matchMedia('(max-width: 760px)') : null
export const isMobile = ref(!!mq?.matches)
mq?.addEventListener('change', (e) => (isMobile.value = e.matches))

// The list a view is showing, so Up/Down can move the open detail through it.
export const listNav = ref<ERef[]>([])

// On a phone the open detail lives in a view's lower pane.
export const paneRef = computed(() => (isMobile.value && !fullRef.value ? (stack.value.at(-1) ?? null) : null))

/** A view registers the rows it shows so Up/Down can walk them. */
export function useListNav(get: () => ERef[]) {
  watchEffect(() => (listNav.value = get()))
  onBeforeUnmount(() => (listNav.value = []))
}
/** Is this record the one open in the drawer / lower pane? */
export const isOpen = (r: ERef) => sameRef(stack.value[0], r) || sameRef(stack.value.at(-1), r)
